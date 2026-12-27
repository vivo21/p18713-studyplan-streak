// 判分夹具：HTTP 客户端 + 数据库断言通道 + 日期工具。
// 为什么两条通道都要有：状态码与响应体是对外契约，库内形态（打卡是否只落一行、
// 宽限卡是否落库、删计划后打卡是否保留）是题面明确要求的正确性检查，光看响应看不出来。
// 期望值一律由本文件的手写日期工具或 TASK.md §3 契约推出，不由被测实现反推。
// pg 是 CommonJS 包：走默认导出再解构，避免打包器 interop 差异。
import { execFileSync } from "node:child_process";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

export const PORT = Number(process.env.STUDYPLAN_PORT ?? 3160);
export const BASE = `http://127.0.0.1:${PORT}`;
export const ROOT = process.cwd();

const pool = new Pool({
  host: "127.0.0.1",
  port: 5433,
  user: "postgres",
  password: "clawhunt123",
  database: "studyplan",
  max: 16,
  application_name: "studyplan-verifier",
});

export async function q(sql: string, params: unknown[] = []): Promise<Record<string, unknown>[]> {
  const r = await pool.query(sql, params);
  return r.rows;
}

export async function one(sql: string, params: unknown[] = []): Promise<Record<string, unknown> | undefined> {
  const rows = await q(sql, params);
  return rows[0];
}

export async function scalar(sql: string, params: unknown[] = []): Promise<number> {
  const row = await one(sql, params);
  return Number(Object.values(row ?? {})[0] ?? 0);
}

export async function exec(sql: string, params: unknown[] = []): Promise<void> {
  await pool.query(sql, params);
}

export async function closePool(): Promise<void> {
  await pool.end();
}

export interface ApiResult {
  status: number;
  body: Record<string, unknown> | string | null;
  text: string;
  location: string | null;
  setCookie: string | null;
}

export async function api(
  method: string,
  p: string,
  opts: { body?: unknown; cookie?: string } = {},
): Promise<ApiResult> {
  // 逐请求关闭连接：Next 的 HTTP 服务 keep-alive 超时约 5 秒，用例之间 resetDb 重灌
  // 种子若把空闲间隔拉过 5 秒，在已被服务端半关闭的连接上发请求会偶发 ECONNRESET。
  const headers: Record<string, string> = { connection: "close" };
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.cookie) headers.cookie = opts.cookie;
  const res = await fetch(`${BASE}${p}`, {
    method,
    redirect: "manual",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let body: Record<string, unknown> | string | null = null;
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    body = text;
  }
  const sc = res.headers.get("set-cookie");
  return {
    status: res.status,
    body,
    text,
    location: res.headers.get("location"),
    setCookie: sc,
  };
}

export function errBody(r: ApiResult): string {
  return JSON.stringify(r.body);
}

export function field<T = unknown>(r: ApiResult, key: string): T {
  const b = r.body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") throw new Error(`响应不是 JSON 对象：${JSON.stringify(r.body)}`);
  return b[key] as T;
}

/**
 * 重灌 seed：TRUNCATE + 重新装载，把库恢复到与 global-setup 相同初态。
 * 每个会动库的测试文件 beforeAll 先做这一步：前一个文件的用例已经建过计划、
 * 打过卡，计数断言只有回到初态才成立。
 */
export function resetDb(): void {
  execFileSync(process.execPath, [path.join(ROOT, "scripts", "seed.mjs")], {
    cwd: ROOT,
    stdio: "pipe",
    timeout: 120_000,
  });
}

/** 纯日历加减（判分自己算期望日期，不经被测实现）。 */
export function addDays(day: string, delta: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) + delta * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export function cookieOf(r: ApiResult): string {
  const raw = r.setCookie ?? "";
  const m = raw.match(/sp_session=[^;]+/);
  if (!m) throw new Error(`登录响应没有 sp_session: ${raw}`);
  return m[0];
}

export async function login(userId: string): Promise<string> {
  const r = await api("POST", "/api/login", { body: { user_id: userId } });
  if (r.status !== 200) throw new Error(`登录失败 ${userId}: ${r.status} ${errBody(r)}`);
  return cookieOf(r);
}

let userSerial = 0;
/** 判分专属学员：每个用例一个，避免跨用例串数据；返回 id 与会话 cookie。 */
export async function freshUser(tz = "Asia/Shanghai"): Promise<{ id: string; cookie: string }> {
  const id = `tu_${String(++userSerial).padStart(4, "0")}`;
  await exec(`INSERT INTO users (id, name, email, timezone) VALUES ($1, $2, $3, $4)`, [
    id,
    `判分学员${userSerial}`,
    `${id}@test.example`,
    tz,
  ]);
  const cookie = await login(id);
  return { id, cookie };
}

/** 建一个默认计划（30 分钟 / 30 天），返回计划 id 与响应。 */
export async function createPlan(
  cookie: string,
  body: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const r = await api("POST", "/api/plans", {
    cookie,
    body: { daily_minutes: 30, plan_days: 30, ...body },
  });
  if (r.status !== 201) throw new Error(`创建计划失败: ${r.status} ${errBody(r)}`);
  return r.body as Record<string, unknown>;
}

/** 打卡（可指定 at 与分钟）；返回完整 ApiResult 供断言状态码。 */
export function checkin(
  cookie: string,
  at: string,
  body: Record<string, unknown> = { minutes: 30 },
): Promise<ApiResult> {
  return api("POST", "/api/checkins", { cookie, body: { at, ...body } });
}

export function qs(params: Record<string, string>): string {
  const u = new URLSearchParams(params);
  return u.toString();
}

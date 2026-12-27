// 组四：接口契约与并发（4 例）。期望值来自 TASK.md §3.1 / §3.6 / §3.8：
// 响应顶层含 today 与 streak；未登录 401 JSON；并发同日打卡只落一行；非法时区 422。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  api,
  closePool,
  createPlan,
  errBody,
  field,
  freshUser,
  q,
  qs,
  resetDb,
  scalar,
} from "./harness";

beforeAll(() => {
  resetDb();
});

afterAll(async () => {
  await closePool();
});

const D1 = "2026-12-01T10:00:00Z";
const DAY1 = "2026-12-01";

describe("接口契约与并发", () => {
  it("a1 /api/me/plan 返回结构含 today、streak 与 today_task", async () => {
    const u = await freshUser("Asia/Shanghai");
    await createPlan(u.cookie, { at: D1, daily_minutes: 30 });
    const r = await api("GET", `/api/me/plan?${qs({ at: D1 })}`, { cookie: u.cookie });
    expect(r.status, errBody(r)).toBe(200);
    expect(field(r, "today")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(typeof field(r, "streak")).toBe("number");
    const task = field<Record<string, unknown>>(r, "today_task");
    expect(task).toBeTruthy();
    expect(task.date).toBe(field(r, "today"));
    expect(task.planned_minutes).toBe(30);
    expect(task.done).toBe(false);
    expect(task.minutes_checked).toBe(0);
  });

  it("a2 未登录访问受保护接口返回 401 JSON", async () => {
    const checks = await Promise.all([
      api("GET", `/api/me/plan?${qs({ at: D1 })}`),
      api("GET", `/api/stats/weekly?${qs({ at: D1 })}`),
      api("POST", "/api/checkins", { body: { minutes: 30, at: D1 } }),
      api("GET", "/api/me"),
    ]);
    for (const r of checks) {
      expect(r.status).toBe(401);
      expect(field(r, "error")).toBe("UNAUTHENTICATED");
    }
  });

  it("a3 同一天并发两次打卡只落一条记录、连续天数只加 1", async () => {
    const u = await freshUser("Asia/Shanghai");
    await createPlan(u.cookie, { at: D1 });
    const body = { minutes: 30, at: D1 };
    const [r1, r2] = await Promise.all([
      api("POST", "/api/checkins", { cookie: u.cookie, body }),
      api("POST", "/api/checkins", { cookie: u.cookie, body }),
    ]);
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses, `${errBody(r1)} | ${errBody(r2)}`).toEqual([200, 201]);
    const created = [field(r1, "created"), field(r2, "created")].sort();
    expect(created).toEqual([false, true]);

    const rows = await scalar(`SELECT count(*)::int FROM study_checkins WHERE user_id = $1 AND checkin_date = $2`, [
      u.id,
      DAY1,
    ]);
    expect(rows).toBe(1);
    const snap = await api("GET", `/api/me/plan?${qs({ at: D1 })}`, { cookie: u.cookie });
    expect(field(snap, "streak")).toBe(1);
    expect(field(snap, "total_checkins")).toBe(1);
  });

  it("a4 非法时区返回 422，合法时区立即生效", async () => {
    const u = await freshUser("Asia/Shanghai");
    for (const bad of ["Mars/Olympus", "Not/AZone", ""]) {
      const r = await api("PUT", "/api/me/timezone", { cookie: u.cookie, body: { timezone: bad } });
      expect(r.status, `timezone=${JSON.stringify(bad)} 应 422：${errBody(r)}`).toBe(422);
      expect(field(r, "error")).toBe("VALIDATION");
    }
    const good = await api("PUT", "/api/me/timezone", { cookie: u.cookie, body: { timezone: "Asia/Tokyo" } });
    expect(good.status, errBody(good)).toBe(200);
    expect(field(good, "timezone")).toBe("Asia/Tokyo");

    const me = await api("GET", "/api/me", { cookie: u.cookie });
    expect(me.status, errBody(me)).toBe(200);
    expect(field(me, "user").timezone).toBe("Asia/Tokyo");

    // 换成东京时区后，同一时刻的 today 按 +9 计算（12-27T15:30Z = 东京 12-28 00:30）
    const snap = await api("GET", `/api/me/plan?${qs({ at: "2026-12-27T15:30:00Z" })}`, { cookie: u.cookie });
    expect(field(snap, "today")).toBe("2026-12-28");
  });
});

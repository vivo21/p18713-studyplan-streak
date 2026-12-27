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

  it("a3 同一天并发多次打卡只落一条记录、连续天数只加 1", async () => {
    const u = await freshUser("Asia/Shanghai");
    await createPlan(u.cookie, { at: D1 });
    // 三个日期各打 6 路并发：先查后插（无 ON CONFLICT 兜底）的实现会在某一轮撞唯一索引，
    // 6 路足以把「两请求恰好串行」的偶然绿压到可忽略，同时不超出连接池。
    const dates = ["2026-12-01T10:00:00Z", "2026-12-02T10:00:00Z", "2026-12-03T10:00:00Z"];
    for (let round = 0; round < dates.length; round++) {
      const at = dates[round];
      const body = { minutes: 30, at };
      const results = await Promise.all(
        Array.from({ length: 6 }, () => api("POST", "/api/checkins", { cookie: u.cookie, body })),
      );
      const statuses = results.map((r) => r.status);
      expect(statuses.filter((s) => s === 201)).toHaveLength(1);
      expect(statuses.every((s) => s === 200 || s === 201), JSON.stringify(statuses)).toBe(true);
      const created = results.map((r) => field(r, "created")).filter(Boolean);
      expect(created).toEqual([true]);

      const day = at.slice(0, 10);
      const rows = await scalar(`SELECT count(*)::int FROM study_checkins WHERE user_id = $1 AND checkin_date = $2`, [
        u.id,
        day,
      ]);
      expect(rows, `${day} 只应落一条记录`).toBe(1);
      const snap = await api("GET", `/api/me/plan?${qs({ at })}`, { cookie: u.cookie });
      expect(field(snap, "streak"), `${day} 连续天数只应 +1`).toBe(round + 1);
      expect(field(snap, "total_checkins")).toBe(round + 1);
    }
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

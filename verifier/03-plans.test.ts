// 组三：学习计划的创建/停用/改目标/删除（5 例）。期望值来自 TASK.md §3.3：
// 目标 10..300 整数、周期 7..90 整数；改目标次日生效；停用后不生成今日任务；删除保留打卡。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  api,
  checkin,
  closePool,
  createPlan,
  errBody,
  field,
  freshUser,
  q,
  qs,
  resetDb,
} from "./harness";

beforeAll(() => {
  resetDb();
});

afterAll(async () => {
  await closePool();
});

const D1 = "2026-12-01T10:00:00Z";
const D2 = "2026-12-02T10:00:00Z";
const DAY1 = "2026-12-01";
const DAY2 = "2026-12-02";

describe("学习计划", () => {
  it("p1 每日目标分钟数须为 10 到 300 的整数", async () => {
    const u = await freshUser("Asia/Shanghai");
    for (const bad of [9, 301, 20.5]) {
      const r = await api("POST", "/api/plans", {
        cookie: u.cookie,
        body: { daily_minutes: bad, plan_days: 30, at: D1 },
      });
      expect(r.status, `daily_minutes=${bad} 应 422：${errBody(r)}`).toBe(422);
    }
    const low = await api("POST", "/api/plans", {
      cookie: u.cookie,
      body: { daily_minutes: 10, plan_days: 30, at: D1 },
    });
    expect(low.status, errBody(low)).toBe(201);
    expect(field(low, "daily_minutes")).toBe(10);

    const u2 = await freshUser("Asia/Shanghai");
    const high = await api("POST", "/api/plans", {
      cookie: u2.cookie,
      body: { daily_minutes: 300, plan_days: 30, at: D1 },
    });
    expect(high.status, errBody(high)).toBe(201);
    expect(field(high, "daily_minutes")).toBe(300);
  });

  it("p2 计划天数须为 7 到 90 的整数", async () => {
    const u = await freshUser("Asia/Shanghai");
    for (const bad of [6, 91, 7.5]) {
      const r = await api("POST", "/api/plans", {
        cookie: u.cookie,
        body: { daily_minutes: 30, plan_days: bad, at: D1 },
      });
      expect(r.status, `plan_days=${bad} 应 422：${errBody(r)}`).toBe(422);
    }
    const min = await api("POST", "/api/plans", {
      cookie: u.cookie,
      body: { daily_minutes: 30, plan_days: 7, at: D1 },
    });
    expect(min.status, errBody(min)).toBe(201);
    expect(field(min, "plan_days")).toBe(7);

    const u2 = await freshUser("Asia/Shanghai");
    const max = await api("POST", "/api/plans", {
      cookie: u2.cookie,
      body: { daily_minutes: 30, plan_days: 90, at: D1 },
    });
    expect(max.status, errBody(max)).toBe(201);
    expect(field(max, "plan_days")).toBe(90);
  });

  it("p3 停用计划后不再生成今日任务", async () => {
    const u = await freshUser("Asia/Shanghai");
    const plan = await createPlan(u.cookie, { at: D1 });
    const before = await api("GET", `/api/me/plan?${qs({ at: D1 })}`, { cookie: u.cookie });
    expect(before.status, errBody(before)).toBe(200);
    expect(field(before, "today_task")).not.toBeNull();

    const off = await api("PATCH", `/api/plans/${String(plan.id)}`, {
      cookie: u.cookie,
      body: { active: false, at: D1 },
    });
    expect(off.status, errBody(off)).toBe(200);

    const after = await api("GET", `/api/me/plan?${qs({ at: D1 })}`, { cookie: u.cookie });
    expect(after.status, errBody(after)).toBe(200);
    expect(field(after, "today_task")).toBeNull();
    expect(field(after, "plan")).toBeNull();
    expect(field(after, "streak")).toBe(0);
    expect(field(after, "total_checkins")).toBe(0);
  });

  it("p4 改每日目标次日生效，当日仍按旧目标", async () => {
    const u = await freshUser("Asia/Shanghai");
    const plan = await createPlan(u.cookie, { at: D1, daily_minutes: 30 });

    const day1 = await api("GET", `/api/me/plan?${qs({ at: D1 })}`, { cookie: u.cookie });
    expect(field(day1, "today_task").planned_minutes).toBe(30);

    const patch = await api("PATCH", `/api/plans/${String(plan.id)}`, {
      cookie: u.cookie,
      body: { daily_minutes: 45, at: D1 },
    });
    expect(patch.status, errBody(patch)).toBe(200);

    const sameDay = await api("GET", `/api/me/plan?${qs({ at: D1 })}`, { cookie: u.cookie });
    expect(field(sameDay, "today_task").planned_minutes).toBe(30);
    expect(field(sameDay, "plan").daily_minutes_today).toBe(30);

    const nextDay = await api("GET", `/api/me/plan?${qs({ at: D2 })}`, { cookie: u.cookie });
    expect(field(nextDay, "today_task").planned_minutes).toBe(45);
    expect(field(nextDay, "plan").daily_minutes_today).toBe(45);
  });

  it("p5 删除计划保留打卡记录", async () => {
    const u = await freshUser("Asia/Shanghai");
    const plan = await createPlan(u.cookie, { at: D1 });
    expect((await checkin(u.cookie, D1, { minutes: 30 })).status).toBe(201);
    expect((await checkin(u.cookie, D2, { minutes: 30 })).status).toBe(201);

    const del = await api("DELETE", `/api/plans/${String(plan.id)}`, { cookie: u.cookie });
    expect(del.status, errBody(del)).toBe(200);
    expect(field(del, "deleted")).toBe(true);

    const rows = await q(`SELECT plan_id, minutes FROM study_checkins WHERE user_id = $1 ORDER BY checkin_date`, [
      u.id,
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.plan_id === null)).toBe(true);

    const after = await api("GET", `/api/me/plan?${qs({ at: D2 })}`, { cookie: u.cookie });
    expect(after.status, errBody(after)).toBe(200);
    expect(field(after, "plan")).toBeNull();
    expect(field(after, "today_task")).toBeNull();
    expect(field(after, "total_checkins")).toBe(2);
    expect(field(after, "streak")).toBe(2);
  });
});

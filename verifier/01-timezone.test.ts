// 组一：用户时区与自然日（6 例）。期望值来自 TASK.md §3.2 契约：
// 「今日」= 用户 timezone 在时刻 at 的本地日历日（YYYY-MM-DD），周报按本地周一归属。
// 时间全部用固定 at 传入，断言与判分墙钟无关。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { api, closePool, createPlan, errBody, field, freshUser, qs, resetDb } from "./harness";

beforeAll(() => {
  resetDb();
});

afterAll(async () => {
  await closePool();
});

describe("时区与自然日", () => {
  it("tz1 UTC+8 今日边界：23:30 属当日、00:30 属次日", async () => {
    const u = await freshUser("Asia/Shanghai");
    const r1 = await api("GET", `/api/me/plan?${qs({ at: "2026-12-27T15:30:00Z" })}`, { cookie: u.cookie });
    expect(r1.status, errBody(r1)).toBe(200);
    // 上海 2026-12-27 23:30
    expect(field(r1, "today")).toBe("2026-12-27");

    const r2 = await api("GET", `/api/me/plan?${qs({ at: "2026-12-27T16:30:00Z" })}`, { cookie: u.cookie });
    expect(r2.status, errBody(r2)).toBe(200);
    // 上海 2026-12-28 00:30（同一 UTC 日，本地已跨日）
    expect(field(r2, "today")).toBe("2026-12-28");
  });

  it("tz2 同一时刻 UTC-5 学员仍为前一日", async () => {
    const sh = await freshUser("Asia/Shanghai");
    const ny = await freshUser("America/New_York");
    const at = "2026-12-28T04:30:00Z"; // 上海 12-28 12:30，纽约 12-27 23:30（EST）
    const rSh = await api("GET", `/api/me/plan?${qs({ at })}`, { cookie: sh.cookie });
    const rNy = await api("GET", `/api/me/plan?${qs({ at })}`, { cookie: ny.cookie });
    expect(field(rSh, "today"), errBody(rSh)).toBe("2026-12-28");
    expect(field(rNy, "today"), errBody(rNy)).toBe("2026-12-27");
  });

  it("tz3 计划开始日按用户时区当天计算", async () => {
    const sh = await freshUser("Asia/Shanghai");
    const pSh = await createPlan(sh.cookie, { at: "2026-12-27T16:30:00Z" }); // 上海 12-28 00:30
    expect(pSh.start_date).toBe("2026-12-28");

    const la = await freshUser("America/Los_Angeles");
    const pLa = await createPlan(la.cookie, { at: "2026-12-28T03:00:00Z" }); // 洛杉矶 12-27 19:00
    expect(pLa.start_date).toBe("2026-12-27");
  });

  it("tz4 周一归属按用户时区：同一时刻一个已是新周、一个仍是旧周", async () => {
    const sh = await freshUser("Asia/Shanghai");
    const la = await freshUser("America/Los_Angeles");
    const at = "2026-12-27T16:30:00Z"; // 上海 12-28 00:30（周一），洛杉矶 12-27 08:30（周日）
    const wSh = await api("GET", `/api/stats/weekly?${qs({ at })}`, { cookie: sh.cookie });
    expect(wSh.status, errBody(wSh)).toBe(200);
    expect(field(wSh, "week_start")).toBe("2026-12-28");
    expect(field(wSh, "week_end")).toBe("2027-01-03");

    const wLa = await api("GET", `/api/stats/weekly?${qs({ at })}`, { cookie: la.cookie });
    expect(wLa.status, errBody(wLa)).toBe(200);
    expect(field(wLa, "week_start")).toBe("2026-12-21");
    expect(field(wLa, "week_end")).toBe("2026-12-27");
  });

  it("tz5 跨日 00:00 打卡归属按用户本地日期", async () => {
    const sh = await freshUser("Asia/Shanghai");
    const r1 = await api("POST", "/api/checkins", {
      cookie: sh.cookie,
      body: { minutes: 30, at: "2026-12-27T15:59:59Z" }, // 上海 12-27 23:59:59
    });
    expect(r1.status, errBody(r1)).toBe(201);
    expect(field(r1, "checkin_date")).toBe("2026-12-27");

    const r2 = await api("POST", "/api/checkins", {
      cookie: sh.cookie,
      body: { minutes: 30, at: "2026-12-27T16:00:00Z" }, // 上海 12-28 00:00:00
    });
    expect(r2.status, errBody(r2)).toBe(201);
    expect(field(r2, "checkin_date")).toBe("2026-12-28");
  });

  it("tz6 周报按本地自然日聚合：周日与周一的打卡分属两周", async () => {
    const sh = await freshUser("Asia/Shanghai");
    const c1 = await api("POST", "/api/checkins", {
      cookie: sh.cookie,
      body: { minutes: 45, at: "2026-12-27T15:30:00Z" }, // 上海 12-27（周日）23:30
    });
    expect(c1.status, errBody(c1)).toBe(201);
    const c2 = await api("POST", "/api/checkins", {
      cookie: sh.cookie,
      body: { minutes: 60, at: "2026-12-27T16:30:00Z" }, // 上海 12-28（周一）00:30
    });
    expect(c2.status, errBody(c2)).toBe(201);

    const w = await api("GET", `/api/stats/weekly?${qs({ at: "2026-12-27T16:30:00Z" })}`, { cookie: sh.cookie });
    expect(w.status, errBody(w)).toBe(200);
    expect(field(w, "week_start")).toBe("2026-12-28");
    const days = field<{ date: string; minutes: number; checked_in: boolean }[]>(w, "days");
    expect(days).toHaveLength(7);
    expect(days[0]).toEqual({ date: "2026-12-28", minutes: 60, checked_in: true });
    expect(days[6]).toEqual({ date: "2027-01-03", minutes: 0, checked_in: false });
    // 周日 12-27 的 45 分钟属于上一周，不进本周汇总
    expect(field(w, "total_minutes")).toBe(60);
    expect(field(w, "checkin_days")).toBe(1);
  });
});

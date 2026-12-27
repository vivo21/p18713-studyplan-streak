// 组二：打卡与连续天数（7 例）。期望值由 TASK.md §3.4 的回溯规则手工推出：
// 锚日 = 今日（若今日已正常打卡）否则昨日；逐日向前数正常打卡日；
// 仅当缺口恰好 1 天且该缺口前一日有正常打卡、宽限卡未用时，宽限卡覆盖该缺口一天（计入 streak、不落打卡行）；
// 补卡行（source=makeup）不计入 streak，只入 total_checkins。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  api,
  checkin,
  closePool,
  createPlan,
  errBody,
  field,
  freshUser,
  one,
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

// 判分统一用 2026-12-01 起的固定日期（上海用户，at 取 10:00Z = 本地 18:00 同日）。
const D1 = "2026-12-01";
const D2 = "2026-12-02";
const D3 = "2026-12-03";
const D4 = "2026-12-04";
const D5 = "2026-12-05";
const D6 = "2026-12-06";
const at = (d: string) => `${d}T10:00:00Z`;

async function snapshot(cookie: string, day: string) {
  const r = await api("GET", `/api/me/plan?${qs({ at: at(day) })}`, { cookie });
  expect(r.status, errBody(r)).toBe(200);
  return r.body as Record<string, unknown>;
}

async function setup() {
  const u = await freshUser("Asia/Shanghai");
  await createPlan(u.cookie, { at: at(D1) });
  return u;
}

describe("打卡与连续天数", () => {
  it("s1 首次打卡连续天数为 1", async () => {
    const u = await setup();
    const r = await checkin(u.cookie, at(D1));
    expect(r.status, errBody(r)).toBe(201);
    expect(field(r, "created")).toBe(true);
    expect(field(r, "checkin_date")).toBe(D1);
    expect(field(r, "streak")).toBe(1);

    const snap = await snapshot(u.cookie, D1);
    expect(snap.streak).toBe(1);
    expect(snap.total_checkins).toBe(1);
    expect((snap.today_task as Record<string, unknown>).done).toBe(true);
  });

  it("s2 连续两天打卡连续天数为 2", async () => {
    const u = await setup();
    expect((await checkin(u.cookie, at(D1))).status).toBe(201);
    expect((await checkin(u.cookie, at(D2))).status).toBe(201);
    const snap = await snapshot(u.cookie, D2);
    expect(snap.streak).toBe(2);
    expect(snap.total_checkins).toBe(2);
  });

  it("s3 漏卡两天后重新打卡，连续天数归 1（缺口多于一天不触发宽限卡）", async () => {
    const u = await setup();
    expect((await checkin(u.cookie, at(D1))).status).toBe(201);
    expect((await checkin(u.cookie, at(D2))).status).toBe(201);
    expect((await checkin(u.cookie, at(D5))).status).toBe(201);
    const snap = await snapshot(u.cookie, D5);
    expect(snap.streak).toBe(1);
    expect((snap.plan as Record<string, unknown>).grace_used).toBe(false);
  });

  it("s4 宽限卡只生效一次：恰好漏一天延续连续天数且不落打卡行，再次漏卡断签", async () => {
    const u = await setup();
    expect((await checkin(u.cookie, at(D1))).status).toBe(201);
    expect((await checkin(u.cookie, at(D2))).status).toBe(201);

    // 漏 D3，D4 再打卡：D3 恰缺一天，D2 有正常打卡 → 宽限卡覆盖 D3
    expect((await checkin(u.cookie, at(D4))).status).toBe(201);
    const snap4 = await snapshot(u.cookie, D4);
    expect(snap4.streak).toBe(4); // D4, D3（宽限）, D2, D1
    expect((snap4.plan as Record<string, unknown>).grace_used).toBe(true);
    expect(snap4.total_checkins).toBe(3); // 宽限日不生成打卡记录
    const rows = await scalar(`SELECT count(*)::int FROM study_checkins WHERE user_id = $1 AND source = 'normal'`, [
      u.id,
    ]);
    expect(rows).toBe(3);
    // 宽限日当天确实没有打卡行
    const graceDay = await one(`SELECT 1 AS x FROM study_checkins WHERE user_id = $1 AND checkin_date = $2`, [
      u.id,
      D3,
    ]);
    expect(graceDay).toBeUndefined();
    // 宽限卡已落库
    const plan = await one(`SELECT grace_used FROM study_plans WHERE user_id = $1 AND active`, [u.id]);
    expect(plan?.grace_used).toBe(true);

    // 再漏 D5，D6 打卡：宽限卡已用尽 → 断签，连续天数归 1
    expect((await checkin(u.cookie, at(D6))).status).toBe(201);
    const snap6 = await snapshot(u.cookie, D6);
    expect(snap6.streak).toBe(1);
    expect((snap6.plan as Record<string, unknown>).grace_used).toBe(true);
    expect(snap6.total_checkins).toBe(4);
  });

  it("s5 补卡不计入连续天数，只累计打卡次数", async () => {
    const u = await setup();
    expect((await checkin(u.cookie, at(D1))).status).toBe(201);
    expect((await checkin(u.cookie, at(D2))).status).toBe(201);
    expect((await checkin(u.cookie, at(D4))).status).toBe(201); // 用掉宽限卡
    expect((await checkin(u.cookie, at(D6))).status).toBe(201); // 漏 D5，断签 → streak=1
    const before = await snapshot(u.cookie, D6);
    expect(before.streak).toBe(1);

    // 补卡 D5：合法区间 [today-7, today-1]，写入 source=makeup
    const mk = await api("POST", "/api/checkins", {
      cookie: u.cookie,
      body: { minutes: 25, makeup_for: D5, at: at(D6) },
    });
    expect(mk.status, errBody(mk)).toBe(201);
    expect(field(mk, "checkin_date")).toBe(D5);
    expect(field(mk, "source")).toBe("makeup");

    const row = await one(`SELECT source, minutes FROM study_checkins WHERE user_id = $1 AND checkin_date = $2`, [
      u.id,
      D5,
    ]);
    expect(row?.source).toBe("makeup");
    expect(Number(row?.minutes)).toBe(25);

    // 补卡不修复连续天数
    const after = await snapshot(u.cookie, D6);
    expect(after.streak).toBe(1);
    expect(after.total_checkins).toBe(5); // D1,D2,D4,D6 正常 + D5 补卡

    // 补卡范围：今天与超过 7 天前均拒绝
    const todayMakeup = await api("POST", "/api/checkins", {
      cookie: u.cookie,
      body: { minutes: 20, makeup_for: D6, at: at(D6) },
    });
    expect(todayMakeup.status, errBody(todayMakeup)).toBe(422);
    const tooOld = await api("POST", "/api/checkins", {
      cookie: u.cookie,
      body: { minutes: 20, makeup_for: "2026-11-20", at: at(D6) },
    });
    expect(tooOld.status, errBody(tooOld)).toBe(422);
  });

  it("s6 同日重复打卡幂等：只落一条、不覆盖分钟数、连续天数不叠加", async () => {
    const u = await setup();
    const first = await checkin(u.cookie, at(D1), { minutes: 40 });
    expect(first.status, errBody(first)).toBe(201);
    expect(field(first, "created")).toBe(true);

    const second = await checkin(u.cookie, at(D1), { minutes: 99 });
    expect(second.status, errBody(second)).toBe(200);
    expect(field(second, "created")).toBe(false);
    expect(field(second, "minutes")).toBe(40);
    expect(field(second, "streak")).toBe(1);

    const rows = await q(`SELECT minutes FROM study_checkins WHERE user_id = $1 AND checkin_date = $2`, [u.id, D1]);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].minutes)).toBe(40);
    const snap = await snapshot(u.cookie, D1);
    expect(snap.streak).toBe(1);
    expect(snap.total_checkins).toBe(1);
  });

  it("s7 打卡分钟数须为 1 到 720 的整数", async () => {
    const u = await setup();
    for (const bad of [0, 721, 1.5, "30"]) {
      const r = await checkin(u.cookie, at(D1), { minutes: bad });
      expect(r.status, `minutes=${JSON.stringify(bad)} 应 422：${errBody(r)}`).toBe(422);
    }
    const oneMin = await checkin(u.cookie, at(D1), { minutes: 1 });
    expect(oneMin.status, errBody(oneMin)).toBe(201);
    const full = await checkin(u.cookie, at(D2), { minutes: 720 });
    expect(full.status, errBody(full)).toBe(201);
  });
});

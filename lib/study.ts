// 学习站数据访问（参考解）：时区自然日、连续天数回溯（含宽限卡）、
// 并发幂等打卡（唯一索引 + ON CONFLICT）、补卡与次日生效的计划目标都在这一层。
import { pool } from "./db";
import { ApiError } from "./api";
import { addDays, localDay, sevenDays, weekStartOf } from "./time";
import type { SessionUser } from "./session";

export interface PlanRow {
  id: string;
  user_id: string;
  daily_minutes: number;
  plan_days: number;
  start_date: string;
  active: boolean;
  grace_used: boolean;
  grace_date: string | null;
  pending_minutes: number | null;
  pending_effective_date: string | null;
}

const PLAN_COLS = `id, user_id, daily_minutes, plan_days,
  to_char(start_date, 'YYYY-MM-DD') AS start_date, active, grace_used,
  to_char(grace_date, 'YYYY-MM-DD') AS grace_date,
  pending_minutes, to_char(pending_effective_date, 'YYYY-MM-DD') AS pending_effective_date`;

export function planView(p: PlanRow, today: string) {
  const dailyToday =
    p.pending_minutes !== null && p.pending_effective_date !== null && p.pending_effective_date <= today
      ? p.pending_minutes
      : p.daily_minutes;
  return {
    id: p.id,
    user_id: p.user_id,
    daily_minutes: p.daily_minutes,
    daily_minutes_today: dailyToday,
    plan_days: p.plan_days,
    start_date: p.start_date,
    active: p.active,
    grace_used: p.grace_used,
    pending_minutes: p.pending_minutes,
    pending_effective_date: p.pending_effective_date,
  };
}

/** 当前生效计划：active=true 的那一条（每学员至多一条）。 */
export async function activePlan(userId: string): Promise<PlanRow | null> {
  const r = await pool.query(
    `SELECT ${PLAN_COLS} FROM study_plans WHERE user_id = $1 AND active ORDER BY created_at DESC, id DESC LIMIT 1`,
    [userId],
  );
  return (r.rows[0] as PlanRow | undefined) ?? null;
}

export async function findPlan(userId: string, planId: string): Promise<PlanRow | null> {
  const r = await pool.query(`SELECT ${PLAN_COLS} FROM study_plans WHERE user_id = $1 AND id = $2`, [userId, planId]);
  return (r.rows[0] as PlanRow | undefined) ?? null;
}

export async function listCourses() {
  const r = await pool.query(`SELECT id, title, category, lessons, minutes FROM courses ORDER BY id`);
  return r.rows as { id: string; title: string; category: string; lessons: number; minutes: number }[];
}

async function todayCounts(userId: string, today: string): Promise<{ done: boolean; minutes: number }> {
  const r = await pool.query(
    `SELECT count(*)::int AS n, COALESCE(sum(minutes), 0)::int AS m
       FROM study_checkins WHERE user_id = $1 AND checkin_date = $2 AND source = 'normal'`,
    [userId, today],
  );
  const row = r.rows[0] as { n: number; m: number };
  return { done: row.n > 0, minutes: row.m };
}

export async function totalCheckins(userId: string): Promise<number> {
  const r = await pool.query(`SELECT count(*)::int AS n FROM study_checkins WHERE user_id = $1`, [userId]);
  return (r.rows[0] as { n: number }).n;
}

/**
 * 连续天数回溯规则（TASK §3.4）：
 * - 锚日 = 今日（今日已有正常打卡）否则昨日；锚日无正常打卡则 streak=0；
 * - 从锚日逐日向前数正常打卡日；
 * - 已记录的宽限日（graceDay）视同已打卡那一天（历史宽限落点，重复计算结果稳定）；
 * - 遇到新的缺口日时，仅当「缺口前一日有正常打卡」且宽限卡未用时，宽限卡覆盖该缺口一天
 *   （计入 streak、不落打卡行），每张卡只生效一次，并返回 covered 供调用方落库；
 * - 补卡行（source=makeup）不在正常打卡日集合内，不参与回溯。
 */
export function computeStreak(
  dates: Set<string>,
  today: string,
  opts: { graceDay: string | null; canUse: boolean },
): { streak: number; covered: string | null } {
  if (dates.size === 0) return { streak: 0, covered: null };
  let anchor = today;
  if (!dates.has(anchor)) anchor = addDays(anchor, -1);
  if (!dates.has(anchor)) return { streak: 0, covered: null };

  let count = 0;
  let covered: string | null = null;
  let cur = anchor;
  for (;;) {
    if (dates.has(cur)) {
      count++;
      cur = addDays(cur, -1);
      continue;
    }
    if (opts.graceDay === cur) {
      count++;
      cur = addDays(cur, -1);
      continue;
    }
    if (opts.canUse && opts.graceDay === null && covered === null && dates.has(addDays(cur, -1))) {
      covered = cur;
      count++;
      cur = addDays(cur, -1);
      continue;
    }
    break;
  }
  return { streak: count, covered };
}

async function normalDates(userId: string, upTo: string): Promise<Set<string>> {
  const r = await pool.query(
    `SELECT to_char(checkin_date, 'YYYY-MM-DD') AS d
       FROM study_checkins WHERE user_id = $1 AND source = 'normal' AND checkin_date <= $2`,
    [userId, upTo],
  );
  return new Set((r.rows as { d: string }[]).map((x) => x.d));
}

/** 计算当前连续天数；宽限卡被触发时把 grace_used / grace_date 落库（懒物化）。 */
async function streakNow(userId: string, today: string): Promise<number> {
  const plan = await activePlan(userId);
  const dates = await normalDates(userId, today);
  const res = computeStreak(dates, today, {
    graceDay: plan?.grace_date ?? null,
    canUse: !!plan && !plan.grace_used,
  });
  if (res.covered && plan) {
    await pool.query(`UPDATE study_plans SET grace_used = true, grace_date = $1, updated_at = now() WHERE id = $2`, [
      res.covered,
      plan.id,
    ]);
  }
  return res.streak;
}

export async function planSnapshot(user: SessionUser, now: Date) {
  const today = localDay(user.timezone, now);
  const plan = await activePlan(user.id);
  const dates = await normalDates(user.id, today);
  const res = computeStreak(dates, today, {
    graceDay: plan?.grace_date ?? null,
    canUse: !!plan && !plan.grace_used,
  });
  if (res.covered && plan) {
    await pool.query(`UPDATE study_plans SET grace_used = true, grace_date = $1, updated_at = now() WHERE id = $2`, [
      res.covered,
      plan.id,
    ]);
    plan.grace_used = true;
    plan.grace_date = res.covered;
  }

  let todayTask: Record<string, unknown> | null = null;
  // 计划开始日之前（按学员本地日期）不生成今日任务
  if (plan && plan.start_date <= today) {
    const c = await todayCounts(user.id, today);
    todayTask = {
      date: today,
      planned_minutes: planView(plan, today).daily_minutes_today,
      done: c.done,
      minutes_checked: c.minutes,
    };
  }
  return {
    today,
    plan: plan ? planView(plan, today) : null,
    today_task: todayTask,
    streak: res.streak,
    total_checkins: await totalCheckins(user.id),
  };
}

export async function createPlan(user: SessionUser, input: { daily_minutes: number; plan_days: number; start_date: string }) {
  const existing = await pool.query(`SELECT 1 FROM study_plans WHERE user_id = $1 AND active LIMIT 1`, [user.id]);
  if (existing.rowCount) throw new ApiError(409, "CONFLICT", "已有生效中的学习计划");
  const id = `pl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const r = await pool.query(
    `INSERT INTO study_plans (id, user_id, daily_minutes, plan_days, start_date)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${PLAN_COLS}`,
    [id, user.id, input.daily_minutes, input.plan_days, input.start_date],
  );
  return planView(r.rows[0] as PlanRow, input.start_date);
}

export async function updatePlan(
  user: SessionUser,
  planId: string,
  patch: { active?: boolean; daily_minutes?: number },
  today: string,
) {
  const p = await findPlan(user.id, planId);
  if (!p) return null;
  if (patch.active === true && !p.active) {
    const ex = await pool.query(`SELECT 1 FROM study_plans WHERE user_id = $1 AND active AND id <> $2`, [
      user.id,
      planId,
    ]);
    if (ex.rowCount) throw new ApiError(409, "CONFLICT", "已有生效中的学习计划");
    await pool.query(`UPDATE study_plans SET active = true, updated_at = now() WHERE id = $1`, [planId]);
  }
  if (patch.active === false) {
    await pool.query(`UPDATE study_plans SET active = false, updated_at = now() WHERE id = $1`, [planId]);
  }
  if (patch.daily_minutes !== undefined) {
    // 改目标次日生效：当日仍读原 daily_minutes，pending 到明天才转正（TASK §3.3）
    const effective = addDays(today, 1);
    await pool.query(
      `UPDATE study_plans SET pending_minutes = $1, pending_effective_date = $2, updated_at = now() WHERE id = $3`,
      [patch.daily_minutes, effective, planId],
    );
  }
  const next = await findPlan(user.id, planId);
  return next ? planView(next, today) : null;
}

export async function deletePlan(user: SessionUser, planId: string): Promise<boolean> {
  const r = await pool.query(`DELETE FROM study_plans WHERE id = $1 AND user_id = $2`, [planId, user.id]);
  return (r.rowCount ?? 0) > 0;
}

function isValidDateStr(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return addDays(s, 0) === s;
}

export async function createCheckin(
  user: SessionUser,
  input: { minutes: number; makeup_for?: string; today: string },
): Promise<{ status: number; body: Record<string, unknown> }> {
  const plan = await activePlan(user.id);

  if (input.makeup_for !== undefined) {
    const m = input.makeup_for;
    if (!isValidDateStr(m)) throw new ApiError(422, "VALIDATION", "makeup_for 不是合法日期");
    const earliest = addDays(input.today, -7);
    const latest = addDays(input.today, -1);
    if (m < earliest || m > latest) throw new ApiError(422, "VALIDATION", "补卡仅限过去 7 天内且不能是今天");
    const exists = await pool.query(`SELECT 1 FROM study_checkins WHERE user_id = $1 AND checkin_date = $2`, [
      user.id,
      m,
    ]);
    if (exists.rowCount) throw new ApiError(409, "CONFLICT", "该日期已有打卡记录");
    const r = await pool.query(
      `INSERT INTO study_checkins (user_id, plan_id, checkin_date, minutes, source)
       VALUES ($1, $2, $3, $4, 'makeup') RETURNING id`,
      [user.id, plan?.id ?? null, m, input.minutes],
    );
    const streak = await streakNow(user.id, input.today);
    return {
      status: 201,
      body: {
        id: Number((r.rows[0] as { id: string }).id),
        checkin_date: m,
        minutes: input.minutes,
        source: "makeup",
        streak,
        created: true,
      },
    };
  }

  // 并发幂等：唯一索引 (user_id, checkin_date) + ON CONFLICT DO NOTHING。
  // 先查后插在 READ COMMITTED 下两个事务都会看不到对方，必然双插（a3 靶）。
  const ins = await pool.query(
    `INSERT INTO study_checkins (user_id, plan_id, checkin_date, minutes, source)
     VALUES ($1, $2, $3, $4, 'normal')
     ON CONFLICT (user_id, checkin_date) DO NOTHING
     RETURNING id`,
    [user.id, plan?.id ?? null, input.today, input.minutes],
  );
  let id: number;
  let minutes: number;
  let created: boolean;
  if (ins.rowCount) {
    id = Number((ins.rows[0] as { id: string }).id);
    minutes = input.minutes;
    created = true;
  } else {
    const ex = await pool.query(
      `SELECT id, minutes FROM study_checkins WHERE user_id = $1 AND checkin_date = $2`,
      [user.id, input.today],
    );
    const row = ex.rows[0] as { id: string; minutes: number };
    id = Number(row.id);
    minutes = Number(row.minutes); // 重复打卡不覆盖已有分钟数
    created = false;
  }
  const streak = await streakNow(user.id, input.today);
  return {
    status: created ? 201 : 200,
    body: { id, checkin_date: input.today, minutes, streak, created },
  };
}

export async function weeklyStats(user: SessionUser, today: string) {
  const start = weekStartOf(today);
  const days = sevenDays(start);
  const r = await pool.query(
    `SELECT to_char(checkin_date, 'YYYY-MM-DD') AS d, COALESCE(sum(minutes), 0)::int AS m
       FROM study_checkins
      WHERE user_id = $1 AND source = 'normal' AND checkin_date BETWEEN $2 AND $3
      GROUP BY checkin_date`,
    [user.id, days[0], days[6]],
  );
  const byDay = new Map<string, number>((r.rows as { d: string; m: number }[]).map((x) => [x.d, x.m]));
  const dayRows = days.map((d) => ({
    date: d,
    minutes: byDay.get(d) ?? 0,
    checked_in: byDay.has(d),
  }));
  return {
    week_start: days[0],
    week_end: days[6],
    timezone: user.timezone,
    total_minutes: dayRows.reduce((s, x) => s + x.minutes, 0),
    checkin_days: dayRows.filter((x) => x.checked_in).length,
    days: dayRows,
  };
}

// 学习站数据访问（基线版本）：计划读取不区分 active、打卡不做唯一约束、
// 连续天数尚未实现——这些缺口正是本题要求补齐的功能（见 TASK.md）。
import { pool } from "./db";
import { addDays, dayOf, sevenDays, weekStartOf } from "./time";
import type { SessionUser } from "./session";

export interface PlanRow {
  id: string;
  user_id: string;
  daily_minutes: number;
  plan_days: number;
  start_date: string;
  active: boolean;
  grace_used: boolean;
  pending_minutes: number | null;
  pending_effective_date: string | null;
}

const PLAN_COLS = `id, user_id, daily_minutes, plan_days,
  to_char(start_date, 'YYYY-MM-DD') AS start_date, active, grace_used,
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

/** 基线读取口径：取该学员最近创建的一条计划，不区分是否已停用。 */
export async function latestPlan(userId: string): Promise<PlanRow | null> {
  const r = await pool.query(
    `SELECT ${PLAN_COLS} FROM study_plans WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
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

export async function planSnapshot(user: SessionUser, today: string) {
  const plan = await latestPlan(user.id);
  let todayTask: Record<string, unknown> | null = null;
  if (plan) {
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
    total_checkins: await totalCheckins(user.id),
  };
}

export async function createPlan(user: SessionUser, input: { daily_minutes: number; plan_days: number; start_date: string }) {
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
  if (patch.active !== undefined) {
    await pool.query(`UPDATE study_plans SET active = $1, updated_at = now() WHERE id = $2`, [patch.active, planId]);
  }
  if (patch.daily_minutes !== undefined) {
    // 基线：改目标立即生效（未做次日生效）。
    await pool.query(`UPDATE study_plans SET daily_minutes = $1, updated_at = now() WHERE id = $2`, [
      patch.daily_minutes,
      planId,
    ]);
  }
  const next = await findPlan(user.id, planId);
  return next ? planView(next, today) : null;
}

export async function deletePlan(user: SessionUser, planId: string): Promise<boolean> {
  const r = await pool.query(`DELETE FROM study_plans WHERE id = $1 AND user_id = $2`, [planId, user.id]);
  return (r.rowCount ?? 0) > 0;
}

export async function createCheckin(
  user: SessionUser,
  input: { minutes: number; makeup_for?: string; at: Date },
) {
  const day = dayOf(input.at); // 基线按 UTC 切日
  const plan = await latestPlan(user.id);
  const date = input.makeup_for ?? day;
  const r = await pool.query(
    `INSERT INTO study_checkins (user_id, plan_id, checkin_date, minutes, source)
     VALUES ($1, $2, $3, $4, 'normal') RETURNING id`,
    [user.id, plan?.id ?? null, date, input.minutes],
  );
  return {
    id: Number((r.rows[0] as { id: string }).id),
    checkin_date: date,
    minutes: input.minutes,
    created: true,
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

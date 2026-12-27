// 学习站数据访问（第二实现，与参考解机制不重叠）：
// D1 今日：SQL `AT TIME ZONE` 计算（参考解用 ICU 的 Intl.DateTimeFormat 在应用层算）；
// D2 连续天数：一条递归 CTE 在库内回溯（参考解在 JS 里逐日回溯），宽限日同样落在 grace_date；
// D3 打卡：插入、冲突读取与 streak 重算包在同一个事务里（参考解用多条独立语句）。
import type { Pool, PoolClient } from "pg";
import { pool, withTransaction } from "./db";
import { ApiError } from "./api";
import { addDays, sevenDays, weekStartOf } from "./time";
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

type Queryable = Pool | PoolClient;

/** D1：时刻 at 在时区 tz 的本地日期，由 PostgreSQL 的时区库计算。 */
export async function localDayOf(tz: string, at: Date): Promise<string> {
  const r = await pool.query(`SELECT (($1::timestamptz) AT TIME ZONE $2)::date::text AS d`, [
    at.toISOString(),
    tz,
  ]);
  return (r.rows[0] as { d: string }).d;
}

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

export async function activePlan(userId: string, q: Queryable = pool): Promise<PlanRow | null> {
  const r = await q.query(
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

async function todayCounts(q: Queryable, userId: string, today: string) {
  const r = await q.query(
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
 * D2：递归 CTE 回溯连续打卡天数（TASK §3.4 规则）。
 * 锚日=今日（今日有正常打卡）否则昨日；每步向前一天：正常打卡日继续；
 * 已记录宽限日（grace_date）视同打卡日；否则在卡未用、且缺口前一日有正常打卡时
 * 用新宽限日覆盖缺口（返回 covered 供落库）。
 */
async function streakSql(
  q: Queryable,
  userId: string,
  today: string,
  plan: PlanRow | null,
): Promise<{ streak: number; covered: string | null }> {
  const graceDay = plan?.grace_date ?? null;
  const canUse = !!plan && !plan.grace_used;
  const r = await q.query(
    `WITH RECURSIVE anchor AS (
       SELECT CASE
                WHEN EXISTS (SELECT 1 FROM study_checkins c WHERE c.user_id = $1 AND c.source = 'normal' AND c.checkin_date = $2::date)
                THEN $2::date ELSE $2::date - 1 END AS d
     ),
     walk(d, streak, covered) AS (
       SELECT a.d, 1, NULL::date
         FROM anchor a
        WHERE EXISTS (SELECT 1 FROM study_checkins c WHERE c.user_id = $1 AND c.source = 'normal' AND c.checkin_date = a.d)
       UNION ALL
       SELECT w.d - 1,
              w.streak + 1,
              CASE
                WHEN EXISTS (SELECT 1 FROM study_checkins c WHERE c.user_id = $1 AND c.source = 'normal' AND c.checkin_date = w.d - 1) THEN w.covered
                WHEN $3::date IS NOT NULL AND $3::date = w.d - 1 THEN w.covered
                WHEN $4::boolean AND $3::date IS NULL AND w.covered IS NULL
                     AND EXISTS (SELECT 1 FROM study_checkins c WHERE c.user_id = $1 AND c.source = 'normal' AND c.checkin_date = w.d - 2)
                THEN w.d - 1
                ELSE NULL END
         FROM walk w
        WHERE EXISTS (SELECT 1 FROM study_checkins c WHERE c.user_id = $1 AND c.source = 'normal' AND c.checkin_date = w.d - 1)
           OR ($3::date IS NOT NULL AND $3::date = w.d - 1)
           OR ($4::boolean AND $3::date IS NULL AND w.covered IS NULL
               AND EXISTS (SELECT 1 FROM study_checkins c WHERE c.user_id = $1 AND c.source = 'normal' AND c.checkin_date = w.d - 2))
     )
     SELECT streak, covered FROM walk ORDER BY d ASC LIMIT 1`,
    [userId, today, graceDay, canUse],
  );
  const row = r.rows[0] as { streak: number; covered: string | null } | undefined;
  if (!row) return { streak: 0, covered: null };
  const covered = row.covered ?? null;
  if (covered && plan) {
    await q.query(`UPDATE study_plans SET grace_used = true, grace_date = $1, updated_at = now() WHERE id = $2`, [
      covered,
      plan.id,
    ]);
  }
  return { streak: Number(row.streak), covered };
}

export async function planSnapshot(user: SessionUser, now: Date) {
  const today = await localDayOf(user.timezone, now);
  const plan = await activePlan(user.id);
  const st = await streakSql(pool, user.id, today, plan);
  if (st.covered && plan) {
    plan.grace_used = true;
    plan.grace_date = st.covered;
  }

  let todayTask: Record<string, unknown> | null = null;
  if (plan && plan.start_date <= today) {
    const c = await todayCounts(pool, user.id, today);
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
    streak: st.streak,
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
    await pool.query(
      `UPDATE study_plans SET pending_minutes = $1, pending_effective_date = $2, updated_at = now() WHERE id = $3`,
      [patch.daily_minutes, addDays(today, 1), planId],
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
  // D3：整次打卡（查计划、插入/冲突读取、streak 重算与宽限日落库）在一个事务内完成。
  return withTransaction(async (c) => {
    const plan = await activePlan(user.id, c);

    if (input.makeup_for !== undefined) {
      const m = input.makeup_for;
      if (!isValidDateStr(m)) throw new ApiError(422, "VALIDATION", "makeup_for 不是合法日期");
      const earliest = addDays(input.today, -7);
      const latest = addDays(input.today, -1);
      if (m < earliest || m > latest) throw new ApiError(422, "VALIDATION", "补卡仅限过去 7 天内且不能是今天");
      const exists = await c.query(`SELECT 1 FROM study_checkins WHERE user_id = $1 AND checkin_date = $2`, [
        user.id,
        m,
      ]);
      if (exists.rowCount) throw new ApiError(409, "CONFLICT", "该日期已有打卡记录");
      const r = await c.query(
        `INSERT INTO study_checkins (user_id, plan_id, checkin_date, minutes, source)
         VALUES ($1, $2, $3, $4, 'makeup') RETURNING id`,
        [user.id, plan?.id ?? null, m, input.minutes],
      );
      const st = await streakSql(c, user.id, input.today, plan);
      return {
        status: 201,
        body: {
          id: Number((r.rows[0] as { id: string }).id),
          checkin_date: m,
          minutes: input.minutes,
          source: "makeup",
          streak: st.streak,
          created: true,
        },
      };
    }

    const ins = await c.query(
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
      const ex = await c.query(`SELECT id, minutes FROM study_checkins WHERE user_id = $1 AND checkin_date = $2`, [
        user.id,
        input.today,
      ]);
      const row = ex.rows[0] as { id: string; minutes: number };
      id = Number(row.id);
      minutes = Number(row.minutes);
      created = false;
    }
    const st = await streakSql(c, user.id, input.today, plan);
    return {
      status: created ? 201 : 200,
      body: { id, checkin_date: input.today, minutes, streak: st.streak, created },
    };
  });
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

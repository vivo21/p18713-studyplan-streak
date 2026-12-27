// studyplan 合成数据装载器。
// 为什么这样写：题包不许出现真实学员信息；所有数据由固定 SEED 推出，日期用固定锚点
// 而非 now()——两次装载的指纹与计数逐字节一致，台账可当场回读。
// 8 门课程、40 名学员（6 个时区）、3 个既有计划与 600 条打卡（3 人 × 连续 200 天）。
import { createHash } from "node:crypto";
// pg 是 CommonJS 包，ESM 下只能走默认导出再解构，命名导入会直接 SyntaxError。
import pg from "pg";
const { Pool } = pg;

const SEED = 20261224;
const DAY = 86_400_000;
const START_UTC = Date.UTC(2026, 5, 8); // 2026-06-08，200 天连续打卡的起点
const url = process.env.STUDYPLAN_DB_URL ?? "postgres://postgres:clawhunt123@127.0.0.1:5433/studyplan";

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const dayStr = (ms) => new Date(ms).toISOString().slice(0, 10);
const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");

const COURSES = [
  { id: "c_01", title: "前端工程入门", category: "前端", lessons: 24, minutes: 360 },
  { id: "c_02", title: "TypeScript 进阶", category: "前端", lessons: 18, minutes: 300 },
  { id: "c_03", title: "React 组件设计", category: "前端", lessons: 22, minutes: 420 },
  { id: "c_04", title: "Next.js 全栈实战", category: "全栈", lessons: 30, minutes: 600 },
  { id: "c_05", title: "数据库与 SQL 基础", category: "后端", lessons: 20, minutes: 380 },
  { id: "c_06", title: "算法与数据结构", category: "计算机基础", lessons: 32, minutes: 640 },
  { id: "c_07", title: "产品设计与原型", category: "设计", lessons: 16, minutes: 240 },
  { id: "c_08", title: "数据分析入门", category: "数据", lessons: 14, minutes: 260 },
];

const ZONES = [
  "Asia/Shanghai",
  "America/New_York",
  "Europe/London",
  "Asia/Tokyo",
  "America/Los_Angeles",
  "UTC",
];

async function main() {
  const pool = new Pool({ connectionString: url, application_name: "studyplan-seed" });
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("TRUNCATE study_checkins, study_plans, sessions, courses, users RESTART IDENTITY CASCADE");

    for (const co of COURSES) {
      await c.query(
        `INSERT INTO courses (id, title, category, lessons, minutes) VALUES ($1, $2, $3, $4, $5)`,
        [co.id, co.title, co.category, co.lessons, co.minutes],
      );
    }

    const users = [];
    for (let i = 1; i <= 40; i++) {
      const id = `u_${String(i).padStart(4, "0")}`;
      const name = `学员${String(i).padStart(2, "0")}`;
      const tz = ZONES[(i - 1) % ZONES.length];
      await c.query(`INSERT INTO users (id, name, email, timezone) VALUES ($1, $2, $3, $4)`, [
        id,
        name,
        `s${String(i).padStart(2, "0")}@study.example`,
        tz,
      ]);
      users.push({ id, tz });
    }

    // 3 个既有计划：u_0001（上海）/ u_0002（纽约）/ u_0004（东京），均从 2026-06-08 起。
    const plans = [
      { id: "pl_0001", user: "u_0001", daily: 30, days: 30 },
      { id: "pl_0002", user: "u_0002", daily: 45, days: 21 },
      { id: "pl_0003", user: "u_0004", daily: 20, days: 14 },
    ];
    for (const p of plans) {
      await c.query(
        `INSERT INTO study_plans (id, user_id, daily_minutes, plan_days, start_date, active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, true, $6, $6)`,
        [p.id, p.user, p.daily, p.days, dayStr(START_UTC), new Date(Date.UTC(2026, 5, 7, 16, 0, 0)).toISOString()],
      );
    }

    // 600 条打卡：三个计划各 200 天连续（2026-06-08 .. 2026-12-24），分钟数抖动但确定。
    let checkins = 0;
    const fpParts = [];
    for (let pi = 0; pi < plans.length; pi++) {
      const p = plans[pi];
      for (let i = 0; i < 200; i++) {
        const d = dayStr(START_UTC + i * DAY);
        const minutes = 20 + ((i * 7 + pi * 11 + Math.floor(rnd() * 5)) % 41);
        await c.query(
          `INSERT INTO study_checkins (user_id, plan_id, checkin_date, minutes, source)
           VALUES ($1, $2, $3, $4, 'normal')`,
          [p.user, p.id, d, minutes],
        );
        fpParts.push(`${p.user}:${d}:${minutes}`);
        checkins++;
      }
    }
    const endDay = dayStr(START_UTC + 199 * DAY);

    await c.query("COMMIT");

    const fingerprint = sha256(fpParts.join(";"));
    console.log(
      "seed ok: " +
        JSON.stringify({
          seed: SEED,
          courses: COURSES.length,
          users: users.length,
          plans: plans.length,
          checkins,
          first_day: dayStr(START_UTC),
          last_day: endDay,
          fingerprint_sha256: fingerprint,
        }),
    );
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error("seed failed:", e.message);
  process.exit(1);
});

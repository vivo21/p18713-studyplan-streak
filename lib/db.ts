import { Pool, type PoolClient } from "pg";

// 连接串可由 env 注入，判分与本机默认都指向 5433 上的合成库。
const connectionString =
  process.env.STUDYPLAN_DB_URL ?? "postgres://postgres:clawhunt123@127.0.0.1:5433/studyplan";

export const pool = new Pool({ connectionString, max: 12, application_name: "studyplan" });

/** 事务助手：计划创建/删除、打卡与宽限卡落库都走这里，回调抛错即回滚。 */
export async function withTransaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

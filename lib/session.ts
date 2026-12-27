import { cookies } from "next/headers";
import { pool } from "./db";

export const SESSION_COOKIE = "sp_session";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  timezone: string;
  role: string;
}

/** 从会话 cookie 解析当前学员；路由与页面共用同一读取口径。 */
export async function currentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const sid = jar.get(SESSION_COOKIE)?.value;
  if (!sid) return null;
  const r = await pool.query(
    `SELECT u.id, u.name, u.email, u.timezone, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1`,
    [sid],
  );
  return (r.rows[0] as SessionUser | undefined) ?? null;
}

import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { readJson, toResponse } from "@/lib/api";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

/** 演示登录：按学员 id 建立会话（无口令），内部系统靠上游 SSO 注入同一 cookie。 */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const userId = String(body.user_id ?? "");
    const u = await pool.query(`SELECT id, name, timezone FROM users WHERE id = $1`, [userId]);
    if (!u.rows[0]) return NextResponse.json({ error: "NOT_FOUND", message: "学员不存在" }, { status: 404 });
    const sid = `sess_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    await pool.query(`INSERT INTO sessions (id, user_id) VALUES ($1, $2)`, [sid, userId]);
    const res = NextResponse.json({ user: u.rows[0] });
    res.cookies.set(SESSION_COOKIE, sid, { httpOnly: true, sameSite: "lax", path: "/" });
    return res;
  } catch (e) {
    return toResponse(e);
  }
}

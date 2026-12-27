import { currentUser } from "@/lib/session";
import { fail, ok, readJson, toResponse } from "@/lib/api";
import { parse, timezoneSchema } from "@/lib/validation";
import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  try {
    const user = await currentUser();
    if (!user) return fail(401, "UNAUTHENTICATED", "请先登录");
    const body = parse(timezoneSchema, await readJson(req));
    // 基线：未校验 IANA 时区是否合法。
    await pool.query(`UPDATE users SET timezone = $1 WHERE id = $2`, [body.timezone, user.id]);
    return ok({ timezone: body.timezone });
  } catch (e) {
    return toResponse(e);
  }
}

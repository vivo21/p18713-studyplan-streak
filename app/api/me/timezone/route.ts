import { currentUser } from "@/lib/session";
import { fail, ok, readJson, toResponse } from "@/lib/api";
import { parse, timezoneSchema } from "@/lib/validation";
import { isValidTimezone } from "@/lib/time";
import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  try {
    const user = await currentUser();
    if (!user) return fail(401, "UNAUTHENTICATED", "请先登录");
    const body = parse(timezoneSchema, await readJson(req));
    if (!isValidTimezone(body.timezone)) {
      return fail(422, "VALIDATION", "timezone 必须是合法 IANA 时区名");
    }
    await pool.query(`UPDATE users SET timezone = $1 WHERE id = $2`, [body.timezone, user.id]);
    return ok({ timezone: body.timezone });
  } catch (e) {
    return toResponse(e);
  }
}

import { currentUser } from "@/lib/session";
import { fail, ok, readJson, toResponse } from "@/lib/api";
import { parse, checkinSchema } from "@/lib/validation";
import { parseAt } from "@/lib/time";
import { createCheckin, localDayOf } from "@/lib/study";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await currentUser();
    if (!user) return fail(401, "UNAUTHENTICATED", "请先登录");
    const body = parse(checkinSchema, await readJson(req));
    const at = parseAt(body.at);
    const today = await localDayOf(user.timezone, at);
    const r = await createCheckin(user, { minutes: body.minutes, makeup_for: body.makeup_for, today });
    return ok(r.body, r.status);
  } catch (e) {
    return toResponse(e);
  }
}

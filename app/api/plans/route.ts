import { currentUser } from "@/lib/session";
import { fail, ok, readJson, toResponse } from "@/lib/api";
import { parse, planCreateSchema } from "@/lib/validation";
import { parseAt } from "@/lib/time";
import { createPlan, localDayOf } from "@/lib/study";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await currentUser();
    if (!user) return fail(401, "UNAUTHENTICATED", "请先登录");
    const body = parse(planCreateSchema, await readJson(req));
    const at = parseAt(body.at);
    const plan = await createPlan(user, {
      daily_minutes: body.daily_minutes,
      plan_days: body.plan_days,
      start_date: await localDayOf(user.timezone, at),
    });
    return ok(plan, 201);
  } catch (e) {
    return toResponse(e);
  }
}

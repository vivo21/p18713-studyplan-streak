import { currentUser } from "@/lib/session";
import { fail, ok, readJson, toResponse } from "@/lib/api";
import { parse, planPatchSchema } from "@/lib/validation";
import { localDay, parseAt } from "@/lib/time";
import { deletePlan, updatePlan } from "@/lib/study";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser();
    if (!user) return fail(401, "UNAUTHENTICATED", "请先登录");
    const { id } = await ctx.params;
    const body = parse(planPatchSchema, await readJson(req));
    const at = parseAt(body.at);
    const today = localDay(user.timezone, at);
    const plan = await updatePlan(user, id, { active: body.active, daily_minutes: body.daily_minutes }, today);
    if (!plan) return fail(404, "NOT_FOUND", "计划不存在");
    return ok(plan);
  } catch (e) {
    return toResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await currentUser();
    if (!user) return fail(401, "UNAUTHENTICATED", "请先登录");
    const { id } = await ctx.params;
    const gone = await deletePlan(user, id);
    if (!gone) return fail(404, "NOT_FOUND", "计划不存在");
    return ok({ deleted: true });
  } catch (e) {
    return toResponse(e);
  }
}

import { currentUser } from "@/lib/session";
import { fail, ok, toResponse } from "@/lib/api";
import { parseAt } from "@/lib/time";
import { localDayOf, weeklyStats } from "@/lib/study";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await currentUser();
    if (!user) return fail(401, "UNAUTHENTICATED", "请先登录");
    const url = new URL(req.url);
    const at = parseAt(url.searchParams.get("at") ?? undefined);
    return ok(await weeklyStats(user, await localDayOf(user.timezone, at)));
  } catch (e) {
    return toResponse(e);
  }
}

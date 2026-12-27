import { currentUser } from "@/lib/session";
import { fail, ok, toResponse } from "@/lib/api";
import { parseAt, dayOf } from "@/lib/time";
import { planSnapshot } from "@/lib/study";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await currentUser();
    if (!user) return fail(401, "UNAUTHENTICATED", "请先登录");
    const url = new URL(req.url);
    const at = parseAt(url.searchParams.get("at") ?? undefined);
    const today = dayOf(at); // 基线按 UTC 切日
    return ok(await planSnapshot(user, today));
  } catch (e) {
    return toResponse(e);
  }
}

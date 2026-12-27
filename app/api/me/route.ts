import { currentUser } from "@/lib/session";
import { fail, ok, toResponse } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await currentUser();
    if (!user) return fail(401, "UNAUTHENTICATED", "请先登录");
    return ok({ user });
  } catch (e) {
    return toResponse(e);
  }
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { dayOf } from "@/lib/time";
import { planSnapshot } from "@/lib/study";
import { TodayTask } from "@/components/TodayTask";
import { CheckinForm } from "@/components/CheckinForm";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/")}`);

  const today = dayOf(new Date());
  const snap = await planSnapshot(user, today);
  const plan = snap.plan;
  const task = snap.today_task as { planned_minutes: number; minutes_checked: number } | null;

  return (
    <main>
      <h1>你好，{user.name}</h1>
      <p>
        <Link href="/courses">查看课程</Link>
      </p>
      {plan && task ? (
        <>
          <TodayTask
            today={snap.today}
            plannedMinutes={task.planned_minutes}
            doneMinutes={task.minutes_checked}
            streak={0}
            graceUsed={plan.grace_used}
          />
          <CheckinForm plannedMinutes={task.planned_minutes} initialDone={task.minutes_checked} />
        </>
      ) : (
        <p data-testid="no-plan">还没有生效中的学习计划</p>
      )}
      <p>累计打卡 {snap.total_checkins} 次</p>
    </main>
  );
}

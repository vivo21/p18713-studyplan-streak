// 今日任务展示（纯展示组件，无状态）。文案与 testid 是 TASK.md §3.7 的契约。
export interface TodayTaskProps {
  today: string;
  plannedMinutes: number;
  doneMinutes: number;
  streak: number;
  graceUsed: boolean;
}

export function TodayTask({ today, plannedMinutes, doneMinutes, streak, graceUsed }: TodayTaskProps) {
  return (
    <section data-testid="today-task">
      <div data-testid="today-date">{today}</div>
      <div data-testid="today-planned">今日目标 {plannedMinutes} 分钟</div>
      <div>
        今日已完成 <span data-testid="today-done">{doneMinutes}</span> 分钟
      </div>
      <div>
        连续打卡 <span data-testid="streak-count">{streak}</span> 天
      </div>
      {graceUsed ? <span data-testid="grace-badge">宽限卡已使用</span> : null}
    </section>
  );
}

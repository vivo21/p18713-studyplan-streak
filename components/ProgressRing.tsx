// 进度环：纯展示，进度百分比向下取整并封顶 100。
export interface ProgressRingProps {
  doneMinutes: number;
  plannedMinutes: number;
}

export function ProgressRing({ doneMinutes, plannedMinutes }: ProgressRingProps) {
  const percent =
    plannedMinutes > 0 ? Math.min(100, Math.floor((doneMinutes * 100) / plannedMinutes)) : 0;
  return (
    <div data-testid="progress-ring" data-done={doneMinutes} data-percent={percent}>
      已完成 {doneMinutes} / {plannedMinutes} 分钟
    </div>
  );
}

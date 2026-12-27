// 时间与自然日工具。基线版本统一按 UTC 切日：同一时刻全球学员看到同一个日期。
// 为什么这是缺陷：学员的「今日」应取各自时区的自然日（TASK §3.2）。
import { ApiError } from "./api";

/** 把时刻切成 YYYY-MM-DD。基线口径：UTC 日期。 */
export function dayOf(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/** 日期字符串加减天数（纯日历运算，不涉时区）。 */
export function addDays(day: string, delta: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) + delta * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** 解析接口的 at 参数（ISO 8601 时刻）；缺省为服务器当前时间，非法即 422。 */
export function parseAt(raw: unknown): Date {
  if (raw === undefined || raw === null || raw === "") return new Date();
  if (typeof raw !== "string") throw new ApiError(422, "VALIDATION", "at 必须是 ISO 8601 时间字符串");
  const t = Date.parse(raw);
  if (!Number.isFinite(t)) throw new ApiError(422, "VALIDATION", "at 必须是 ISO 8601 时间字符串");
  return new Date(t);
}

/** 某天所在周的周一（基线口径：UTC 日历）。 */
export function weekStartOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7; // 周一=0 .. 周日=6
  return addDays(day, -offset);
}

/** 从 start 起连续 7 天。 */
export function sevenDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

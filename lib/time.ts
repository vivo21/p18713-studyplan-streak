// 时间与自然日工具：所有「今日」都按学员所在时区的本地日历日计算（TASK §3.2）。
// 为什么用 Intl.DateTimeFormat：IANA 时区与夏令时规则由运行时 ICU 数据维护，
// 手写 UTC 偏移表会在 DST 切换日算错。
import { ApiError } from "./api";

/** 时刻 at 在时区 tz 的本地日期（YYYY-MM-DD）。tz 必须是合法 IANA 时区名。 */
export function localDay(tz: string, at: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

/** 校验 IANA 时区名；空串或未知区域返回 false。 */
export function isValidTimezone(tz: string): boolean {
  if (typeof tz !== "string" || tz.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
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

/** 某天所在周的周一（对本地日期字符串做纯日历计算）。 */
export function weekStartOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7; // 周一=0 .. 周日=6
  return addDays(day, -offset);
}

/** 从 start 起连续 7 天。 */
export function sevenDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

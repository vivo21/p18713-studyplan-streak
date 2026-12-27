// 时间工具（第二实现）：本地自然日交给 PostgreSQL 的 AT TIME ZONE 计算（见 lib/study.ts 的 localDayOf），
// 本文件只保留与数据库无关的日历运算。为什么换一条路径：让 ICU 时区库与 PostgreSQL 时区库
// 互为独立 oracle，两边算出的「今日」应逐日一致。
import { ApiError } from "./api";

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

import { z } from "zod";
import { ApiError } from "./api";

/** 输入校验集中在这一份：路由、判分与文档引用同一规则，避免三处漂移。 */
export const planCreateSchema = z.object({
  daily_minutes: z.number().int().min(10).max(300),
  plan_days: z.number().int().min(7).max(90),
  at: z.string().optional(),
});

export const planPatchSchema = z
  .object({
    active: z.boolean().optional(),
    daily_minutes: z.number().int().min(10).max(300).optional(),
    at: z.string().optional(),
  })
  .refine((v) => v.active !== undefined || v.daily_minutes !== undefined, "至少提供 active 或 daily_minutes");

export const checkinSchema = z.object({
  minutes: z.number().int().min(1).max(720),
  makeup_for: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "makeup_for 必须是 YYYY-MM-DD").optional(),
  at: z.string().optional(),
});

export const timezoneSchema = z.object({
  timezone: z.string().min(1),
});

export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new ApiError(
      422,
      "VALIDATION",
      r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    );
  }
  return r.data;
}

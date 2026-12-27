"use client";

// 打卡表单（客户端组件）：默认直接打 /api/checkins；判分可注入 checkin 以观察乐观更新与失败回滚。
// 基线缺陷：打卡成功后不刷新进度，也没有乐观更新与失败回滚。
import { useState } from "react";
import { ProgressRing } from "./ProgressRing";

export interface CheckinResult {
  ok: boolean;
}

export type CheckinFn = (minutes: number) => Promise<CheckinResult>;

export interface CheckinFormProps {
  plannedMinutes: number;
  initialDone: number;
  checkin?: CheckinFn;
}

async function defaultCheckin(minutes: number): Promise<CheckinResult> {
  const res = await fetch("/api/checkins", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ minutes }),
  });
  return { ok: res.ok };
}

export function CheckinForm({ plannedMinutes, initialDone, checkin }: CheckinFormProps) {
  const done = initialDone;
  const [error, setError] = useState(false);

  async function submit() {
    try {
      const res = await (checkin ?? defaultCheckin)(plannedMinutes);
      if (!res.ok) setError(true);
    } catch {
      setError(true);
    }
  }

  return (
    <form
      data-testid="checkin-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <ProgressRing doneMinutes={done} plannedMinutes={plannedMinutes} />
      <button data-testid="checkin-button" type="submit">
        完成今日打卡
      </button>
      {error ? <p data-testid="checkin-error">打卡失败，请重试</p> : null}
    </form>
  );
}

"use client";

// 打卡表单（客户端组件）：乐观更新——点击即按目标分钟数把进度置满，
// 请求失败则回滚到打卡前的进度并提示错误（TASK §3.7）。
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
  const [done, setDone] = useState(initialDone);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [ok, setOk] = useState(false);

  async function submit() {
    if (pending) return;
    const prev = done;
    setPending(true);
    setError(false);
    setOk(false);
    setDone(plannedMinutes); // 乐观：先按完成今日目标渲染
    try {
      const res = await (checkin ?? defaultCheckin)(plannedMinutes);
      if (!res.ok) {
        setDone(prev);
        setError(true);
      } else {
        setOk(true);
      }
    } catch {
      setDone(prev);
      setError(true);
    } finally {
      setPending(false);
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
      <button data-testid="checkin-button" type="submit" disabled={pending}>
        完成今日打卡
      </button>
      {ok ? <p data-testid="checkin-ok">打卡成功</p> : null}
      {error ? <p data-testid="checkin-error">打卡失败，请重试</p> : null}
    </form>
  );
}

// 组五：前端契约与登录态（5 例，jsdom）。
// u1–u4 直接按 TASK.md §3.7 的 props 渲染组件并断言 testid 与文案（文案就是规格）；
// u5 打真实 HTTP 验证登录态与页面跳转（不打桩），覆盖「已登录可进首页、未登录跳 /login?next=」。
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TodayTask } from "@/components/TodayTask";
import { CheckinForm } from "@/components/CheckinForm";
import { CourseList } from "@/components/CourseList";

const BASE = `http://127.0.0.1:${process.env.STUDYPLAN_PORT ?? 3160}`;

afterEach(() => {
  cleanup();
});

describe("前端契约", () => {
  it("u1 今日任务展示日期、目标、连续天数与宽限卡徽标", () => {
    const { rerender } = render(
      <TodayTask today="2026-12-28" plannedMinutes={30} doneMinutes={0} streak={5} graceUsed={true} />,
    );
    expect(screen.getByTestId("today-date").textContent).toBe("2026-12-28");
    expect(screen.getByTestId("today-planned").textContent).toBe("今日目标 30 分钟");
    expect(screen.getByTestId("streak-count").textContent).toBe("5");
    expect(screen.getByTestId("grace-badge").textContent).toBe("宽限卡已使用");

    rerender(<TodayTask today="2026-12-28" plannedMinutes={30} doneMinutes={0} streak={5} graceUsed={false} />);
    expect(screen.queryByTestId("grace-badge")).toBeNull();
  });

  it("u2 打卡成功后进度环更新为 100%", async () => {
    const checkin = vi.fn(async () => ({ ok: true }));
    render(<CheckinForm plannedMinutes={30} initialDone={0} checkin={checkin} />);
    expect(screen.getByTestId("progress-ring").getAttribute("data-percent")).toBe("0");

    fireEvent.click(screen.getByTestId("checkin-button"));
    await waitFor(() => {
      expect(screen.getByTestId("progress-ring").getAttribute("data-percent")).toBe("100");
    });
    expect(screen.getByTestId("progress-ring").textContent).toBe("已完成 30 / 30 分钟");
    expect(screen.getByTestId("progress-ring").getAttribute("data-done")).toBe("30");
    expect(screen.getByTestId("checkin-ok").textContent).toBe("打卡成功");
    expect(checkin).toHaveBeenCalledWith(30);
    expect(checkin).toHaveBeenCalledTimes(1);
  });

  it("u3 打卡乐观更新，失败后回滚并给出错误提示", async () => {
    let resolveFn: ((v: { ok: boolean }) => void) | null = null;
    const pending = new Promise<{ ok: boolean }>((resolve) => {
      resolveFn = resolve;
    });
    const checkin = vi.fn(() => pending);
    render(<CheckinForm plannedMinutes={30} initialDone={5} checkin={checkin} />);
    expect(screen.getByTestId("progress-ring").getAttribute("data-percent")).toBe("16");

    fireEvent.click(screen.getByTestId("checkin-button"));
    // 请求未决时先显示乐观结果（100%）
    expect(screen.getByTestId("progress-ring").getAttribute("data-percent")).toBe("100");

    await act(async () => {
      resolveFn!({ ok: false });
    });
    await waitFor(() => {
      expect(screen.getByTestId("checkin-error").textContent).toBe("打卡失败，请重试");
    });
    // 失败回滚到打卡前的进度
    expect(screen.getByTestId("progress-ring").getAttribute("data-percent")).toBe("16");
    expect(screen.getByTestId("progress-ring").textContent).toBe("已完成 5 / 30 分钟");
    expect(screen.queryByTestId("checkin-ok")).toBeNull();
  });

  it("u4 课程列表渲染全部门类与课时时长", () => {
    const courses = Array.from({ length: 8 }, (_, i) => ({
      id: `c_0${i + 1}`,
      title: `合成课程${i + 1}`,
      category: "前端",
      lessons: 10 + i,
      minutes: 100 + i * 10,
    }));
    render(<CourseList courses={courses} />);
    expect(screen.getByTestId("course-list")).toBeTruthy();
    expect(screen.getAllByTestId(/^course-c_0\d$/)).toHaveLength(8);
    expect(screen.getByTestId("course-c_01").textContent).toBe("合成课程1（前端）· 10 课时 · 100 分钟");
    expect(screen.getByTestId("course-c_08").textContent).toBe("合成课程8（前端）· 17 课时 · 170 分钟");
  });

  it("u5 登录态保留：已登录可进首页，未登录跳转 /login 并带 next", async () => {
    const login = await fetch(`${BASE}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json", connection: "close" },
      body: JSON.stringify({ user_id: "u_0001" }),
    });
    expect(login.status).toBe(200);
    const setCookie = login.headers.get("set-cookie") ?? "";
    const m = setCookie.match(/sp_session=[^;]+/);
    expect(m, `登录应下发 sp_session: ${setCookie}`).toBeTruthy();
    const cookie = m![0];

    // 未登录访问首页：重定向到 /login?next=/
    const anon = await fetch(`${BASE}/`, { redirect: "manual", headers: { connection: "close" } });
    expect(anon.status).toBe(307);
    const loc = anon.headers.get("location") ?? "";
    expect(loc).toContain("/login");
    expect(loc).toContain("next=");

    // 已登录：首页 200，显示学员名与今日任务
    const home = await fetch(`${BASE}/`, { headers: { cookie, connection: "close" } });
    expect(home.status).toBe(200);
    const html = await home.text();
    expect(html).toContain("学员01");
    expect(html).toContain("today-task");

    // 会话仍有效
    const me = await fetch(`${BASE}/api/me`, { headers: { cookie, connection: "close" } });
    expect(me.status).toBe(200);
    const meJson = (await me.json()) as { user: { id: string } };
    expect(meJson.user.id).toBe("u_0001");
  });
});

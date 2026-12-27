# trajectory —— 构建轨迹与踩坑实录（p18713 studyplan）

## 第 0 轮：定题与基线（初始 workspace）

- 选题沿用竞标承诺：学习站新增学习计划（时区今日、连续打卡与宽限卡、并发打卡幂等、乐观更新失败回滚）。
- 2026-12-28 凌晨搭建：Next.js 15.5.31 App Router + React 19.0.0 + TypeScript 5.7.2 + pg 8.13.1 +
  zod 3.24.1；`migrations/001_init.sql` 建 5 张表（users/courses/sessions/study_plans/study_checkins）；
  `scripts/seed.mjs`（SEED=20261224）生成 8 课程、40 学员（6 时区）、3 计划、600 打卡；
  `scripts/migrate.js` 按文件名序应用迁移。
- 基线故意保留旧版行为：`lib/time.ts` 的 `dayOf` 用 UTC 切日；`lib/study.ts` 的 `latestPlan` 不看 active、
  `streak` 未实现、打卡先无去重直接插入、`PATCH daily_minutes` 即时生效、`DELETE plan` 外键 CASCADE；
  组件 `CheckinForm` 打卡后不刷新进度、无乐观更新。
- 判分资产先写：`verifier/global-setup.mts`（重建库→migrate→seed→检查 .next→拉起 next start→等 /api/health）、
  `verifier/harness.ts`（HTTP 客户端 + pg 直连 + `freshUser/login/createPlan/checkin/resetDb`）、
  5 个测试文件 27 例。

## 第 1 轮：基线判分与问题

- 首次跑 seed 报 `SyntaxError: Unexpected reserved word`：`await` 写在 `plans.forEach` 的非 async 回调里。
  改成 `for` 循环后正常。
- 基线判分：`Tests 22 failed | 5 passed (27)`（绿：p1、a2、u1、u4、u5）。与投标预估差 1 例
  （投标时区组预估 5/6 红，实际 6/6 红，tz6 也红），如实写入 TASK §11 偏差 1。
- u5 初版断言 `html.toContain("你好，学员01")` 失败：Next SSR 在文本节点间插入 `<!-- -->`
  （`你好，<!-- -->学员01`），改为断言 `学员01` 与 `today-task`。

## 第 2 轮：参考解（solution-ref）

- 新增 `migrations/002_checkin_guard.sql`：唯一索引 `(user_id, checkin_date)`、计划外键改
  `ON DELETE SET NULL`、`study_plans.grace_date date`。
- `lib/time.ts` 加 `localDay`（`Intl.DateTimeFormat('en-CA', { timeZone })`）与 `isValidTimezone`；
  `lib/validation.ts` 收紧 plan_days 7..90、minutes 整数 1..720；`lib/study.ts` 重写为 active 计划查询、
  回溯算法 `computeStreak`、`ON CONFLICT DO NOTHING` 打卡、补卡分支与 `pending_*` 次日生效；
  `CheckinForm` 加乐观状态与回滚文案；路由改为透传 `localDay`。
- **踩坑（宽限卡重复消耗）**：第一版只落 `grace_used=true`，首次 `GET /api/me/plan` 重算 streak 时
  卡已标为已用、缺口不再被覆盖，`s4` 得到 `streak=1` 而非 4（`expected 1 to be 4`）。
  修复：把宽限覆盖的具体日期落到 `grace_date`（002 迁移加列），回溯时先认已记录宽限日，
  再判断是否触发新宽限卡，`grace_used` 与 `grace_date` 一并持久化；s4 随后通过。
- 参考解三轮全量判分：27/27（`evidence/raw/solution-ref_run1–3.log`）。

## 第 3 轮：第二正确实现（alt-ref）

- 从 main 另起分支，机制刻意不重叠：
  - D1 今日：`localDayOf` 走 SQL `(($1::timestamptz) AT TIME ZONE $2)::date::text`；
  - D2 streak：一条 `WITH RECURSIVE` CTE（锚日→逐日回溯，带已记录宽限日与新宽限卡两个分支），
    结果列 `(streak, covered)`，`covered` 非空则更新 `grace_used/grace_date`；
  - D3 打卡：`withTransaction` 内完成 active 计划读取、插入/冲突读取、`streakSql` 与宽限卡落库；
  - 时区校验改用 SQL `now() AT TIME ZONE $1` 捕获异常返回 422。
- 第一版一次通过 27/27（`alt-ref_run1–3` 三次一致）；与参考解对同一批时区断言结果一致，
  形成 ICU 与 PostgreSQL 两套时区库的交叉 oracle。

## 第 4 轮：规避分支与判分加严

- `evade-1`（UTC 今日）：红集 {tz1–tz6, a4}，三次一致。
- `evade-2`（先查后插）：**首次 2 路并发跑出 27/27 假绿**——两个请求在同一 Node 进程里被串行处理，
  第二个请求的 SELECT 看到了第一个已提交的行。用独立探针（3 轮各 2 路）复现出 500（撞唯一索引）。
  处理：把 `a3` 加严为 3 轮各 6 路并发（提交 `3b14c48`，main），六分支 rebase 到新 verifier 后重跑；
  evade-2 三次均恰红 {a3}。
- `evade-3`（总数冒充连续）：红集 {s3, s4, s5}，三次一致。
- 分支管理踩坑：早期在 `solution-ref`/`alt-ref` 间切换时有一次 `git checkout -b` 因分支已存在失败，
  重建了 `evade-1` 分支；各 evade 分支最终都从 `solution-ref` 派生（`git rebase solution-ref`），
  补丁按 `git diff main <branch>` 生成。

## 第 5 轮：端口与文档

- 竞标承诺启动端口 3160，初版 verifier 用了 8160 → 全量改成 3160（`2d3559a`），六分支 rebase 后
  重跑全部台账（`evidence/raw/*_run*.log`），结果与改端口前逐例一致。
- 文档：TASK.md、README.md、SOURCES.md、EVIDENCE.md、SELF-CHECK.md、trajectory.md、MANIFEST.sha256。
- 冻结策略：观测到基线与规避分支都有稳定红集、两解均稳定全绿后，保持 `solution/feature.patch`、
  `alt/feature.patch`、`evidence/evasion/evade-{1,2,3}.patch` 与分支一致；后续提交只增删文档与证据。

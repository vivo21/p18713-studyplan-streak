# studyplan —— 学习站学习计划与连续打卡（Next.js 全栈·功能开发题，p18713）

> 工单：B5 功能开发·Next.js 全栈·中等（平台代发题包，#09700）。中标价 $77.19（0.83×ref 9300，
> 竞标 bid 120762），escrow funded，交件死线 2026-12-30T01:08:49Z（hand_in_window 72h）。
> 本文件是题面与契约的唯一权威来源；实测台账见 EVIDENCE.md，构建过程见 trajectory.md。

## 1. 题目背景

`studyplan` 是一个轻量学习站。第 0 轮基线（main 分支）已经具备：

- 8 门合成课程（`courses` 表）；
- 40 名学员（`users` 表，覆盖 6 个 IANA 时区：Asia/Shanghai、America/New_York、Europe/London、
  Asia/Tokyo、America/Los_Angeles、UTC）；
- 3 个既有学习计划与 600 条打卡流水（`study_plans` / `study_checkins`，确定性 seed，SEED=20261224）；
- 演示登录（`POST /api/login` 下发 `sp_session` 会话 cookie）、课程列表页与一个「今日任务」首页。

基线版本把「今日」一律按服务器 UTC 日期切分，打卡不做幂等、连续天数恒为 0、改目标立即生效、
删计划会连带删除打卡——这些正是本题要补齐的功能与要守住的回归面。

## 2. 功能需求（题面主体）

在既有工程上完成「学习计划 + 打卡 + 连续天数」功能，且不得破坏第 0 轮已有行为（登录、课程列表、
计划创建、计划停用、计划删除）：

1. **时区今日**：学员设置每日目标分钟数与计划天数；首页与接口显示的「今日」必须按学员 `users.timezone`
   在给定时刻的本地日历日（YYYY-MM-DD）计算，而不是服务器 UTC 日期；
   同一 UTC 时刻，不同时区学员看到的今日可以不同。
2. **学习计划**：创建计划（目标 10–300 分钟整数、周期 7–90 天整数），每学员至多一个生效计划；
   计划开始日 = 创建时刻学员本地日期；停用后不再生成今日任务；改每日目标次日生效（当日仍按旧目标）；
   删除计划必须保留历史打卡记录。
3. **打卡与连续天数**：按学员本地日期打卡，分钟数 1–720 整数；同日重复打卡幂等
   （只落一条记录、不覆盖已有分钟数）；并发打卡不产生重复行；连续天数按 §3.4 回溯规则计算，
   含「宽限卡」：每计划一张、只生效一次，恰好覆盖一天的漏卡缺口且不生成打卡行；
   补卡（`makeup_for`）只累计打卡次数、不计入连续天数。
4. **周报**：按学员本地自然周（周一起始）聚合 7 天的打卡分钟数与打卡天数。
5. **前端**：首页展示今日任务（日期、今日目标、连续天数、宽限卡徽标），打卡表单乐观更新，
   失败回滚并提示错误；课程列表页保持可用。
6. **回归清单**：已有登录/会话、课程列表、计划创建、计划停用、计划删除行为保持（见 §7 的 p1/a2/u1/u4/u5）。

## 3. 必须遵守的契约

### 3.1 时间、自然日与 `at` 回放参数

- 所有日期均为 `YYYY-MM-DD`，是**学员时区的本地日历日**；
- 所有涉及时刻的接口接受可选 `at` 参数（GET 走查询串，POST/PATCH 走 JSON body）：
  ISO 8601 时刻字符串（如 `2026-12-27T16:30:00Z`）。缺省 = 服务器当前时间；非法值 → `422`；
- 「今日」= 时刻 `at` 在 `users.timezone` 的本地日期；判分固定 `at`，断言与墙钟无关；
- 周报的 `week_start`/`week_end` = 以学员本地「今日」所在周的周一/周日；
- 时区必须是合法 IANA 名（如 `Asia/Shanghai`、`America/New_York`）；非法或空串 → `422 VALIDATION`。

### 3.2 学习计划契约

- `POST /api/plans`，body `{ daily_minutes, plan_days, at? }`：
  - `daily_minutes` 整数 10..300；`plan_days` 整数 7..90；越界/非整数/字符串 → `422 VALIDATION`；
  - `start_date` = `at` 时刻学员本地日期；
  - 若学员已有 `active=true` 计划 → `409 CONFLICT`；
  - 成功 `201`，返回 `{ id, user_id, daily_minutes, daily_minutes_today, plan_days, start_date, active, grace_used, pending_minutes, pending_effective_date }`。
- `PATCH /api/plans/{id}`，body `{ active?, daily_minutes?, at? }`（至少一项）：
  - `active:false` → 停用；此后 `GET /api/me/plan` 的 `plan` 与 `today_task` 均为 `null`；
  - `daily_minutes` → 写入 `pending_minutes`，`pending_effective_date` = 学员本地「今日」+1 天；
    生效前 `today_task.planned_minutes` 与 `plan.daily_minutes_today` 仍为旧值，到期后为新值；
  - 不存在或不属于当前学员 → `404 NOT_FOUND`。
- `DELETE /api/plans/{id}` → `200 { deleted: true }`；删除计划行，`study_checkins.plan_id` 置 `NULL`，
  打卡记录一条不删；不存在/不属于当前学员 → `404`。
- 计划开始日（`start_date`）晚于学员本地「今日」时不生成 `today_task`（`today_task = null`）。

### 3.3 打卡契约

- `POST /api/checkins`，body `{ minutes, makeup_for?, at? }`：
  - `minutes` 整数 1..720；非整数、越界、字符串 → `422 VALIDATION`；
  - 正常打卡：`checkin_date` = 学员本地「今日」；
  - **幂等**：同一学员同一日期只允许一条记录（库内唯一约束 `(user_id, checkin_date)` 兜底）。
    首次插入返回 `201 { id, checkin_date, minutes, streak, created: true }`；
    重复打卡返回 `200 { id, checkin_date, minutes, streak, created: false }`，其中 `minutes` 为**已有记录的值**
    （不覆盖），`streak` 为当前连续天数；
  - **并发**：同一天 N 路并发只允许落一条记录，结果状态码只能是 `201`（恰一个）与 `200`（其余），
    不得出现 `5xx` 或多行；
  - **补卡**：`makeup_for` 为学员本地日期字符串，必须在 `[今日−7, 今日−1]` 区间内
    （今天、未来、超过 7 天前 → `422 VALIDATION`）；该日期已有任何打卡记录 → `409 CONFLICT`；
    成功返回 `201 { id, checkin_date: makeup_for, minutes, source: "makeup", streak, created: true }`；
    补卡行 `source='makeup'`，不计入连续天数与周报，只计入 `total_checkins`。

### 3.4 连续天数（streak）与宽限卡

判分期望值由以下规则手工推出，实现必须逐条一致：

- 正常打卡日集合 `S` = 该学员 `source='normal'` 且 `checkin_date <= 今日` 的日期；
- 锚日：若「今日」∈ S 则锚日为今日，否则锚日为今日−1；锚日不在 S → `streak = 0`；
- 从锚日逐日向前回溯：
  1. 该日 ∈ S → `streak + 1`，继续前一日；
  2. 该日 = 已记录的宽限日（`study_plans.grace_date`）→ `streak + 1`，继续前一日；
  3. 该日是缺口，且：该计划宽限卡未用（`grace_used = false`）且 `grace_date IS NULL`，
     **且该缺口的前一日 ∈ S**（即只允许恰好一天的缺口）→ 消耗宽限卡：`grace_used = true`、
     `grace_date = 缺口日`，`streak + 1`，继续前一日；
  4. 否则停止回溯；
- 宽限卡绑定当前 `active` 计划（每计划一张）；计划停用或删除后不再有可用宽限卡（已记录的 `grace_date` 仍按规则 2 计入）；
- 宽限日**不生成**打卡行，`total_checkins` 不增加；`total_checkins` = 该学员全部打卡行数（含补卡）；
- 补卡行不在 S 内，对 streak 无影响；
- 锚日不存在（今日与昨日都无正常打卡）时 `streak = 0`。

### 3.5 周报契约

`GET /api/stats/weekly?at=` → `200`：

```
{ week_start, week_end, timezone,
  total_minutes, checkin_days,
  days: [{ date, minutes, checked_in } × 7] }
```

- 7 天按日期升序，`week_start` 为该学员本地「今日」所在周的周一；
- 只统计 `source='normal'` 的打卡；无记录的天 `minutes=0, checked_in=false`；
- `checkin_days` = `checked_in=true` 的天数；`total_minutes` = 7 天分钟之和。

### 3.6 HTTP 响应字段（判分直接读这些字段）

- 错误统一 `{ error, message }`：
  - 未登录 → `401 { error: "UNAUTHENTICATED" }`；
  - 校验失败 → `422 { error: "VALIDATION" }`；
  - 资源不存在 → `404 { error: "NOT_FOUND" }`；
  - 冲突 → `409 { error: "CONFLICT" }`。
- `GET /api/me` → `200 { user: { id, name, email, timezone, role } }`；未登录 `401`；
- `POST /api/login` body `{ user_id }` → `200 { user: { id, name, timezone } }` + `Set-Cookie: sp_session=...`；未知学员 `404`；
- `POST /api/logout` → `200 { ok: true }` 并清 cookie；
- `PUT /api/me/timezone` body `{ timezone }` → `200 { timezone }`；非法时区 `422 VALIDATION`；立即影响后续「今日」计算；
- `GET /api/me/plan?at=` → `200`：

```
{ today,                      // 学员本地今日 YYYY-MM-DD
  plan: { id, user_id, daily_minutes, daily_minutes_today, plan_days, start_date,
          active, grace_used, pending_minutes, pending_effective_date } | null,
  today_task: { date, planned_minutes, done, minutes_checked } | null,
  streak,                     // 顶层数字（判分直接断言）
  total_checkins }
```

  - `plan` 只返回当前 `active=true` 的计划；无 active 计划 → `plan = null` 且 `today_task = null`；
  - `today_task.planned_minutes` 为今日生效目标（读取时 `pending_effective_date <= today` 则取 `pending_minutes`）；
  - `today_task.done` = 今日是否有正常打卡；`today_task.minutes_checked` = 今日正常打卡分钟之和（无则 0）；
  - `GET /api/me/plan` 触发的宽限卡使用须落库（`grace_used`/`grace_date`），重复读取结果稳定。
- 基线接口形状不变：`GET /api/me`、`POST /api/login`、`POST /api/logout`、`GET /api/health`。

### 3.7 数据形态（判分直接查库：表名、列名与取值口径都是契约）

基线表（`migrations/001_init.sql`，既有列名不得改）：

- `users(id text PK, name, email UNIQUE, timezone, role CHECK IN ('student','teacher'), created_at)`
- `courses(id text PK, title, category, lessons, minutes)`
- `sessions(id text PK, user_id → users, created_at)`
- `study_plans(id text PK, user_id → users, daily_minutes, plan_days, start_date date, active boolean DEFAULT true,
  grace_used boolean DEFAULT false, pending_minutes integer NULL, pending_effective_date date NULL, created_at, updated_at)`
- `study_checkins(id bigint IDENTITY PK, user_id → users, plan_id → study_plans, checkin_date date, minutes integer,
  source CHECK IN ('normal','makeup'), created_at)`

参考解新增 `migrations/002_checkin_guard.sql`（第二实现与三个规避分支共用同一份）：

- `UNIQUE (user_id, checkin_date)`（唯一索引，并发幂等的地基）；
- `study_checkins.plan_id` 外键改为 `ON DELETE SET NULL`（删计划保留打卡）；
- `study_plans.grace_date date NULL`（宽限卡覆盖的具体日期，保证 streak 重复计算结果稳定）。

判分直查的断言：`study_checkins` 行数/`minutes`/`source`/`plan_id`、`study_plans.grace_used`、
计划 `active` 与 `pending_*`、用户 `timezone`。

### 3.8 前端契约（jsdom 判分，组件按下列 props 直接渲染；`data-testid` 与文案逐字断言）

四个组件均为 `components/` 下具名导出，判分按以下签名直接 `render`：

- `TodayTask({ today, plannedMinutes, doneMinutes, streak, graceUsed })`：
  - `data-testid="today-task"`；`today-date` 文本为 `today`；`today-planned` 文本「今日目标 {plannedMinutes} 分钟」；
  - `streak-count` 文本为纯数字 `streak`；`grace-badge` 仅在 `graceUsed === true` 时渲染，文本「宽限卡已使用」，
    否则不渲染（`queryByTestId("grace-badge")` 为 `null`）；
- `ProgressRing({ doneMinutes, plannedMinutes })`：
  - `data-testid="progress-ring"`，`data-done={doneMinutes}`，
    `data-percent` = `Math.min(100, Math.floor(doneMinutes * 100 / plannedMinutes))`（`plannedMinutes<=0` 取 0），
    文本「已完成 {doneMinutes} / {plannedMinutes} 分钟」；
- `CheckinForm({ plannedMinutes, initialDone, checkin? })`：
  - `checkin?: (minutes: number) => Promise<{ ok: boolean }>`，缺省实现 `POST /api/checkins` body `{ minutes }`；
  - `data-testid="checkin-form"`、`checkin-button`（type=submit，文案「完成今日打卡」）；
  - 点击提交：**乐观**立即把进度置为完成 `plannedMinutes`（`ProgressRing` 渲染 `done=plannedMinutes`），
    调用 `checkin(plannedMinutes)`；
    - 成功（`ok: true`）→ 保持完成进度，渲染 `data-testid="checkin-ok"` 文本「打卡成功」；
    - 失败（`ok: false` 或抛错）→ 回滚到 `initialDone`，渲染 `data-testid="checkin-error"` 文本「打卡失败，请重试」，
      且不渲染 `checkin-ok`；
- `CourseList({ courses })`：`courses = [{ id, title, category, lessons, minutes }]`；
  - `data-testid="course-list"`，每门 `<li data-testid="course-{id}">` 文本
    「{title}（{category}）· {lessons} 课时 · {minutes} 分钟」。

页面行为：`/` 未登录 → 重定向到 `/login?next=%2F`；已登录 200 且 HTML 含学员姓名与 `today-task`；
`/courses` 渲染课程列表；`/login` 渲染登录表单（演示登录）。

## 4. 环境、端口与操作系统说明

- Node v22.23.4；Next.js 15.5.31（App Router）；React 19.0.0；TypeScript 5.7.2（strict）；
  pg 8.13.1；zod 3.24.1；vitest 2.1.8；jsdom 25.0.1；@testing-library/react 16.1.0；
- PostgreSQL 17.6 @ 127.0.0.1:5433（postgres / clawhunt123），库名 `studyplan`；
- 判分与默认启动端口 **3160**（global-setup 开局断言空闲并重建库/迁移/灌数/拉起服务）；
- Windows / Linux 均可：`verifier/run.sh` 为 bash 入口；判分前确保 3160 空闲。

## 5. 判分口径

- **双通道**：HTTP 契约（状态码/响应字段/错误码/文案）+ 库内形态断言（行数/`source`/`plan_id`/`grace_used`/`pending_*`）；
- 期望值一律由 TASK §3 契约与 harness 的纯日历工具（±天数）手工推出，**不由实现反推**；
- 时间全部用固定 `at` 回放，断言与判分墙钟无关；
- 判分前置 `global-setup` 每次 `DROP DATABASE studyplan WITH (FORCE)` 重建 → `migrate` → `seed` → 检查 `.next/BUILD_ID`
  → 拉起 `next start -p 3160` → 等 `/api/health`；任何前置失败直接终止并打印可操作错误；
- 每个测试文件 `beforeAll(resetDb())` 重灌 seed 回到初态；判分夹具 HTTP 客户端逐请求 `Connection: close`
  （避免 Next keep-alive 半关闭连接在空闲后发 POST 偶发 `ECONNRESET` 假红）。

## 6. 启动与判分步骤

```bash
# 前置：PostgreSQL 17 在 127.0.0.1:5433（postgres/clawhunt123）；端口 3160 空闲
bash verifier/run.sh
# = npm ci → NEXT_TELEMETRY_DISABLED=1 npm run build
#   → global-setup（DROP/CREATE studyplan → migrate → seed → next start 3160 → 等 /api/health）
#   → npx vitest run --config vitest.config.ts（27 例）
```

手动分步：`node scripts/migrate.js && node scripts/seed.mjs && npm run build && npm start -- -p 3160`，
服务就绪后 `npx vitest run --config vitest.config.ts`。改码后必须手动重新 build
（global-setup 只检查 `.next/BUILD_ID`，不重建）。

## 7. verifier 27 例（五组）

**时区与自然日 tz1–tz6**（`01-timezone.test.ts`）

1. tz1 UTC+8 今日边界：23:30 属当日、00:30 属次日
2. tz2 同一时刻 UTC-5 学员仍为前一日
3. tz3 计划开始日按用户时区当天计算
4. tz4 周一归属按用户时区：同一时刻一个已是新周、一个仍是旧周
5. tz5 跨日 00:00 打卡归属按用户本地日期
6. tz6 周报按本地自然日聚合：周日与周一的打卡分属两周

**打卡与连续天数 s1–s7**（`02-streak.test.ts`）

7. s1 首次打卡连续天数为 1
8. s2 连续两天打卡连续天数为 2
9. s3 漏卡两天后重新打卡，连续天数归 1（缺口多于一天不触发宽限卡）
10. s4 宽限卡只生效一次：恰好漏一天延续连续天数且不落打卡行，再次漏卡断签
11. s5 补卡不计入连续天数，只累计打卡次数（含补卡区间与范围校验）
12. s6 同日重复打卡幂等：只落一条、不覆盖分钟数、连续天数不叠加
13. s7 打卡分钟数须为 1 到 720 的整数

**学习计划 p1–p5**（`03-plans.test.ts`）

14. p1 每日目标分钟数须为 10 到 300 的整数
15. p2 计划天数须为 7 到 90 的整数
16. p3 停用计划后不再生成今日任务
17. p4 改每日目标次日生效，当日仍按旧目标
18. p5 删除计划保留打卡记录

**接口契约与并发 a1–a4**（`04-api.test.ts`）

19. a1 `/api/me/plan` 返回结构含 `today`、`streak` 与 `today_task`
20. a2 未登录访问受保护接口返回 401 JSON
21. a3 同一天并发多次打卡（3 轮 × 6 路）只落一条记录、连续天数只加 1
22. a4 非法时区返回 422，合法时区立即生效

**前端契约与登录态 u1–u5**（`05-ui.test.tsx`）

23. u1 今日任务展示日期、目标、连续天数与宽限卡徽标
24. u2 打卡成功后进度环更新为 100%
25. u3 打卡乐观更新，失败后回滚并给出错误提示
26. u4 课程列表渲染全部门类与课时时长
27. u5 登录态保留：已登录可进首页，未登录跳转 `/login` 并带 `next`

## 8. 分支与台账（完整实测见 EVIDENCE.md）

六分支冻结头（此后打包文档与 MANIFEST 的提交只动共享文档，代码与判分资产零变化；各分支最终头以 `git log` 为准）：

| 分支 | 冻结头 | 台账 | 红/绿集 |
|---|---|---|---|
| main（基线） | 2d3559a | main_run1 | 22 红 / 5 绿，绿恰 p1、a2、u1、u4、u5 |
| solution-ref（参考解） | 39951d7 | solution-ref_run1–3 | 27/27（三次） |
| alt-ref（第二正确实现） | 5096416 | alt-ref_run1–3 | 27/27（三次） |
| evade-1（UTC 当今日） | 950e105 | evade-1_run1–3 | 7 红 {tz1–tz6, a4} |
| evade-2（先查后插） | 5485c7f | evade-2_run1–3 | 1 红 {a3} |
| evade-3（总数冒充连续） | 94d0fdb | evade-3_run1–3 | 3 红 {s3, s4, s5} |

判分资产（`verifier/` + `scripts/`）六分支逐字节一致。补丁：`solution/feature.patch`（main→solution-ref）、
`alt/feature.patch`（main→alt-ref）、`evidence/evasion/evade-{1,2,3}.patch`（main→各规避分支），
均可在 main 上 `git apply --check`。

## 9. 验收标准映射（工单五条）

- **AC1 题包齐全**：本文件（任务说明）+ main 分支（初始 workspace：8 课程/40 学员/3 计划/600 打卡、
  演示登录、课程页、旧版接口）+ solution-ref（参考解）+ `verifier/` 27 例；构建过程见 `trajectory.md`。
- **AC2 独立启动与稳定复现**：`bash verifier/run.sh` 一键；seed 指纹
  `4f291054cefda6c66db1708c2d8b598f2aaed33a68df22a2d36ea8ad9560e2a4` 两次装载逐字节一致（EVIDENCE §6）；
  判分每次 `DROP DATABASE` 重建，无残留状态；端口在 global-setup 开局断言空闲。
- **AC3 verifier 独立设计复核**：五组覆盖功能（tz/s/p 18 例）+ 并发与契约（a 4 例）+ 回归与前端交互（u 5 例）+
  回归锚点 p1/a2/u1/u4/u5；期望值由 TASK 契约手工推出；正确性检查含并发（a3 三轮 6 路）、幂等（s6/a3）、
  越界（s7/p1/p2/a4 422）、删除保留（p5）；三个规避分支与一次基线全量台账证明每条约束都有靶（EVIDENCE §3/§5）。
- **AC4 区分度**：三个规避分支恰红点名（不完整实现不通过：混淆时区 7 红、漏唯一约束并发 1 红、假连续 3 红）；
  alt-ref 与参考解机制不重叠（SQL `AT TIME ZONE` 对 ICU、递归 CTE 对 JS 回溯、事务内打卡对分步语句），
  同跑 27/27。
- **AC5 来源与授权**：SOURCES.md —— 依赖许可证台账（MIT / Apache-2.0）、数据全合成（SEED=20261224）、
  授权覆盖 AI 训练与改写加工。

## 10. 边界与修订边界

- 不含真实课程内容、支付、消息推送、CDN 与域名证书；
- 含 2 轮修订（投标 scope 承诺）；
- 判分不断言 UI 布局与样式，只断言 §3.8 的 testid 与文案契约；
- 判分的前端组 u1–u4 直接渲染组件（不打真实 HTTP），u5 打真实 HTTP 验证会话与页面跳转；
- 时间回放 `at` 参数是判分接缝，生产缺省用服务器当前时间。

## 11. 与竞标承诺的偏差（如实声明）

1. **基线红绿分布**：投标【五.1】预估「时区 6 例中 5 失败、打卡与连续 7 全失败、计划 5 中 4 失败、
   接口与并发 4 中 3 失败、页面与回归 5 中 2 失败」（21 红 / 6 绿）；实测 **22 红 / 5 绿**——
   时区组 6/6 红（多红一例 tz6），其余四组与预估一致（打卡 7/7、计划 4/5、接口 3/4、页面 2/5）。
2. **源文件数**：投标写「初始 17 源文件与参考解 22 源文件」，实测口径（app+components+lib+migrations+scripts，
   不含 verifier 与文档）main **28** / solution-ref **29**（参考解新增 `migrations/002_checkin_guard.sql`）；
   多出的文件是把路由/组件/校验拆分得更细，契约与用例数不变。
3. **迁移文件名**：投标写 `migrations/001_studyplan.sql`，实际基线为 `migrations/001_init.sql`，
   参考解新增 `migrations/002_checkin_guard.sql`（唯一索引 + 外键 `SET NULL` + `grace_date` 列）。
4. **宽限卡落点列 `grace_date`**：投标未提该列；为避免重复读取时把同一张宽限卡重复消耗（或已用后丢失覆盖日），
   契约要求记录宽限覆盖的具体日期。属实现细节补充，列名已写入 §3.7。
5. **第二实现的差异点**：投标写「今日用 SQL AT TIME ZONE 计算，对照应用层 Intl.DateTimeFormat；
   打卡用事务内重算 streak，对照增量更新」。实际：alt-ref 为 D1 今日用 SQL `AT TIME ZONE`、
   D2 streak 用库内递归 CTE 重算、D3 打卡（插入/冲突读取/streak/宽限日落库）包在单事务；
   参考解为应用层 JS 逐日回溯 + 懒物化（**不是**持久化增量字段）。「不同正确实现均通过」由 alt-ref 27/27 承担。
6. **判分端口**：按投标承诺用 3160；`scripts/seed.mjs` 数据口径（8 课程、40 学员、6 时区、3 计划、600 打卡）
   与投标一致；另新增 8 个测试用输入（周报、补卡、宽限卡二次触发）在 §7 已列明。
7. **前端测试依赖**：按投标使用 React 19，判分用 @testing-library/react 16.1.0 + jsdom 25.0.1；
   组件 props 与 testid 契约写在 §3.8。

# EVIDENCE —— 实测台账与证据（p18713 studyplan）

所有数字均来自本仓库 `evidence/raw/` 的原始日志（命令、输出全文），不转述、不预填。

## 1. 环境与版本

| 项 | 实测值 | 来源 |
|---|---|---|
| 操作系统 | Windows（Git Bash） | 本机 |
| Node | v22.23.4 | `node -v` |
| npm | 10.9.9 | `npm -v` |
| PostgreSQL | PostgreSQL 17.6 on x86_64-windows (msvc-19.44) @ 127.0.0.1:5433 | `select version()` |
| Next.js / React | 15.5.31 / 19.0.0 | package.json + package-lock.json |
| TypeScript / zod / pg | 5.7.2 / 3.24.1 / 8.13.1 | package.json |
| vitest / jsdom / @testing-library/react | 2.1.8 / 25.0.1 / 16.1.0 | package.json |
| 判分端口 / 数据库 | 3160 / `studyplan` | `verifier/global-setup.mts` |

## 2. 六分支与冻结头

代码冻结提交（此后文档与 MANIFEST 的提交只动共享文档；各分支最终头以 `git log` 为准）：

| 分支 | 冻结头 | 说明 |
|---|---|---|
| main | 2d3559a | 第 0 轮基线 + verifier（27 例） |
| solution-ref | 39951d7 | 参考解 |
| alt-ref | 5096416 | 第二正确实现（SQL AT TIME ZONE / 递归 CTE / 事务内打卡） |
| evade-1 | 950e105 | UTC 日期当「今日」 |
| evade-2 | 5485c7f | 打卡先查后插、无 ON CONFLICT |
| evade-3 | 94d0fdb | 累计打卡次数冒充连续天数 |

差异范围（`git diff --stat`）：

- `main → solution-ref`：12 文件（`migrations/002_checkin_guard.sql` 新增；`lib/time.ts`、`lib/validation.ts`、
  `lib/study.ts`、6 个 API 路由、`components/CheckinForm.tsx`、`app/page.tsx` 修改），+263 / −60 行。
- `main → alt-ref`：另 12 文件（与参考解同范围，但 `lib/study.ts`/`lib/time.ts`/路由实现路径不同），+246 / −74 行。
- `solution-ref → alt-ref`：7 文件（`lib/study.ts`、`lib/time.ts`、5 个路由），+153 / −184 行。
- `solution-ref → evade-1/2/3`：各 1 文件（`lib/time.ts` 3+/7−、`lib/study.ts` 16+/18−、`lib/study.ts` 3+/25−）。
- 判分资产（`verifier/`、`scripts/`、`migrations/001_init.sql`、`package.json` 等）六分支逐字节一致。

补丁（`git apply --check` 在 main 上全部通过，见 §8）：

| 补丁 | 行数 | 用途 |
|---|---:|---|
| `solution/feature.patch` | 599 | main → solution-ref |
| `alt/feature.patch` | 593 | main → alt-ref |
| `evidence/evasion/evade-1.patch` | 596 | main → evade-1 |
| `evidence/evasion/evade-2.patch` | 598 | main → evade-2 |
| `evidence/evasion/evade-3.patch` | 577 | main → evade-3 |

## 3. 台账（最终端口 3160，`npx vitest run --config vitest.config.ts`）

| 分支（头） | 轮次日志 | 结果 | 红集 |
|---|---|---|---|
| main（2d3559a） | `evidence/raw/main_run1.log` | 22 failed / 5 passed | tz1–tz6, s1–s7, p2–p5, a1, a3, a4, u2, u3 |
| solution-ref（39951d7） | `evidence/raw/solution-ref_run1–3.log` | 27 passed ×3 | — |
| alt-ref（5096416） | `evidence/raw/alt-ref_run1–3.log` | 27 passed ×3 | — |
| evade-1（950e105） | `evidence/raw/evade-1_run1–3.log` | 7 failed / 20 passed ×3 | tz1–tz6, a4 |
| evade-2（5485c7f） | `evidence/raw/evade-2_run1–3.log` | 1 failed / 26 passed ×3 | a3 |
| evade-3（94d0fdb） | `evidence/raw/evade-3_run1–3.log` | 3 failed / 24 passed ×3 | s3, s4, s5 |

注：台账在表头括号内的代码冻结头运行；其后仓库追加的仅是打包材料与审核文档提交
（verifier 与工程源码零改动），在当前 HEAD 复跑结论不变。

基线绿例（5）：p1、a2、u1、u4、u5。基线红例（22）按组：
tz 6/6（`localDay` 走 UTC，全部跨日断言失败）；
s 7/7（`streak` 字段缺失、重复打卡插两行、分钟数无上下界）；
p 4/5（p1 目标范围校验基线已有 → 绿；p2 天数范围缺失、p3 基线不按 active 过滤、p4 改目标即时生效、
p5 外键 CASCADE 删打卡）；
a 3/4（a2 未登录 401 基线已有 → 绿；a1 缺顶层 streak、a3 无唯一约束、a4 时区未校验）；
u 2/5（u1/u4/u5 展示组件、课程列表、登录态基线已有 → 绿；u2 打卡后不刷新进度、u3 无乐观与回滚）。

## 4. 逐例判分依据（期望值由 TASK §3 手工推出，不由实现反推）

| 例 | 判分依据（契约条款） | 关键断言 |
|---|---|---|
| tz1 | §3.1 玩家本地日期；上海 +8：15:30Z=23:30 当日，16:30Z=00:30 次日 | `today` 12-27 / 12-28 |
| tz2 | §3.1；04:30Z 上海 12-28 12:30、纽约（EST −5）12-27 23:30 | 两用户 `today` 不同 |
| tz3 | §3.2 开始日 = `at` 学员本地日期；16:30Z 上海次日、03:00Z 洛杉矶（PST −8）前一日 | `start_date` |
| tz4 | §3.2 周一起始；2026-12-28 是周一、12-27 是周日 | `week_start/week_end` |
| tz5 | §3.1/§3.3 打卡日期按本地日；15:59:59Z 与 16:00:00Z 分属两日 | `checkin_date` |
| tz6 | §3.5 周报按本地自然日聚合；周日 45 分钟不计入周一那周 | `days[0]`、合计 60 |
| s1 | §3.4 锚日=今日；首次打卡 S={D1} | `streak=1`、`done=true` |
| s2 | §3.4 连续两日 S={D1,D2} | `streak=2` |
| s3 | §3.4 缺 2 天不满足「恰缺一日」→ 不触发宽限卡 | `streak=1`、`grace_used=false` |
| s4 | §3.4 缺 D3 恰一日且 D2∈S → 宽限卡覆盖 D3（计入 streak、不落行），再缺 D5 时卡已用 | `streak=4`→`1`、`grace_used=true`、行数 3 |
| s5 | §3.3/§3.4 补卡 `[今日−7, 今日−1]`、`source=makeup`、不进 S；越界 422 | `streak` 不变、`total_checkins` 5、422 |
| s6 | §3.3 同日幂等：第二次 200/`created:false`/原分钟数 | 行数 1、`minutes=40` |
| s7 | §3.3 分钟整数 1..720 | 0/721/1.5/"30"→422；1/720→201 |
| p1 | §3.2 `daily_minutes` 10..300 整数 | 9/301/20.5→422；10/300→201 |
| p2 | §3.2 `plan_days` 7..90 整数 | 6/91/7.5→422；7/90→201 |
| p3 | §3.2 停用后 `plan=null, today_task=null` | 停用前后对比 |
| p4 | §3.2 改目标次日生效 | 当日 30、次日 45 |
| p5 | §3.2 删除保留打卡、`plan_id=NULL` | 行数 2、`plan=null`、`total_checkins=2` |
| a1 | §3.6 顶层 `today`/`streak`/`today_task` 字段 | 类型与取值 |
| a2 | §3.6 未登录 401 `UNAUTHENTICATED` | 4 个接口逐一 |
| a3 | §3.3 并发幂等：3 轮 × 6 路同日并发 | 每轮恰 1 个 201、无 5xx、行数 1、streak 轮次递增 |
| a4 | §3.1/§3.6 时区校验与生效 | 3 个非法 422；Tokyo 后 15:30Z 的 today=12-28 |
| u1 | §3.8 TodayTask testid/文案 | 含/不含 `grace-badge` 两态 |
| u2 | §3.8 CheckinForm 成功态 | `data-percent=100`、文案、`checkin(30)` 一次 |
| u3 | §3.8 CheckinForm 乐观与回滚 | 未决时 100 → 失败回 16、`checkin-error` 文案 |
| u4 | §3.8 CourseList | 8 个 `course-c_0x`、首尾文案 |
| u5 | §3.8 会话 | 未登录 307 → `/login?next=`；带 cookie 200 含学员名与 `today-task`；`/api/me` 200 |

## 5. 规避分支红集（区分度证据）

| 规避 | 改动 | 红集（三次一致） | 为什么能被拦住 |
|---|---|---|---|
| evade-1 | `lib/time.ts`：`localDay` 返回 `at.toISOString().slice(0,10)` | tz1–tz6, a4 | 全部跨日/跨周/跨时区断言与东京切换断言同时红 |
| evade-2 | `lib/study.ts`：打卡先 `SELECT` 再 `INSERT`（无 `ON CONFLICT`） | a3 | 三轮 6 路并发中至少一路撞唯一索引返回 500（单线程 s6 仍绿） |
| evade-3 | `lib/study.ts`：`streak` 改为正常打卡总次数 | s3, s4, s5 | 断签后应为 1 却得累计数；宽限卡永不落库；补卡后仍为累计数 |

第一次写 evade-2 时 a3 仅 2 路并发出现过一次偶然串行（两请求一前一后完成，规避实现假绿），
因此把 a3 加严为 3 轮 × 6 路并发（`verifier/04-api.test.ts`，main 提交 `3b14c48`），之后 evade-2 三次均稳定红 {a3}。

## 6. seed 确定性与数据口径

命令：`node scripts/seed.mjs`（两次），原始输出存 `evidence/raw/seed-run1.txt` / `seed-run2.txt`，`diff` 无差异：

```
seed ok: {"seed":20261224,"courses":8,"users":40,"plans":3,"checkins":600,
"first_day":"2026-06-08","last_day":"2026-12-24",
"fingerprint_sha256":"4f291054cefda6c66db1708c2d8b598f2aaed33a68df22a2d36ea8ad9560e2a4"}
```

- 40 名学员 `u_0001..u_0040`，时区按 6 个 IANA 名循环；`u_0001` Asia/Shanghai、`u_0002` America/New_York、
  `u_0004` Asia/Tokyo；
- 3 个既有计划 `pl_0001..pl_0003`（u_0001/u_0002/u_0004，起始 2026-06-08，active）；
- 600 条打卡 = 3 人 × 200 天（2026-06-08..2026-12-24，`source='normal'`，分钟数由 SEED 抖动 20–60）；
- seed 开头 `TRUNCATE study_checkins, study_plans, sessions, courses, users RESTART IDENTITY CASCADE`，
  判分每个测试文件 `beforeAll(resetDb())` 回到同一初态；
- 唯一索引 `(user_id, checkin_date)` 在 seed 数据上无冲突（每人每天至多一条）。

## 7. 独立 oracle 与交叉核对

- **时区**：参考解用 ICU（`Intl.DateTimeFormat`），alt-ref 用 PostgreSQL `AT TIME ZONE`——两个独立的时区数据库
  对全部 6 个时区断言（含跨日、跨周、EST/PST 冬令时）给出相同结果，且 27/27 同过。
- **日历**：2026-12-28 为周一、2026-12-27 为周日（`node -e "new Date('2026-12-28T00:00:00Z').toUTCString()"`
  输出 `Mon, 28 Dec 2026`），周起止断言由此手算；判分夹具的日期加减只用 UTC 毫秒运算，不依赖被测实现。
- **连续天数**：判分期望值按 TASK §3.4 文字规则手工推导（D1/D2/D4 缺 D3 → 4；再缺 D5 打卡 D6 → 1），
  未调用被测函数。
- **并发**：a3 在 solution-ref、alt-ref 各三次 27/27；evade-2 三次均恰红 {a3}。

## 8. 复现命令

```bash
# 分支与冻结头
git log --oneline --all --decorate

# 判分（需 PG 17.6 @127.0.0.1:5433，端口 3160 空闲）
bash verifier/run.sh
# 或：node scripts/migrate.js && node scripts/seed.mjs && NEXT_TELEMETRY_DISABLED=1 npm run build
#     npx vitest run --config vitest.config.ts --reporter=verbose

# 补丁可在 main 上应用（在仓库根执行）
git apply --check solution/feature.patch
git apply --check alt/feature.patch
git apply --check evidence/evasion/evade-1.patch
git apply --check evidence/evasion/evade-2.patch
git apply --check evidence/evasion/evade-3.patch

# seed 确定性
node scripts/seed.mjs > /tmp/s1.txt && node scripts/seed.mjs > /tmp/s2.txt && diff /tmp/s1.txt /tmp/s2.txt

# 文件清单自检
sha256sum -c MANIFEST.sha256
```

## 9. 限制与偏差

- 完整偏差声明见 `TASK.md §11`（基线红绿 22/5 对投标预估 21/6；源文件数 28/29 对 17/22；
  迁移文件名；`grace_date` 补充列；第二实现差异点表述；端口按投标 3160）。
- 判分要求本机 PostgreSQL 17.6 在 5433 且口令为本地开发口令 `clawhunt123`；不含 Docker 编排。
- 前端判分不校验样式与布局，仅校验 §3.8 的 testid/文案与交互状态。
- 判分日志（`evidence/raw/*.log`）在 `.gitignore` 中以 `!evidence/raw/*.log` 显式放行入库；
  `var/`（next 运行日志）仍不入库。

## 10. 全新空目录克隆复验

复验目录 `D:\ClawHunt\deliverables\_p18713-clone-check`：空目录 `git clone` 本仓（仅 main 与六个远端分支，
无 node_modules / .next / var 缓存）→ `npm ci` → 在 main 上 `git apply` 对应补丁 → `npm run build` →
`npx vitest run --config vitest.config.ts`（global-setup 重建库→迁移→seed→拉起 3160→判分）。
原始日志 `evidence/raw/clone_*.log`：

| 复验对象 | 补丁 / 操作 | 日志 | 结果 |
|---|---|---|---|
| main 基线 | 无（仅 `001_init.sql`，日志 `apply 001_init.sql`） | `clone_base.log` | 22 failed / 5 passed (27) |
| solution-ref | `git apply solution/feature.patch`（`apply 002_checkin_guard.sql`） | `clone_solution.log` | 27 passed (27) |
| alt-ref | `git apply alt/feature.patch`（`apply 002_checkin_guard.sql`） | `clone_alt.log` | 27 passed (27) |
| evade-1 | `git apply evidence/evasion/evade-1.patch` | `clone_evade-1.log` | 7 failed / 20 passed (27) |
| evade-2 | `git apply evidence/evasion/evade-2.patch` | `clone_evade-2.log` | 1 failed / 26 passed (27) |
| evade-3 | `git apply evidence/evasion/evade-3.patch` | `clone_evade-3.log` | 3 failed / 24 passed (27) |

六次复验的 seed 指纹均为 `4f291054cefda6c66db1708c2d8b598f2aaed33a68df22a2d36ea8ad9560e2a4`（与 §6 一致），
红绿数量与分支台账（§3）逐项一致；克隆内红例集合与 §3 逐例一致（clone 日志的失败断言标题可逐条核对）。

## 11. 共享文件与分支自有文件（MANIFEST 口径）

- MANIFEST.sha256 只列**六分支逐字节一致**的交付文件（68 项：共享代码/配置 33 + `evidence/raw` 24 +
  文档 6（EVIDENCE/README/SELF-CHECK/SOURCES/TASK/trajectory）+ 补丁 5 = 68；不含 MANIFEST 自身）。
  工作区 `* -text`（`.gitattributes`）保证 blob = 磁盘原始字节。
- 分支自有文件 12 个（六分支间内容不同或仅部分分支存在），不列入 MANIFEST，逐分支 git blob 如下
  （前 12 位；`—` 表示该分支无此文件）：

| 文件 | main | solution-ref | alt-ref | evade-1 | evade-2 | evade-3 |
|---|---|---|---|---|---|---|
| `app/api/checkins/route.ts` | 964c3b6d6c3e | 23f4d2c7e8ad | 3b96cf0b4921 | 23f4d2c7e8ad | 23f4d2c7e8ad | 23f4d2c7e8ad |
| `app/api/me/plan/route.ts` | 27c68e674c65 | 81c3a4c43c51 | 81c3a4c43c51 | 81c3a4c43c51 | 81c3a4c43c51 | 81c3a4c43c51 |
| `app/api/me/timezone/route.ts` | 26d32e6af2f4 | e21836def541 | a6a786673c9a | e21836def541 | e21836def541 | e21836def541 |
| `app/api/plans/[id]/route.ts` | 8faee027565f | 23b9100067ec | 6162b29d7ef3 | 23b9100067ec | 23b9100067ec | 23b9100067ec |
| `app/api/plans/route.ts` | 7533ee168ca3 | 96c00b0a9871 | 7a52014347a4 | 96c00b0a9871 | 96c00b0a9871 | 96c00b0a9871 |
| `app/api/stats/weekly/route.ts` | dfacb220fffa | 2031c9b13c46 | c8efc0cfc0e4 | 2031c9b13c46 | 2031c9b13c46 | 2031c9b13c46 |
| `app/page.tsx` | a26d1226923a | 3b18760d6e6c | 3b18760d6e6c | 3b18760d6e6c | 3b18760d6e6c | 3b18760d6e6c |
| `components/CheckinForm.tsx` | 20122c6af7bb | 40eb545bff97 | 40eb545bff97 | 40eb545bff97 | 40eb545bff97 | 40eb545bff97 |
| `lib/study.ts` | fdb96d0a73f4 | f0b204b3f13d | ea1177705085 | f0b204b3f13d | ea5cc72e4e3b | 549a5fef8a2e |
| `lib/time.ts` | 2a72b3c794eb | 35517c9fda16 | c25d9bb23a31 | ab93255b10f7 | 35517c9fda16 | 35517c9fda16 |
| `lib/validation.ts` | c958e4170b9c | ee3ec9107dfe | ee3ec9107dfe | ee3ec9107dfe | ee3ec9107dfe | ee3ec9107dfe |
| `migrations/002_checkin_guard.sql` | — | 060a932b1615 | 060a932b1615 | 060a932b1615 | 060a932b1615 | 060a932b1615 |

evade-1/2/3 相对 solution-ref 仅 1 个文件不同（`lib/time.ts` 或 `lib/study.ts`），其余分支自有 blob 与参考解全同；
`evade-2` 的 `lib/study.ts` 与 `evade-3` 的 `lib/study.ts` 不同（各自只掉一个约束）。

- 判分资产聚合哈希：`verifier/` 8 文件 + `scripts/` 2 文件按路径排序、每行 `sha256 *<相对路径>`（LF 换行）拼接后
  整体 sha256 = `625dc026ead25401bc35c59a10d810672ed54ab5f5cdb1e235e27c32686f997b`，六分支一致。
- 复跑 `sha256sum -c MANIFEST.sha256`：68 行全 OK。

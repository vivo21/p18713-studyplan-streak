# SELF-CHECK —— p18713 studyplan 交付前自查

本文件是提交前自查记录。所有数字均可在 `evidence/raw/` 原始日志逐条回读；
克隆复验在代码冻结头执行，结果在 §8 如实追加。

## 1. 交付物逐项核对（工单 AC ↔ 实际存在）

| 工单验收原文 | 交付物 | 位置 | 状态 |
| --- | --- | --- | --- |
| 「完整的『Next.js 全栈·功能开发』题：任务说明、初始 workspace、参考解、verifier 齐全」 | 题面 | `TASK.md`（§1–§11：需求原文、契约、27 例清单、偏差声明） | ✓ |
| | 初始 workspace | `main` 分支：5 表基线 + 8 课程 / 40 学员（6 时区）/ 3 计划 / 600 打卡 + migrate/seed + 登录/课程页/首页 + 旧版接口（28 源文件，不含 verifier 与文档） | ✓ |
| | 参考解（两套不同机制） | `solution-ref` 27/27、`alt-ref` 27/27（机制差异见 TASK §8、EVIDENCE §7） | ✓ |
| | verifier | `verifier/` 8 文件（5 个测试文件 + `global-setup.mts` + `harness.ts` + `run.sh`）+ 27 例 | ✓ |
| 「环境能独立启动并稳定复现」 | 一键判分 | `verifier/run.sh`（npm ci → build → global-setup 重建库/迁移/seed/拉起 3160 → vitest） | ✓ |
| | 稳定复现 | 全部日期断言用固定 `at` 回放，与墙钟无关（TASK §3.1/§5）；seed 指纹两次装载一致（EVIDENCE §6） | ✓ |
| | 全新空目录克隆复验 | 六场景结果见 EVIDENCE §10 与本文件 §8（日志 `evidence/raw/clone_*.log`） | ✓ |
| 「verifier 由工程师独立设计复核，覆盖功能与回归，含正确性检查，适用时含性能/交互」 | 覆盖 | 27 例五组：时区与自然日 tz1–tz6（6）+ 打卡与连续天数 s1–s7（7）+ 学习计划 p1–p5（5）+ 接口契约与并发 a1–a4（4）+ 前端契约与登录态 u1–u5（5） | ✓ |
| | 正确性检查 | 期望值由 TASK §3 契约与 harness 日历工具手算推出，不由被测实现反推（§3） | ✓ |
| | 回归 | p1、a2、u1、u4、u5 在基线即绿，参考解/alt 保持绿；旧行为（登录、课程列、计划创建、停用、删除）有对称断言 | ✓ |
| | 交互（适用时） | u1–u4 jsdom 直接渲染组件（testid/文案/乐观与回滚）；u5 打真实 HTTP 验证未登录 307 跳转与带 cookie 200 | ✓ |
| | 并发正确性 | a3 三轮 × 6 路同日并发：每轮恰 1 个 201、无 5xx、库内 1 行、streak 每轮 +1 | ✓ |
| 「不完整实现与规避测试不通过；不同正确实现均通过」 | 不完整实现不通过 | 基线 main 22 红 / 5 绿，同一判分器下两套参考解 27 绿——差分即证据（EVIDENCE §3） | ✓ |
| | 规避测试不通过 | evade-1 恰红 {tz1–tz6, a4}、evade-2 恰红 {a3}、evade-3 恰红 {s3, s4, s5}，各三次一致（EVIDENCE §5） | ✓ |
| | 不同正确实现均通过 | 应用层 ICU + JS 回溯（solution-ref）与 SQL `AT TIME ZONE` + 递归 CTE + 事务内打卡（alt-ref）同跑 27/27 | ✓ |
| 「附来源与授权说明」 | 来源与授权 | `SOURCES.md`：原创声明、逐包许可证（MIT / Apache-2.0）、合成数据声明、AI 训练与改写授权 | ✓ |

## 2. 「测试真能拦住缺陷」

- **拿旧实现跑新测试必须失败**：基线 main（未实现本题功能）在同一版判分器下
  **22 红 / 5 绿**，同一判分器对 solution-ref、alt-ref 均 **27 绿**（三次复跑一致）。
  红绿恰为「本题新增的 22 例 vs 基线已具备的 5 例回归锚点（p1、a2、u1、u4、u5）」。
- **规避分支只红该红的**：三条规避红集 {tz1–tz6,a4}（7）/ {a3}（1）/ {s3,s4,s5}（3）
  互不重叠、各自恰红，其余 20–26 例全绿——判分器不是「一锅端」。
- **假绿被识破并加严判分器**：evade-2（先查后插、无唯一约束兜底）首版 a3 只用 2 路并发，
  由于同进程内两请求串行完成而跑出 **27/27 假绿**；独立探针（3 轮 × 2 路）复现 500 后，
  把 a3 加严为 **3 轮 × 6 路并发**（main 提交 `3b14c48`），六分支 rebase 重跑：
  evade-2 三次均恰红 {a3}，两套参考解仍 27/27。这是「判分器自身缺陷被规避分支逼出来」的记录。
- **端口一致性**：初版判分端口 8160 与竞标承诺 3160 不一致 → 全量改为 3160（main 提交 `2d3559a`），
  六分支 rebase 后重跑全部台账，逐例红绿与改端口前完全一致。
- **未做（因此不声称）**：没有像 p19696 那样另造一组单位置变异探针（p1..p6）；
  本题区分度证据由「基线差分 + 三规避分支 + 克隆复验」承担。

## 3. 期望值不由实现自证

- 27 例期望值全部来自 `TASK.md §3` 契约文字，不调用被测函数生成期望：
  - 时区：`2026-12-27T15:30:00Z` 在上海为 12-27 23:30、纽约为 12-27 10:30，
    `16:30:00Z` 在上海为 12-28 00:30；`2026-12-28` 是周一（`Mon, 28 Dec 2026`）——手算写进断言；
  - 宽限卡：S={D1,D2,D4} 在「今日=D4」时，锚日 D4→D3 缺一日且 D2∈S → 消耗宽限卡，streak=4；
    再缺 D5、打卡 D6 时锚日 D6 回溯 D5 缺口但卡已用 → streak=1（s4 两段断言）；
  - 周报：周日 45 分钟与周一 60 分钟分属两周（tz6 只认 60）；
  - 幂等：第二次打卡返回 200/`created:false`/原 `minutes=40`，库内行数 1（s6）；
  - 并发：a3 每轮恰一个 `created:true`、其余 `created:false`，无 5xx。
- 判分夹具的日期加减（`addDays`/`qs`）只做 UTC 毫秒或纯字符串运算，不依赖被测的 `localDay`。
- **两套独立实现互为交叉核对**：时区侧 ICU（`Intl.DateTimeFormat`）对 PostgreSQL（`AT TIME ZONE`），
  streak 侧应用层 JS 逐日回溯对库内递归 CTE，打卡侧分步语句对单事务——对同一批断言给出相同结果，
  且两套都 27/27；任何一套的判分期望若被实现「带偏」，另一套不可能同步对上。
- 前端文案与 testid 断言逐字取自 `TASK.md §3.8` 的需求原文（如「今日目标 {N} 分钟」「宽限卡已使用」
  「打卡成功」「打卡失败，请重试」），不从组件输出反拷。

## 4. 可复现性与字节一致性

- 判分资产（`verifier/` 8 + `scripts/` 2，共 10 文件）六分支逐字节一致：按路径排序拼接
  `sha256sum` 行后的聚合 sha256 为
  `625dc026ead25401bc35c59a10d810672ed54ab5f5cdb1e235e27c32686f997b`（含 `run.sh`、
  `global-setup.mts`、`harness.ts`、5 个测试文件、2 个 scripts）；六分支同 blob（EVIDENCE §11 口径）。
- 共享层 68 文件六分支同 blob（33 代码/配置 + 24 `evidence/raw` + 6 文档 + 5 补丁）；
  分支自有 12 文件（11 个六分支内容各异的源码 + `migrations/002_checkin_guard.sql` 仅 5 分支存在）
  逐文件 git blob 表见 EVIDENCE §11。
- `.gitattributes` 设 `* -text`，blob = 磁盘原始字节，Windows CRLF 不参与转换。
- seed 固定 SEED=20261224，两次装载输出与指纹
  `4f291054cefda6c66db1708c2d8b598f2aaed33a68df22a2d36ea8ad9560e2a4` 一致（EVIDENCE §6）。
- 补丁可复放：五张补丁（`solution/feature.patch` 599 行、`alt/feature.patch` 593 行、
  `evade-1/2/3.patch` 596/598/577 行）在 main 上 `git apply --check` 全 OK；
  实际 apply + build + 判分在克隆复验执行（§8）。
- `MANIFEST.sha256` 收共享层 68 项、排除自身；分支自有文件不入 MANIFEST 由 blob 表兜底（EVIDENCE §11）。
- 克隆复验后运行 `sha256sum -c MANIFEST.sha256`：68/68 OK（本文件 §8 记录命令与结果）。

## 5. 自述数字与实测一致

| 文档自述 | 原始出处 |
| --- | --- |
| 基线 22 红 / 5 绿（绿恰 p1、a2、u1、u4、u5） | `evidence/raw/main_run1.log`（`Tests  22 failed \| 5 passed (27)`） |
| solution-ref 27/27 ×3 | `evidence/raw/solution-ref_run1–3.log`（各 `Tests  27 passed (27)`） |
| alt-ref 27/27 ×3 | `evidence/raw/alt-ref_run1–3.log` |
| evade-1 7 红 {tz1–tz6,a4} ×3 | `evidence/raw/evade-1_run1–3.log`（`7 failed \| 20 passed`） |
| evade-2 1 红 {a3} ×3 | `evidence/raw/evade-2_run1–3.log`（`1 failed \| 26 passed`） |
| evade-3 3 红 {s3,s4,s5} ×3 | `evidence/raw/evade-3_run1–3.log`（`3 failed \| 24 passed`） |
| 克隆复验 6 场景 | `evidence/raw/clone_{base,solution,alt,evade-1,evade-2,evade-3}.log` |
| seed 指纹与 8/40/3/600 | `evidence/raw/seed-run1.txt`、`seed-run2.txt` 及每次判分 global-setup 的 `seed ok:` 行 |
| 依赖版本与许可证 | `package.json` / `package-lock.json`（SOURCES §2 逐包列版本） |
| 六分支冻结头 | `git log --oneline --all --decorate` 当场回读（EVIDENCE §2；文档提交后最终头以 git log 为准） |

未做到（因此不声称）：多机/多平台分布测试（只在 Windows 单机、PostgreSQL 17.6 本机实测）；
独立变异探针集；Linux CI 上的 `run.sh` 实测。

## 6. 合规与文案

- 禁词扫描：源码、判分资产、脚本、文档按 SOP 六词禁词清单（中文填充义标记、英文缺省提示属性名、
  拉丁假文、两条开发遗留标记词形、演示数据标记词形）不区分大小写扫描
  （排除 `node_modules/`、`.next/`、`package-lock.json`、`evidence/raw/`）→ **0 命中**
  （2026-12-28 当场执行，含函数名与测试名；清单字面量以词形描述代替，不在本文档中出现）。
- 前端不暴露调试面板或开关：`CheckinForm` 的 `checkin` 为可选注入 props（缺省走 `POST /api/checkins`），
  页面无 `window.__*`、无 simulate 参数、无演示数据面板。
- 无真实数据与有效凭证：8 课程、40 学员、3 计划、600 打卡全部由 `scripts/seed.mjs`（SEED=20261224）合成；
  `postgres/clawhunt123` 仅为本地开发数据库口令，不指向任何外部服务（SOURCES §3）。
- 截图纪律：本包以程序化断言替代截图（HTTP 响应/库内终态/jsdom DOM），不存在截图覆盖问题。

## 7. 已知边界（不掩饰）

1. 判分只在 Windows 单机跑过；`verifier/run.sh` 与 `global-setup.mts` 无平台特定分支，
   但未在 Linux CI 实测。
2. 依赖本机 PostgreSQL 17.6 @ 127.0.0.1:5433 与口令 `clawhunt123`；不含 Docker 编排。
3. 判分不做单位置变异探针集；区分度由基线差分、三条规避分支与六场景克隆复验承担。
4. `global-setup.mts` 只检查 `.next/BUILD_ID` 并发起 `next start`，改码后须先 `npm run build`
   （`run.sh` 已包含 build）。
5. 前端只断言 §3.8 的 testid、文案与交互状态，不断言样式与布局。
6. `TASK.md §11` 已如实列明 7 条与竞标文本的偏差：基线红绿 22/5（投标预估 21/6，时区组多红 tz6）、
   源文件数 28/29（投标 17/22）、迁移名 `001_init.sql` + `002_checkin_guard.sql`、
   补充 `grace_date` 列、alt-ref 差异点表述（SQL 递归 CTE + 事务，非持久化增量）、
   判分端口按投标 3160、测试用输入补充 8 个。

## 8. 克隆复验记录与交付记录

**克隆复验**：目录 `D:\ClawHunt\deliverables\_p18713-clone-check`，从本仓库空目录 clone 六分支，
`npm ci` → `git apply` 对应补丁 → `NEXT_TELEMETRY_DISABLED=1 npm run build` →
`npx vitest run --config vitest.config.ts`（global-setup 每次 `DROP DATABASE` 重建 → migrate → seed →
拉起 3160 → 等 `/api/health`）。日志归档在 `evidence/raw/clone_*.log`：

| 场景 | 操作 | 结果 |
| --- | --- | --- |
| 基线 main | 无补丁（`apply 001_init.sql`） | `22 failed \| 5 passed (27)` |
| solution-ref | `git apply solution/feature.patch`（`apply 002_checkin_guard.sql`） | `27 passed (27)` |
| alt-ref | `git apply alt/feature.patch`（`apply 002_checkin_guard.sql`） | `27 passed (27)` |
| evade-1 | `git apply evidence/evasion/evade-1.patch` | `7 failed \| 20 passed (27)` |
| evade-2 | `git apply evidence/evasion/evade-2.patch` | `1 failed \| 26 passed (27)` |
| evade-3 | `git apply evidence/evasion/evade-3.patch` | `3 failed \| 24 passed (27)` |

六次复验的 seed 指纹一致、红绿数与仓库台账逐项一致（EVIDENCE §10）。

**交付记录**：按 R1 冻结纪律，本自查完成并提交共享文档/MANIFEST 后**不自行 POST solution**；
待用户换模型交叉验证并明确放行后再提交平台。克隆复验在代码冻结头执行，
此后提交只增改共享文档、证据与 MANIFEST，不改任何源码与判分资产（分支自有 12 文件 blob 表可复核）。

# studyplan —— 学习站学习计划与连续打卡题包（p18713）

工单 B5「功能开发·Next.js 全栈·中等」的交付题包：初始工程（第 0 轮基线）+ 参考解 + 第二正确实现
+ 三个规避分支 + 27 例 verifier + 原始判分台账。

## 分支

| 分支 | 角色 | 台账结果 |
|---|---|---|
| `main` | 第 0 轮基线（初始 workspace，HEAD） | 22 红 / 5 绿，绿恰 p1、a2、u1、u4、u5 |
| `solution-ref` | 参考解（ICU Intl 算今日 + JS 回溯 streak + ON CONFLICT 打卡 + 乐观回滚） | 27/27（三次） |
| `alt-ref` | 第二正确实现（SQL AT TIME ZONE + 递归 CTE + 事务内打卡） | 27/27（三次） |
| `evade-1` | 规避：用服务器 UTC 日期当今日（忽略学员时区） | 恰红 {tz1–tz6, a4} |
| `evade-2` | 规避：打卡先查后插、不落 ON CONFLICT 幂等 | 恰红 {a3} |
| `evade-3` | 规避：用累计打卡次数冒充连续天数、宽限卡不生效 | 恰红 {s3, s4, s5} |

判分资产（`verifier/` + `scripts/`）六分支逐字节一致。补丁：`solution/feature.patch`
（main→solution-ref）、`alt/feature.patch`（main→alt-ref）、`evidence/evasion/evade-{1,2,3}.patch`
（main→各规避分支），均可在 main 上 `git apply --check`。

## 快速开始

```bash
# 前置：PostgreSQL 17 在 127.0.0.1:5433（postgres/clawhunt123）；判分端口 3160 空闲
bash verifier/run.sh
# 或分步：node scripts/migrate.js && node scripts/seed.mjs
#         NEXT_TELEMETRY_DISABLED=1 npm run build
#         npm start -- -p 3160   （另一终端）npx vitest run --config vitest.config.ts
```

改码后必须手动 `npm run build`：global-setup 只检查 `.next/BUILD_ID`，不重建。

## 文档地图

- `TASK.md` —— 题面、功能契约、27 例清单、验收映射、偏差声明（权威来源）
- `EVIDENCE.md` —— 六分支台账、逐例判分依据、规避红集、seed 确定性、独立 oracle、复现命令
- `SELF-CHECK.md` —— 交付前自查（工单五条 AC 映射、测试拦截力、自述数字核对、全新克隆复验）
- `SOURCES.md` —— 来源、依赖许可证、授权声明
- `trajectory.md` —— 构建轨迹与踩坑实录
- `evidence/raw/` —— 原始判分日志（tracked）
- `evidence/evasion/` —— 三个规避分支补丁（tracked）

## 合规

- 公开仓库（public），六分支；数据全合成（SEED=20261224），无真实学员信息、无有效凭证、无个人隐私；
  依赖许可证见 SOURCES.md；授权覆盖 AI 模型训练与评测并允许改写加工。

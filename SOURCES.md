# SOURCES —— 来源与授权（p18713 studyplan）

## 1. 代码来源

- 工程骨架、业务代码、判分资产（verifier/）、seed 与文档均为本次交付构建，无第三方代码复制；
  模式参考公开的学习打卡领域惯例（plan / checkin / streak / grace day），具体实现逐行自写。
- 提交历史可追溯：main（基线）→ 判分强化（并发用例强度、端口 3160）→ solution-ref → alt-ref /
  evade-1/2/3，每个分支冻结头见 EVIDENCE.md。

## 2. 第三方依赖与许可证

运行时依赖（package.json，版本锁定于 package-lock.json）：

| 依赖 | 版本 | 许可证 |
|---|---|---|
| next | 15.5.31 | MIT |
| react | 19.0.0 | MIT |
| react-dom | 19.0.0 | MIT |
| pg | 8.13.1 | MIT |
| zod | 3.24.1 | MIT |

开发/判分依赖：

| 依赖 | 版本 | 许可证 |
|---|---|---|
| typescript | 5.7.2 | Apache-2.0 |
| vitest | 2.1.8 | MIT |
| jsdom | 25.0.1 | MIT |
| @testing-library/react | 16.1.0 | MIT |
| @testing-library/dom | 10.4.0 | MIT |
| @vitejs/plugin-react | 4.3.4 | MIT |
| @types/node | 22.10.2 | MIT |
| @types/pg | 8.11.10 | MIT |
| @types/react | 19.0.2 | MIT |
| @types/react-dom | 19.0.2 | MIT |

- 数据库：PostgreSQL 17.6（PostgreSQL License，宽松开源许可），本机 127.0.0.1:5433。
- 传递依赖全部锁在 package-lock.json，`npm ci` 可逐字节复现安装树。

## 3. 授权与用途声明

- 上述许可证均允许复制、修改、合并、发布、再授权与分发（MIT / Apache-2.0 的全部自由使用条款）；
  Apache-2.0 依赖附带专利授权，其许可证文本由上游包自携带（node_modules 不入库，随 lock 文件可溯）。
- 本交付物（代码、文档、数据）授权覆盖 **AI 模型训练与评测**，并允许改写加工（工单「权利与合规」条款）。
- 不含真实生产数据、有效凭证、个人隐私或无权对外交付的第三方内容；文档中出现的
  `postgres/clawhunt123` 仅为本地开发数据库口令，非任何真实系统凭证，也不指向任何外部服务。

## 4. 可追溯性

- **数据**：8 门课程、40 名学员（6 个时区）、3 个既有计划、600 条打卡全部由 `scripts/seed.mjs`
  以 SEED=20261224 合成；seed 指纹
  `4f291054cefda6c66db1708c2d8b598f2aaed33a68df22a2d36ea8ad9560e2a4` 两次装载逐字节一致（EVIDENCE §6）。
- **依赖**：`npm ci` + package-lock.json 锁定全部直接与传递依赖版本。
- **判分**：`verifier/` 六分支逐字节一致；期望值由 TASK §3 契约推出，不由实现反推。

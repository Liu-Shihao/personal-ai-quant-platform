# Personal AI Quant Platform Task Board

## 1. Purpose

本文件是项目的唯一任务清单，基于：

- [spec.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/spec.md)
- [architecture.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/architecture.md)
- [design.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/design.md)
- [db-schema.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/db-schema.md)

后续开发默认遵循 SDD：

1. 先对齐文档
2. 再拆 task
3. 再实现
4. 再验证
5. 最后回写本文件和 `CHANGELOG.md`

## 2. Status Rules

- `todo`: 尚未开始
- `in_progress`: 当前正在做，任一时刻最多一个主任务处于该状态
- `done`: 已实现并完成验证
- `blocked`: 依赖外部条件或上游任务

## 3. Update Rules

每次开始开发前：

- 先选定一个 task，改成 `in_progress`
- 明确关联文档、依赖、验收标准

每次完成开发后：

- 把 task 改成 `done`
- 在“完成记录”里补实现摘要
- 在 `CHANGELOG.md` 追加改动

## 4. Definition Of Done

一个 task 只有满足以下条件才能标记为 `done`：

- 代码或文档已落地
- 相关接口/行为可用
- 至少完成一次验证
- 已更新本任务文档
- 已更新 `CHANGELOG.md`

## 5. Task Summary

| ID | Task | Domain | Status | Depends On |
|---|---|---|---|---|
| T-001 | 文档驱动的工作台壳层与九模块导航 | UI / Product | done | - |
| T-002 | PostgreSQL 扩展 schema 设计 | Data / DB | done | - |
| T-003 | 手动刷新与任务运行记录链路 | Data / Monitor | done | T-002 |
| T-004 | 正式本地调度器与默认任务注册 | Scheduler | done | T-003 |
| T-005 | 监控页接入真实 job/status/stale-data 接口 | UI / Monitor | done | T-003 |
| T-006 | 观察池批量同步与启动补偿同步 | Scheduler / Data | done | T-004 |
| T-007 | 策略注册表持久化与 signal 历史入库 | Strategy | done | T-002 |
| T-008 | 回测运行持久化与历史回看 | Backtest | done | T-002, T-007 |
| T-009 | 模拟交易订单、成交、账户快照持久化 | Execution | done | T-002 |
| T-010 | 风控事件入库与风险页真实数据化 | Risk | done | T-009 |
| T-011 | Dashboard / Portfolio 读取组合快照真实数据 | Dashboard / Portfolio | done | T-009 |
| T-012 | 市场页接入真实指数扩展与搜索结果增强 | Market | done | T-003 |
| T-013 | 设置页接入调度、数据源与 paper/live 配置 | Settings | done | T-004 |
| T-014 | 研究注记与 AI 摘要落库 | Research | done | T-002 |

## 6. Task Details

### T-001 文档驱动的工作台壳层与九模块导航

- Source:
  - `spec.md` 第 6 节、第 11 节
  - `design.md` 第 4-6 节
- Status: `done`
- Goal:
  - 将单页 demo 收敛为稳定的九模块工作台
- Deliverables:
  - 九个一级模块导航
  - 总览/市场/策略/回测/组合/交易/风险/监控/设置页面落点
  - A 股红涨绿跌视觉语义
- Verification:
  - 页面可加载
  - `tests/test_health.py`
- Completion Record:
  - 已完成前端壳层重构，页面结构和 dashboard 数据模型已对齐 docs

### T-002 PostgreSQL 扩展 schema 设计

- Source:
  - `architecture.md` 第 9-10 节
  - `db-schema.md`
- Status: `done`
- Goal:
  - 把数据库扩展到能承接调度、策略、回测、交易、风控
- Deliverables:
  - 扩展 `schema.sql`
  - 新增 `docs/db-schema.md`
- Verification:
  - `python -m compileall src`
- Completion Record:
  - 已新增 scheduler/job/order/fill/backtest/risk/research 等核心表设计

### T-003 手动刷新与任务运行记录链路

- Source:
  - `spec.md` 第 7.2、9.6 节
  - `architecture.md` 第 8.1、9、11 节
  - `db-schema.md` 第 5-6、11 节
- Status: `done`
- Goal:
  - 让 `/api/stocks/{symbol}/sync` 进入统一 job run / ingestion run 链路
- Deliverables:
  - `job_repository.py`
  - `sync.py`
  - `/api/monitor/jobs`
  - `/api/monitor/job-runs`
  - `/api/monitor/stale-data`
  - `/api/monitor/jobs/{job_name}/run`
- Verification:
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
- Completion Record:
  - 已实现手动刷新链路与监控查询接口，外部行为保持兼容

### T-004 正式本地调度器与默认任务注册

- Source:
  - `spec.md` 第 7.2、13 节
  - `architecture.md` 第 9 节
  - `db-schema.md` 第 5、10 节
- Status: `done`
- Goal:
  - 将当前调度器封装推进到“真正可运行的默认任务调度”
- Deliverables:
  - `APScheduler` 默认任务注册
  - 应用启动时注册并加载默认任务
  - 收盘后股票/指数同步任务
  - stale data check 定时任务
- Verification:
  - 启动应用后可查询任务列表
  - 手动触发与定时触发链路一致
- Completion Record:
  - 已实现本地调度器封装、默认任务注册、应用生命周期接入。
  - 已新增 scheduler 状态视图与 `/api/monitor/scheduler` 接口。
  - 已将默认任务的 `next_run_at` 与运行启用状态写回 `scheduler_jobs`。
  - 代码验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-005 监控页接入真实 job/status/stale-data 接口

- Source:
  - `spec.md` 第 6.8、9.6 节
  - `design.md` 第 6.8 节
- Status: `done`
- Depends On:
  - T-003
- Goal:
  - 监控页不再使用占位数据，改读真实接口
- Deliverables:
  - 前端监控页调用 `/api/monitor/*`
  - 展示任务状态、最近运行、失败原因、过期标的
- Verification:
  - 前端页面手工验证
  - 相关接口测试
- Completion Record:
  - 已将监控页接入真实 `/api/monitor/jobs`、`/api/monitor/job-runs`、`/api/monitor/stale-data`、`/api/monitor/scheduler` 接口。
  - 已在前端展示 scheduler runtime、最近任务运行、过期标的和下次调度时间。
  - 保留 dashboard 占位数据作为接口异常时的降级兜底。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-006 观察池批量同步与启动补偿同步

- Source:
  - `spec.md` 第 7.2、13 节
  - `architecture.md` 第 9 节
- Status: `done`
- Depends On:
  - T-004
- Goal:
  - 支持应用启动时检查数据是否过期，并补跑必要同步任务
- Deliverables:
  - 启动补偿逻辑
  - 观察池批量同步真实任务
- Verification:
  - 造旧数据场景并验证补偿运行
- Completion Record:
  - 已新增 `/api/watchlist/sync` 批量同步接口。
  - 已实现 `startup_catchup_sync()`，应用启动时会对过期标的执行补偿同步。
  - 已让启动补偿逻辑不依赖 `apscheduler` 是否可用。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-007 策略注册表持久化与 signal 历史入库

- Source:
  - `spec.md` 第 6.3、9.2 节
  - `architecture.md` 第 10.2 节
- Status: `done`
- Depends On:
  - T-002
- Goal:
  - 将策略页从静态样例切到真实持久化结构
- Deliverables:
  - `strategy_definitions` repository
  - `strategy_signals` 写入与查询
  - 策略状态与参数结构
- Verification:
  - API 测试
  - 前端策略页验证
- Completion Record:
  - 已新增 `strategy_repository.py`，实现策略定义持久化与 signal 历史写入/查询。
  - 已新增 `strategy.py`，实现默认策略注册与观察池 signal 刷新。
  - 已新增 `/api/strategies` 与 `/api/strategies/refresh-signals`。
  - `dashboard` 与策略页数据已开始优先读取策略注册表。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-008 回测运行持久化与历史回看

- Source:
  - `spec.md` 第 6.4、9.3 节
  - `architecture.md` 第 10.2 节
- Status: `done`
- Depends On:
  - T-002
  - T-007
- Goal:
  - 回测结果不再是瞬时返回，要可存储、可检索、可比较
- Deliverables:
  - `backtest_runs` / `backtest_trades` repository
  - 创建回测任务接口
  - 回测历史查询接口
- Verification:
  - API 测试
  - 历史记录可回显
- Completion Record:
  - 已新增 `backtest_repository.py` 与 `backtest.py`，支持回测结果与交易明细落库。
  - 已新增 `/api/backtests`、`/api/backtests/{run_id}`。
  - 旧 `/backtest/{symbol}` 已兼容接入持久化回测链路。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-009 模拟交易订单、成交、账户快照持久化

- Source:
  - `spec.md` 第 6.6、9.4 节
  - `architecture.md` 第 10.2 节
- Status: `done`
- Depends On:
  - T-002
- Goal:
  - 将交易页升级为真实 paper trading 持久化流
- Deliverables:
  - `broker_accounts` / `orders` / `fills` / `portfolio_snapshots`
  - paper broker 落库
  - 交易与组合读取真实表
- Verification:
  - 下单接口测试
  - 订单、成交、快照联动验证
- Completion Record:
  - 已新增 `execution_repository.py` 与 `execution.py`。
  - `paper-trade` 已接入 `orders / fills / portfolio_snapshots` 持久化链路。
  - 已新增 `/api/orders`、`/api/fills`、`/api/portfolio/snapshots`。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-010 风控事件入库与风险页真实数据化

- Source:
  - `spec.md` 第 6.7、9.5 节
  - `architecture.md` 第 10.2 节
- Status: `done`
- Depends On:
  - T-009
- Goal:
  - 让风险页展示真实拒单、告警、阈值事件
- Deliverables:
  - `risk_events` repository
  - `RiskManager` 写事件
  - 风险页真实接口
- Verification:
  - 风控拒单测试
  - 风险页展示验证
- Completion Record:
  - 已新增 `risk_repository.py`。
  - 执行链路已在订单通过/拒绝时写入 `risk_events`。
  - 已新增 `/api/risk/events`。
  - dashboard 风险页已开始优先读取真实风险事件。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-011 Dashboard / Portfolio 读取组合快照真实数据

- Source:
  - `spec.md` 第 6.1、6.5 节
  - `design.md` 第 6.1、6.5 节
- Status: `done`
- Depends On:
  - T-009
- Goal:
  - 让总览和组合页不再依赖模拟拼装数据
- Deliverables:
  - Dashboard 读 `portfolio_snapshots`
  - 组合页读 positions / snapshots
- Verification:
  - 前端页面验证
- Completion Record:
  - 已新增 `latest_portfolio_snapshot()` 查询能力。
  - `dashboard_snapshot()` 已优先读取真实 `portfolio_snapshots`。
  - 总览页关键指标和组合摘要开始优先受真实快照驱动。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-012 市场页接入真实指数扩展与搜索结果增强

- Source:
  - `spec.md` 第 6.2、9.1 节
  - `design.md` 第 6.2 节
- Status: `done`
- Depends On:
  - T-003
- Goal:
  - 扩展市场页的真实数据覆盖范围
- Deliverables:
  - 沪深 300 / 中证 500
  - 搜索更稳定地命中 securities 表
  - 市场页主图与指标真实化增强
- Verification:
  - 市场页交互验证
- Completion Record:
  - 已扩展核心指数至上证指数、深证成指、创业板指、沪深300、中证500。
  - 市场相关 fallback 搜索已支持新增指数。
  - Dashboard 与市场概览接口已同步扩展到 5 个核心指数。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-013 设置页接入调度、数据源与 paper/live 配置

- Source:
  - `spec.md` 第 6.9 节
  - `design.md` 第 6.9 节
- Status: `done`
- Depends On:
  - T-004
- Goal:
  - 把设置页从只读展示升级到真实配置视图
- Deliverables:
  - 展示调度任务开关、数据源、默认观察池配置
  - 明确 paper/live 模式
- Verification:
  - 设置接口与页面验证
- Completion Record:
  - 已新增 `/api/settings`。
  - settings 页面模型已包含数据源、broker、时区、startup catchup 等真实配置。
  - 设置页前端展示已接入新增字段。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

### T-014 研究注记与 AI 摘要落库

- Source:
  - `spec.md` 第 4.2、8、9.2 节
  - `db-schema.md` 第 9.14 节
- Status: `done`
- Depends On:
  - T-002
- Goal:
  - 研究内容不只在前端内存里展示，要可沉淀
- Deliverables:
  - `research_notes` repository
  - 市场页 / 研究区查询接口
- Verification:
  - 创建与读取注记测试
- Completion Record:
  - 已新增 `research_repository.py` 与 `research.py`。
  - 已新增 `/api/research-notes` 查询与创建接口。
  - `research_notes` 已形成可存储、可查询的后端落点。
  - 验证通过：
    - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
    - `python -m compileall src`

## 7. Development Log Template

后续每次完成 task，都按下面格式在对应 task 下追加：

```md
- Date: YYYY-MM-DD
- Change:
  - 做了什么
- Files:
  - 涉及哪些文件
- Verification:
  - 跑了哪些测试或手工验证
- Notes:
  - 遗留风险或下一步
```

## 8. Next Phase Task Summary

| ID | Task | Domain | Status | Depends On |
|---|---|---|---|---|
| T-101 | 前端页面全面切到真实接口 | UI / Integration | done | T-005, T-008, T-009, T-010, T-013, T-014 |
| T-102 | 前端交互写操作闭环化 | UI / Workflow | todo | T-101 |
| T-103 | 数据库 migration 与 schema version 管理 | Data / DB | todo | T-002 |
| T-104 | 端到端联调与关键路径测试补齐 | QA / Integration | todo | T-101, T-102 |
| T-105 | 组合持仓重建与真实仓位明细 | Portfolio / Execution | todo | T-009 |
| T-106 | 风控规则扩展与可配置阈值 | Risk | todo | T-010, T-013 |
| T-107 | 调度任务配置化与任务管理 UI | Scheduler / Settings | todo | T-004, T-013 |
| T-108 | 研究工作台与 AI 摘要生成流 | Research / AI | todo | T-014 |

## 9. Next Phase Details

### T-101 前端页面全面切到真实接口

- Source:
  - `spec.md` 第 6 节
  - `design.md` 第 6 节
- Status: `done`
- Depends On:
  - T-005
  - T-008
  - T-009
  - T-010
  - T-013
  - T-014
- Goal:
  - 让工作台主要业务页优先读取真实后端接口，而不是继续依赖 dashboard 占位结构
- Deliverables:
  - 市场页接入 `/api/market-overview`
  - 策略页接入 `/api/strategies`
  - 回测页接入 `/api/backtests`
  - 交易/组合页接入 `/api/orders`、`/api/fills`、`/api/portfolio/snapshots`
  - 风险页接入 `/api/risk/events`
  - 设置页接入 `/api/settings`
  - 研究侧边信息接入 `/api/research-notes`
- Verification:
  - 页面手工切页验证
  - `python -m compileall src`
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
- Completion Record:
  - 已将前端数据流拆分为 dashboard 聚合数据与页面级真实接口两层。
  - 市场、策略、回测、交易、风险、设置与研究注记区域现在优先读取真实 API。
  - `dashboard` 仅保留为总览聚合与异常兜底，不再承担所有页面的主数据职责。

### T-102 前端交互写操作闭环化

- Source:
  - `spec.md` 第 7、8 节
  - `design.md` 第 6.2-6.7 节
- Status: `todo`
- Depends On:
  - T-101
- Goal:
  - 补齐前端直接触发同步、回测、研究注记创建、策略刷新等写操作
- Deliverables:
  - 市场页批量同步按钮
  - 策略页信号刷新
  - 回测页创建回测表单
  - 研究注记录入表单
- Verification:
  - 手工交互验证
  - API 回归测试

### T-103 数据库 migration 与 schema version 管理

- Source:
  - `architecture.md` 第 9-10 节
  - `db-schema.md`
- Status: `todo`
- Depends On:
  - T-002
- Goal:
  - 把当前 bootstrap 增量更新收敛成明确的 migration 流程
- Deliverables:
  - schema version 表
  - migration 脚本目录
  - 启动时版本检查
- Verification:
  - 新库初始化验证
  - 老库升级验证

### T-104 端到端联调与关键路径测试补齐

- Source:
  - `spec.md` 第 13 节
  - `sdd-workflow.md`
- Status: `todo`
- Depends On:
  - T-101
  - T-102
- Goal:
  - 为同步、策略、回测、交易、风险、设置建立完整联调回归
- Deliverables:
  - 关键 API 组合测试
  - 页面关键路径 smoke test
  - 测试数据装载脚本
- Verification:
  - CI 或本地完整回归

### T-105 组合持仓重建与真实仓位明细

- Source:
  - `spec.md` 第 6.5、9.4 节
  - `db-schema.md` 第 9.10-9.12 节
- Status: `todo`
- Depends On:
  - T-009
- Goal:
  - 用订单与成交重建持仓，不再让持仓明细依赖 workspace 占位数据
- Deliverables:
  - position projection 服务
  - 组合页真实仓位表
  - 成本与浮盈亏计算统一
- Verification:
  - 成交回放验证
  - 组合页数据核对

### T-106 风控规则扩展与可配置阈值

- Source:
  - `spec.md` 第 6.7、9.5 节
  - `design.md` 第 6.7 节
- Status: `todo`
- Depends On:
  - T-010
  - T-013
- Goal:
  - 将当前固定风控规则扩展为可配置、可解释、可审计
- Deliverables:
  - 阈值配置持久化
  - 更多规则类型
  - 风险命中详情展示
- Verification:
  - 拒单与通过场景测试

### T-107 调度任务配置化与任务管理 UI

- Source:
  - `spec.md` 第 6.8、7.2 节
  - `design.md` 第 6.8、6.9 节
- Status: `todo`
- Depends On:
  - T-004
  - T-013
- Goal:
  - 让调度任务可以在设置或监控页查看、启停、调整
- Deliverables:
  - scheduler job 配置持久化
  - 任务启停接口
  - 前端任务管理面板
- Verification:
  - 手工调度验证
  - 调度状态回归测试

### T-108 研究工作台与 AI 摘要生成流

- Source:
  - `spec.md` 第 4.2、8 节
  - `design.md` 第 6.2 节
- Status: `todo`
- Depends On:
  - T-014
- Goal:
  - 把研究注记从“可存储”推进到“可生产、可检索、可复用”
- Deliverables:
  - 研究列表页块
  - AI 摘要生成入口
  - 标签/来源过滤
- Verification:
  - 注记创建与检索验证

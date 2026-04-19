# Changelog

本文件用于记录每次实现的功能、界面调整、接口变化与测试验证结果。

## 2026-04-19

### 前端页面全面切到真实接口并规划下一阶段任务

- 更新 [src/ai_quant/api/static/app.js](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/static/app.js)，将前端工作台的数据流拆成：
  - `/api/dashboard` 聚合兜底
  - 页面级真实接口优先加载
- 市场页改为优先读取 `/api/market-overview`，并在选中标的时加载 `/api/research-notes?symbol=...` 作为右侧研究信息。
- 策略页改为优先读取 `/api/strategies`。
- 回测页改为优先读取 `/api/backtests`。
- 交易与组合页改为优先读取：
  - `/api/orders`
  - `/api/fills`
  - `/api/portfolio/snapshots`
- 风险页改为优先读取 `/api/risk/events`。
- 设置页改为优先读取 `/api/settings`。
- 保留 `dashboard` 数据作为接口异常时的降级兜底，避免单接口失败导致整页不可用。
- 更新 [docs/tasks.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/tasks.md)：
  - 新增并完成 `T-101 前端页面全面切到真实接口`
  - 新增下一阶段 `T-102 ~ T-108` todo task list
- 验证通过：
  - `python -m compileall src`
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`

### 引入任务文档与 SDD 开发流程

- 新增 [docs/tasks.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/tasks.md)，将现有产品与技术文档拆解为可执行 task board。
- 新增 [docs/sdd-workflow.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/sdd-workflow.md)，定义后续默认开发流程：
  - 先选 task
  - 再对齐 docs
  - 再实现
  - 再验证
  - 最后回写 task 和 changelog
- 将当前已完成工作回填到任务板中，并把当前主任务定位为 `T-004 正式本地调度器与默认任务注册`。

### 数据抓取与数据库结构设计完善

- 新增 [docs/db-schema.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/docs/db-schema.md)，系统说明：
  - 后台应该抓取哪些数据
  - 后台应该如何抓取
  - 如何做定时抓取与手动刷新
  - 当前表结构是否支撑产品目标
  - 完整 PostgreSQL 目标表设计
- 扩展 [src/ai_quant/data/schema.sql](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/schema.sql)，在原有行情与 workspace 表基础上新增：
  - `scheduler_jobs`
  - `job_runs`
  - 扩展版 `ingestion_runs`
  - `strategy_definitions`
  - `strategy_signals`
  - `broker_accounts`
  - `orders`
  - `fills`
  - `portfolio_snapshots`
  - `backtest_runs`
  - `backtest_trades`
  - `risk_events`
  - `research_notes`
- 对已有表补充了若干兼容性字段与索引，便于旧库通过 `bootstrap_schema` 继续执行增量结构更新。

### 定时抓取与手动刷新链路实现

- 新增 [src/ai_quant/data/job_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/job_repository.py)，用于统一管理：
  - `scheduler_jobs`
  - `job_runs`
  - `ingestion_runs`
- 新增 [src/ai_quant/services/sync.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/sync.py)，实现：
  - 单标的手动同步
  - 核心指数同步
  - 观察池同步
  - 数据过期检查
- 新增 [src/ai_quant/services/scheduler.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/scheduler.py)，提供本地调度器封装，并兼容 `apscheduler` 不可用时的降级启动。
- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)：
  - `/api/stocks/{symbol}/sync` 改为走统一同步编排服务
  - 新增 `/api/monitor/jobs`
  - 新增 `/api/monitor/job-runs`
  - 新增 `/api/monitor/stale-data`
  - 新增 `/api/monitor/jobs/{job_name}/run`
  - 用 `lifespan` 接入调度器启动与关闭
- 更新 [src/ai_quant/data/a_share_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/a_share_repository.py)，新增 `get_security_id()`，用于作业与抓取明细关联证券主键。
- 更新 [pyproject.toml](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/pyproject.toml)，补充 `apscheduler` 依赖声明。
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，覆盖新的监控接口与同步链路行为。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 正式本地调度器与 scheduler 可观测性完善

- 更新 [src/ai_quant/config.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/config.py)，新增 `app_timezone` 配置。
- 更新 [src/ai_quant/data/job_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/job_repository.py)，新增 scheduler runtime 回写能力，用于维护 `next_run_at`、启用状态和最近状态。
- 更新 [src/ai_quant/services/scheduler.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/scheduler.py)：
  - 使用应用时区启动 `APScheduler`
  - 启动后把默认任务的 `next_run_at` 写回数据库
  - 提供 `status_snapshot()`
  - 维护 scheduler 运行原因与状态
- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)：
  - `/api/monitor/jobs` 返回 scheduler 状态快照
  - 新增 `/api/monitor/scheduler`
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，增加 scheduler 监控接口测试。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 监控页接入真实 monitor 接口

- 更新 [src/ai_quant/api/static/app.js](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/static/app.js)，为监控页新增真实数据加载逻辑：
  - `/api/monitor/jobs`
  - `/api/monitor/job-runs`
  - `/api/monitor/stale-data`
  - `/api/monitor/scheduler`
- 监控页现在展示：
  - scheduler runtime 状态
  - 任务列表与最近状态
  - 最近任务运行记录
  - 过期数据列表
  - 下次调度时间
- 保留 dashboard 内置 monitor 占位数据作为后端接口异常时的降级兜底。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 观察池批量同步与启动补偿同步

- 更新 [src/ai_quant/config.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/config.py)，新增：
  - `startup_sync_if_stale`
  - `stale_after_days`
- 更新 [src/ai_quant/services/sync.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/sync.py)：
  - 抽出 `_sync_symbol_into_job()`，让批量任务与单标的任务共用同一套抓取执行逻辑
  - 新增 `startup_catchup_sync()`
  - 优化 `sync_watchlist()`，在单个 job run 下完成观察池批量同步
- 更新 [src/ai_quant/services/scheduler.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/scheduler.py)，应用启动时可自动执行 stale data 补偿同步，且不依赖 `apscheduler` 是否可用。
- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)，新增 `/api/watchlist/sync`。
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，覆盖观察池批量同步接口与 startup catchup 行为。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 策略注册表持久化与 signal 历史入库

- 新增 [src/ai_quant/data/strategy_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/strategy_repository.py)，实现：
  - 默认策略注册
  - `strategy_definitions` upsert / query
  - `strategy_signals` 写入与查询
- 新增 [src/ai_quant/services/strategy.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/strategy.py)，实现：
  - 默认策略初始化
  - 策略目录读取
  - 观察池 signal 刷新并入库
- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)：
  - `/strategies` 读取真实策略目录 key
  - 新增 `/api/strategies`
  - 新增 `/api/strategies/refresh-signals`
- 更新 [src/ai_quant/services/platform.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/platform.py)，dashboard 与策略页开始优先读取策略注册表数据。
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，补充策略目录与 signal 刷新接口测试。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 回测运行持久化与历史回看

- 新增 [src/ai_quant/data/backtest_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/backtest_repository.py)，实现：
  - `backtest_runs` 创建与列表查询
  - `backtest_trades` 写入与查询
- 新增 [src/ai_quant/services/backtest.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/backtest.py)，实现：
  - 样例策略回测执行
  - 回测结果持久化
  - 回测历史与详情查询
- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)：
  - 新增 `/api/backtests`
  - 新增 `/api/backtests/{backtest_run_id}`
  - 旧 `/backtest/{symbol}` 改为走持久化回测链路
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，新增回测列表、创建与详情接口测试。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 模拟交易订单、成交、账户快照持久化

- 新增 [src/ai_quant/data/execution_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/execution_repository.py)，实现：
  - 默认 paper 账户创建
  - `orders` 写入与查询
  - `fills` 写入与查询
  - `portfolio_snapshots` upsert 与查询
- 新增 [src/ai_quant/services/execution.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/execution.py)，实现 paper trade 持久化执行链路。
- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)：
  - `POST /paper-trade` 优先走持久化执行服务
  - 新增 `/api/orders`
  - 新增 `/api/fills`
  - 新增 `/api/portfolio/snapshots`
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，补充订单、成交、快照和 paper trade 接口测试。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 风控事件入库与风险页真实数据化

- 新增 [src/ai_quant/data/risk_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/risk_repository.py)，实现 `risk_events` 写入与查询。
- 更新 [src/ai_quant/services/execution.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/execution.py)，在订单拒绝和订单通过时写入风险事件。
- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)，新增 `/api/risk/events`。
- 更新 [src/ai_quant/services/platform.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/platform.py)，dashboard 风险页开始优先读取真实风险事件。
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，补充风险事件接口测试。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### Dashboard / Portfolio 读取组合快照真实数据

- 更新 [src/ai_quant/data/execution_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/execution_repository.py)，新增 `latest_portfolio_snapshot()`。
- 更新 [src/ai_quant/services/execution.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/execution.py)，暴露 `latest_portfolio_snapshot()` 服务能力。
- 更新 [src/ai_quant/services/platform.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/platform.py)，`dashboard_snapshot()` 现在优先读取真实组合快照驱动：
  - 总资产
  - 可用现金
  - 仓位
  - 日盈亏
  - 最大回撤
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，补充 dashboard 使用真实快照的测试。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 市场页接入真实指数扩展与搜索结果增强

- 更新 [src/ai_quant/data/index_ingestion.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/index_ingestion.py)，将核心指数扩展到：
  - `SH000001` 上证指数
  - `SZ399001` 深证成指
  - `SZ399006` 创业板指
  - `SH000300` 沪深300
  - `SH000905` 中证500
- 更新 [src/ai_quant/data/workspace_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/workspace_repository.py)，fallback 搜索支持新增指数。
- 更新 [src/ai_quant/services/platform.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/platform.py)，市场卡片扩展到 5 个核心指数。
- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)，`/api/market-overview` 扩展到 5 个核心指数。
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，补充扩展指数搜索和市场概览测试。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 设置页接入调度、数据源与 paper/live 配置

- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)，新增 `/api/settings`。
- 更新 [src/ai_quant/services/platform.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/platform.py)，settings 页面模型新增：
  - `broker_provider`
  - `stock_data_provider`
  - `app_timezone`
  - `startup_sync_if_stale`
  - `stale_after_days`
- 更新 [src/ai_quant/api/static/app.js](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/static/app.js)，设置页展示新增真实配置字段。
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，补充 `/api/settings` 测试。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 研究注记与 AI 摘要落库

- 新增 [src/ai_quant/data/research_repository.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/research_repository.py)，实现 `research_notes` 写入与查询。
- 新增 [src/ai_quant/services/research.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/research.py)，实现研究注记创建与查询服务。
- 更新 [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)：
  - 新增 `/api/research-notes` 查询接口
  - 新增 `/api/research-notes` 创建接口
- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py)，补充研究注记创建与查询接口测试。
- 验证通过：
  - `pytest tests/test_health.py tests/test_a_share_ingestion.py`
  - `python -m compileall src`

### 工作台信息架构对齐 docs

- 按 `docs/spec.md`、`docs/architecture.md`、`docs/design.md` 与 `docs/UI-DESIGN.md` 重构产品主壳层。
- 将前端导航统一为 `总览 / 市场 / 策略 / 回测 / 组合 / 交易 / 风险 / 监控 / 设置` 九个一级模块。
- 将原来的单页交易台升级为文档驱动的本地量化工作台。

### 后端聚合数据模型

- 重写 [src/ai_quant/services/platform.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/platform.py) 的 `dashboard_snapshot()`。
- 新增页面级数据结构 `pages.overview`、`pages.market`、`pages.strategy`、`pages.backtest`、`pages.portfolio`、`pages.execution`、`pages.risk`、`pages.monitor`、`pages.settings`。
- 保留现有 `market_cards`、`equity_curve`、`strategy_table` 等主数据输出，降低前后端切换成本。
- 将默认观察池、默认持仓、默认策略样例调整为 A 股优先语境。

### 前端工作台重构

- 重做 [src/ai_quant/api/static/index.html](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/static/index.html) 页面结构。
- 重做 [src/ai_quant/api/static/styles.css](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/static/styles.css) 视觉系统，统一为深色专业终端风格。
- 重做 [src/ai_quant/api/static/app.js](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/static/app.js) 页面渲染逻辑，支持：
  - 九个一级页面切换
  - 市场概览条
  - 总览页指标、提醒、任务、策略概览、活动流
  - 市场页观察池与指数表
  - 右侧选中标的信息卡与日 K 主图
  - 回测、组合、交易、风险、监控、设置等模块化视图
- 保持 A 股语义：红涨绿跌、中文操作界面、本地工作台表达。

### 测试与验证

- 更新 [tests/test_health.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/tests/test_health.py) 以匹配新的首页标题与 dashboard 返回结构。
- 通过 `pytest tests/test_health.py tests/test_a_share_ingestion.py`。
- 通过 `python -m compileall src`。

### 后续记录约定

- 每次实现新功能或改动现有行为时，都在本文件新增一个按日期归档的条目。
- 记录至少包含：功能点、涉及文件、接口或行为变化、验证方式。

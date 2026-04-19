# Personal AI Quant Platform Database Schema

## 1. 目的

本文件回答四个问题：

- 后台应该抓取哪些数据
- 后台应该如何抓取数据
- 如何做定时抓取与手动刷新
- PostgreSQL 表结构是否支撑产品目标，以及应如何完善

本文档与 `spec.md`、`architecture.md` 配套，侧重数据库与数据流设计。

## 2. 结论先行

当前仓库里的表结构只覆盖了最基础的一层：

- `securities`
- `daily_bars`
- `ingestion_runs`
- `workspace_watchlist`
- `workspace_positions`
- `workspace_strategies`

这能支撑：

- A 股与指数基础日线入库
- 自选股与简单工作台状态保存
- 最基础的同步记录

但还不能完整支撑文档中的目标功能，主要缺口是：

- 没有正式的调度任务表与任务运行表
- 没有订单、成交、账户、组合快照持久化
- 没有回测运行结果与逐笔交易存储
- 没有策略定义与历史信号存储
- 没有风险事件表
- 监控页无法基于数据库完整追踪任务状态

因此本次设计把数据库扩成“市场数据 + 调度监控 + 策略回测 + 模拟交易 + 风险事件 + 研究注记”六个子域。

## 3. 后台应该抓取哪些数据

MVP 阶段建议抓取以下数据。

### 3.1 必抓

- A 股股票主数据
  - 代码、名称、交易所、上市日期、状态、手数、行业等
- 主要指数主数据
  - 上证指数、深证成指、创业板指、沪深 300、中证 500 等
- 日线行情
  - `open/high/low/close/volume/turnover`
- 日线衍生字段
  - `change_pct/change_amount/amplitude/turnover_rate`
- 同步运行日志
  - 哪个任务、何时开始、何时结束、是否成功、写入多少行、错误信息

### 3.2 应抓

- 策略定义
  - 策略标识、参数结构、状态、适用标的范围
- 策略信号
  - 某策略在某日对某标的给出的方向、置信度、理由
- 模拟交易账户数据
  - 订单、成交、每日账户快照
- 风险数据
  - 拒单、超限、告警、回撤事件
- 回测数据
  - 回测任务、参数、指标、净值曲线、逐笔交易

### 3.3 后续可抓

- 新闻与公告摘要
- 研报与 AI 研究笔记
- 板块/概念热度
- 公司财务指标
- 因子截面快照

## 4. 后台应该如何抓取数据

建议采用“双层抓取模型”。

### 4.1 层 1：基础市场数据抓取

职责：

- 从 AkShare 拉取 A 股股票与指数数据
- 清洗字段
- 标准化为统一 schema
- 入库 PostgreSQL

推荐流程：

```text
调度器 / 手动触发
  ->
任务登记到 scheduler_jobs / job_runs
  ->
调用具体抓取器
  ->
抓取股票列表 / 指数列表
  ->
按标的逐个拉取
  ->
写入 securities / daily_bars
  ->
写入 ingestion_runs
  ->
更新 job_runs 状态
```

### 4.2 层 2：派生数据生成

职责：

- 根据基础行情计算策略信号
- 计算账户快照与风险统计
- 生成回测结果
- 生成监控视图所需状态

这一层不直接依赖外部接口，而是依赖本地 PostgreSQL 的基础数据表。

## 5. 定时抓取设计

推荐使用 `APScheduler` 作为本地单机调度器。

### 5.1 建议任务

- `daily_a_share_sync`
  - 交易日收盘后增量同步股票日线
- `daily_index_sync`
  - 交易日收盘后增量同步指数日线
- `stale_data_check`
  - 检查关键标的、观察池与指数是否有缺失或过期
- `strategy_signal_refresh`
  - 根据最新日线重算策略信号
- `portfolio_snapshot_eod`
  - 盘后生成组合快照

### 5.2 建议时间

以 `Asia/Shanghai` 为准。

- 股票增量同步：交易日 `16:10`
- 指数增量同步：交易日 `16:15`
- 信号刷新：交易日 `16:25`
- 组合快照：交易日 `20:30`
- 启动补偿检查：应用启动后立即检查最近一次成功时间

### 5.3 调度器必须做的事情

- 启动时从 `scheduler_jobs` 读取任务定义
- 运行前写 `job_runs` 状态为 `running`
- 对每个标的写 `ingestion_runs`
- 成功后更新 `job_runs.status = success`
- 失败后记录 `error_message`
- 防止同一任务并发重复执行

## 6. 手动刷新设计

手动刷新不应该绕过调度和日志体系，而应走同一条“任务记录链路”。

### 6.1 手动刷新类型

- 刷新单个标的
  - 例如 `/api/stocks/{symbol}/sync`
- 刷新全部观察池
- 刷新核心指数
- 刷新策略信号

### 6.2 手动刷新流程

```text
用户点击刷新
  ->
API 创建一条 job_runs(trigger_type = manual)
  ->
调用具体同步服务
  ->
按标的写 ingestion_runs
  ->
成功后返回 rows_written / latest_trade_date
```

### 6.3 与定时任务的区别

- 定时任务：`trigger_type = scheduled`
- 手动刷新：`trigger_type = manual`
- 启动补偿：`trigger_type = startup`
- API 主动重试：`trigger_type = api`

这样监控页才能把“系统自动跑的”和“用户手动点的”明确区分开。

## 7. 表设计是否支撑目标功能

结论：当前表结构不完全支撑。

### 7.1 现有表结构能支撑的功能

- 行情日线存储
- 主数据存储
- 观察池与工作台基础状态
- 简单同步结果记录

### 7.2 当前不支撑或支撑不足的功能

- 监控中心无法准确回答“任务是什么时候由谁触发的”
- 交易页没有真实订单与成交来源
- 风险页没有拒单与风控事件历史
- 回测页没有历史回测记录与逐笔交易
- 策略页没有正式策略注册表与历史信号表
- 组合页没有每日账户快照，无法稳定画净值曲线

因此需要引入以下新增核心表。

## 8. 目标数据库分层

### 8.1 市场数据层

- `securities`
- `daily_bars`

### 8.2 调度与监控层

- `scheduler_jobs`
- `job_runs`
- `ingestion_runs`

### 8.3 策略层

- `strategy_definitions`
- `strategy_signals`
- `workspace_strategies`

### 8.4 交易与账户层

- `broker_accounts`
- `orders`
- `fills`
- `workspace_positions`
- `portfolio_snapshots`

### 8.5 回测层

- `backtest_runs`
- `backtest_trades`

### 8.6 风险与研究层

- `risk_events`
- `research_notes`

## 9. 关键表说明

## 9.1 `securities`

用途：

- 统一管理股票、指数等证券主数据

关键字段：

- `symbol`
- `exchange`
- `market`
- `asset_type`
- `listing_date`
- `metadata`

说明：

- `metadata` 保留行业、总股本、流通市值等来源差异较大的字段
- 这是所有行情、信号、订单、回测表的主维表

## 9.2 `daily_bars`

用途：

- 存放标准化日线行情

关键字段：

- `security_id`
- `trade_date`
- `open/high/low/close/volume`
- `turnover/amplitude/change_pct/change_amount/turnover_rate`
- `adjust_type`
- `source`

说明：

- 唯一键：`(security_id, trade_date, adjust_type)`
- 当前 MVP 以日线为核心，不在该表混入分钟线

## 9.3 `scheduler_jobs`

用途：

- 保存任务定义

示例任务：

- `daily_a_share_sync`
- `daily_index_sync`
- `stale_data_check`

关键字段：

- `job_name`
- `job_type`
- `cron_expr`
- `timezone`
- `enabled`
- `params`
- `last_status`

## 9.4 `job_runs`

用途：

- 保存任务每次运行记录

关键字段：

- `job_id`
- `trigger_type`
- `started_at/completed_at`
- `status`
- `rows_written`
- `error_message`

说明：

- 这是监控中心最核心的事实表

## 9.5 `ingestion_runs`

用途：

- 保存某次抓取任务里的单标的或单数据集写入结果

关键字段：

- `job_run_id`
- `provider`
- `dataset`
- `symbol`
- `security_id`
- `status`
- `rows_written`

说明：

- `job_runs` 是任务级
- `ingestion_runs` 是明细级

## 9.6 `strategy_definitions`

用途：

- 统一策略注册表

关键字段：

- `strategy_key`
- `name`
- `status`
- `params_schema`
- `default_params`
- `universe`

说明：

- 不应只靠 `workspace_strategies` 承担策略定义
- `workspace_strategies` 更适合作为 UI 排序和操作状态表

## 9.7 `strategy_signals`

用途：

- 存放策略在某日对某标的的最新信号

关键字段：

- `strategy_id`
- `symbol`
- `signal_date`
- `signal_side`
- `confidence`
- `reason`

## 9.8 `broker_accounts`

用途：

- 统一账户维度

MVP 建议至少有一个账户：

- `paper_main`

## 9.9 `orders`

用途：

- 存放下单请求与状态流转

关键字段：

- `client_order_id`
- `account_id`
- `strategy_id`
- `symbol`
- `side`
- `order_type`
- `requested_qty`
- `requested_price`
- `filled_qty`
- `avg_fill_price`
- `status`
- `risk_check_status`
- `rejection_reason`

说明：

- 交易页、组合页、风险页都会依赖这张表

## 9.10 `fills`

用途：

- 存放成交明细

说明：

- 一个 `order` 可以对应多条 `fills`
- 成交表是还原真实执行结果的唯一来源

## 9.11 `portfolio_snapshots`

用途：

- 保存每日账户资产快照

关键字段：

- `snapshot_date`
- `equity`
- `cash`
- `market_value`
- `gross_exposure`
- `net_exposure`
- `daily_pnl`
- `drawdown_pct`

说明：

- Dashboard 和 组合页的净值曲线应优先来自该表，而不是前端临时拼装

## 9.12 `backtest_runs`

用途：

- 保存一次回测任务的总体结果

关键字段：

- `strategy_id`
- `symbol_scope`
- `benchmark_symbol`
- `start_date/end_date`
- `params`
- `total_return`
- `annual_return`
- `sharpe`
- `max_drawdown`
- `win_rate`
- `turnover`
- `trade_count`
- `equity_curve`

## 9.13 `backtest_trades`

用途：

- 保存某次回测的逐笔交易

说明：

- 回测页的交易明细、阶段拆解、复盘都依赖这张表

## 9.14 `risk_events`

用途：

- 保存所有可见的风控事件

关键字段：

- `event_type`
- `severity`
- `rule_code`
- `message`
- `symbol`
- `order_id`
- `occurred_at`

典型事件：

- 超过单笔名义金额限制
- 超过单标的持仓上限
- 日内亏损超阈值
- 数据过期导致禁止下单

## 10. 建议抓取实现方案

建议拆成三个后台服务对象。

### 10.1 `MarketIngestionService`

职责：

- 同步股票主数据
- 同步股票日线
- 同步指数日线

写表：

- `securities`
- `daily_bars`
- `ingestion_runs`

### 10.2 `SchedulerService`

职责：

- 注册和触发本地任务
- 维护 `scheduler_jobs`
- 记录 `job_runs`

### 10.3 `StrategyRefreshService`

职责：

- 用本地行情重算信号
- 写入 `strategy_signals`

## 11. API 与数据库的对应关系

### 11.1 已有接口

- `POST /api/stocks/{symbol}/sync`
  - 未来应创建 `job_runs` + `ingestion_runs`
- `GET /api/stocks/{symbol}/bars`
  - 读取 `daily_bars`
- `GET /api/dashboard`
  - 未来应读取 `portfolio_snapshots`、`job_runs`、`risk_events`

### 11.2 未来建议接口

- `POST /api/monitor/jobs/{job_name}/run`
- `GET /api/monitor/job-runs`
- `GET /api/orders`
- `GET /api/fills`
- `POST /api/backtests`
- `GET /api/backtests/{run_id}`
- `GET /api/risk/events`

## 12. 数据保留与性能建议

- `daily_bars`
  - 永久保留
- `job_runs`
  - 至少保留 1 年
- `ingestion_runs`
  - 至少保留 180 天
- `fills` / `orders` / `portfolio_snapshots`
  - 建议永久保留
- `backtest_runs`
  - 建议永久保留

索引原则：

- 所有事实表都要有“业务主键 + 时间倒序索引”
- 监控类查询优先按 `status + started_at`
- 行情类查询优先按 `security_id + trade_date`

## 13. 当前落地情况

本次已经把 [src/ai_quant/data/schema.sql](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/schema.sql) 扩展为能够承接上述设计的结构，包括：

- 调度任务表
- 作业运行表
- 扩展版抓取明细表
- 策略定义与信号表
- 账户、订单、成交、组合快照表
- 回测运行与交易明细表
- 风险事件表
- 研究注记表

下一步真正实现时，建议按以下顺序推进：

1. 先实现 `scheduler_jobs + job_runs` 的实际写入
2. 再让 `POST /api/stocks/{symbol}/sync` 走统一手动任务链路
3. 然后补 `orders / fills / portfolio_snapshots`
4. 最后补 `backtest_runs / backtest_trades / strategy_signals`

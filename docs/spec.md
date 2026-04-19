# Personal AI Quant Platform Product Specification

## 1. Document Purpose

This document defines the stable product scope for the Personal AI Quant Platform. It is the primary reference for future coding, UI changes, and architecture decisions.

Priority of documents:

1. `spec.md`: product scope and feature decisions
2. `architecture.md`: technical implementation and system boundaries
3. `design.md`: UX, UI, layout, and visual rules

If future discussions conflict with this document set, these files should be updated first before major implementation changes are made.

## 2. Product Positioning

The product is a local-first personal quantitative trading platform for A-shares, centered on:

- scheduled market data ingestion
- PostgreSQL-based persistent storage
- research and watchlist management
- backtesting and strategy evaluation
- paper trading and risk controls
- monitoring, review, and AI-assisted summaries

This is not a retail brokerage clone and not a multi-tenant institutional OMS. It is a personal professional workbench for one operator.

## 3. Target User

Primary user:

- the project owner, an individual quantitative trader or researcher

Typical goals:

- regularly ingest A-share market data into a local database
- monitor watchlists, indices, holdings, and strategy signals
- validate strategy ideas through backtests
- run paper trading before any live execution
- review risk, logs, and strategy outcomes in one place

## 4. Product Goals

### 4.1 Must Achieve

- run locally on the user's machine
- connect to local PostgreSQL using `postgresql://liushihao@127.0.0.1:5432/ai_quant`
- schedule recurring market data sync jobs
- store securities master data, OHLCV bars, ingestion logs, workspace data, and strategy artifacts in PostgreSQL
- provide a unified UI for market monitoring, research, backtesting, trading, and risk
- default to paper trading mode

### 4.2 Should Achieve

- make every decision traceable: data source, signal reason, order result, risk outcome
- allow fast iteration from idea -> backtest -> paper execution -> review
- support AI as a research and review assistant, not as an uncontrolled execution agent

### 4.3 Explicit Non-Goals for MVP

- direct live trading by default
- multi-user permissions
- cloud-first deployment
- high-frequency or low-latency intraday execution
- portfolio accounting for tax filing

## 5. Product Principles

- Local first: all core workflows must work with local services and local data ownership.
- Data before decoration: pages exist to support research, decisions, execution, and review.
- Safety first: paper trading and risk checks are mandatory before any live expansion.
- A-share native: terminology, market conventions, and chart colors must match A-share expectations.
- Stable information architecture: top-level navigation should not drift casually between iterations.

## 6. Core Product Modules

The platform is organized into nine top-level modules.

### 6.1 Dashboard

Purpose:

- provide a daily command center view

Core content:

- total assets, cash, position ratio, daily PnL, cumulative PnL
- strategy status summary
- latest ingestion time
- latest alerts
- equity curve
- today's key positions and pending actions

### 6.2 Market

Purpose:

- monitor A-share market state and inspect securities

Core content:

- watchlist
- major indices: 上证指数, 深证成指, 创业板指, 中证500, 沪深300
- security search
- K-line chart, volume, basic indicators
- news, announcements, AI summary
- optional sector and concept board monitoring

### 6.3 Strategy

Purpose:

- manage strategy definitions and signal outputs

Core content:

- strategy registry
- strategy description and parameters
- strategy status: research, paper, paused, archived
- latest signal
- applicable universe
- signal explanation

### 6.4 Backtest

Purpose:

- evaluate strategy performance on historical data

Core content:

- backtest task configuration
- symbol universe or benchmark selection
- date range and parameter controls
- results with equity curve and drawdown
- metrics: annual return, Sharpe, max drawdown, win rate, turnover
- trade log and period breakdown

### 6.5 Portfolio

Purpose:

- manage account-level holdings and exposures

Core content:

- positions
- average cost
- unrealized and realized PnL
- exposure by symbol and sector
- portfolio history snapshots

### 6.6 Execution

Purpose:

- manage orders, fills, and broker integration

Core content:

- paper trading panel
- order entry
- order history
- fill history
- account cash and available buying power
- broker connection status

### 6.7 Risk

Purpose:

- make risk visible and enforceable

Core content:

- max order notional
- max single-position exposure
- daily loss threshold
- drawdown threshold
- symbol blacklist or restricted list
- risk events and rejection log

### 6.8 Monitor

Purpose:

- track the health of data and strategy operations

Core content:

- scheduler status
- last successful sync by source
- ingestion failures
- job logs
- stale data detection
- strategy run history

### 6.9 Settings

Purpose:

- centralize environment-level configuration

Core content:

- PostgreSQL DSN
- market and provider config
- schedule config
- paper/live mode switch
- default watchlists
- UI preferences

## 7. MVP Scope

The first stable version must include the following.

### 7.1 Data and Storage

- connect to PostgreSQL
- bootstrap database schema on startup or via script
- ingest A-share stock daily bars
- ingest key index daily bars
- persist securities, bars, ingestion runs, and workspace data
- expose APIs to query bars, search securities, and retrieve workspace state

### 7.2 Scheduling

- scheduled daily market data sync
- on-demand symbol sync from UI or API
- sync result logging
- basic retry/error capture

### 7.3 Research and Monitoring

- watchlist management
- market overview
- K-line chart with A-share color semantics: red up, green down
- security search
- strategy list and signal summary

### 7.4 Backtesting

- at least one working strategy example
- parameterized backtest endpoint
- performance summary and trade details

### 7.5 Execution and Risk

- paper trading only
- risk validation before order acceptance
- positions and order history
- visible risk limits in UI

## 8. Future Scope

These are desirable but not required for the first stable milestone.

- factor library and screening workspace
- sector and concept board heatmap
- intraday minute bars
- event calendar and earnings reminders
- AI-generated daily brief and post-market review
- multiple strategy portfolios
- live broker connectivity behind explicit safety gates
- mobile-friendly companion view

## 9. Functional Requirements

## 9.1 Market Data

- The system must support A-share securities and major indices.
- The system must store daily OHLCV bars in PostgreSQL.
- The system must record source, adjustment type, and ingestion metadata.
- The system should support full refresh and incremental sync.
- The UI should clearly show whether data is real or placeholder; production goal is to eliminate placeholder data from primary workflows.

## 9.2 Strategy Management

- The user must be able to view available strategies.
- Each strategy must have a name, description, parameters, status, and latest signal.
- Strategies must be linkable to watchlist items and backtests.

## 9.3 Backtest

- The user must be able to run a backtest for a symbol or defined universe.
- The result must include return metrics and a reproducible parameter set.
- Backtest outputs should be storable for later review.

## 9.4 Execution

- Orders must pass risk validation before acceptance.
- Paper broker executions must be recorded.
- The UI must show open orders, completed orders, and positions.

## 9.5 Risk

- The system must enforce order notional and position limits.
- The system should support configurable drawdown and daily loss guards.
- Every risk rejection must be logged with a reason.

## 9.6 Monitoring

- Every scheduled sync run must create an ingestion log.
- The user must be able to see the last run status and error message.
- The system should surface stale data and failed jobs prominently on the dashboard or monitor page.

## 10. Non-Functional Requirements

- local runtime first, simple startup
- PostgreSQL as the source of truth for structured market and workspace data
- API-first backend with a browser-based local UI
- clear Chinese-language UX for trading-facing surfaces
- predictable navigation and naming
- extensible Python package layout for future strategy and broker additions

## 11. Frontend Information Architecture

Stable top-level navigation:

- 总览
- 市场
- 策略
- 回测
- 组合
- 交易
- 风险
- 监控
- 设置

MVP navigation subset if needed:

- 总览
- 市场
- 策略
- 回测
- 交易
- 风险

## 12. Key Product Decisions

- The product is A-share first.
- Daily bars are the baseline data granularity for MVP.
- PostgreSQL is the canonical database.
- Paper trading is the default execution mode.
- UI language should be primarily Chinese for operator-facing workflows.
- K-line convention must follow A-share defaults: red means up, green means down.

## 13. Delivery Milestones

### Milestone 1: Stable Foundation

- finalize `spec.md`, `architecture.md`, `design.md`
- connect PostgreSQL reliably
- bootstrap schema
- implement scheduled daily sync
- support watchlist, market bars, and index overview

### Milestone 2: Research and Backtest

- improve strategy registry
- store backtest jobs and results
- add result comparison and history

### Milestone 3: Portfolio and Paper Execution

- persistent positions, orders, fills
- richer risk rules
- portfolio-level dashboard

### Milestone 4: Review and Intelligence

- daily review pages
- monitor center
- AI-generated summaries and anomaly explanations

## 14. Acceptance Standard

The platform is considered aligned with spec when:

- it runs locally against the configured PostgreSQL instance
- it can ingest and persist A-share daily data on a schedule
- it provides stable menu structure and page responsibilities
- it supports watchlist, market view, strategy summary, backtest, paper execution, and risk monitoring
- future UI and code work can be traced back to this specification without redefining the product every session

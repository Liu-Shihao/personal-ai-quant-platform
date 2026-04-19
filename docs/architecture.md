# Personal AI Quant Platform Architecture

## 1. Purpose

This document defines the target technical architecture for the Personal AI Quant Platform and maps the current repository toward that target.

## 2. Architectural Summary

The platform is a local-first Python application with:

- FastAPI as the control plane and local web server
- PostgreSQL as the primary persistent store
- scheduled ingestion jobs for market data
- modular services for data, strategy, backtest, execution, and risk
- a browser-based operator console for monitoring and control

## 3. System Context

External systems:

- AkShare or other market data providers
- local PostgreSQL instance at `postgresql://liushihao@127.0.0.1:5432/ai_quant`
- optional future broker APIs

Internal bounded contexts:

- API and UI
- market data ingestion
- market data query service
- strategy service
- backtest service
- execution service
- risk service
- monitoring and scheduler service

## 4. High-Level Architecture

```text
+-----------------------------+
|  Browser UI / Trade Desk    |
+-------------+---------------+
              |
              v
+-------------+---------------+
| FastAPI Control Plane        |
| routes + orchestration       |
+------+------+------+---------+
       |      |      |
       v      v      v
+------+  +---+---+  +---------+
|Data   |  |Strategy| |Execution|
|Query  |  |Backtest| |Risk     |
+---+---+  +---+----+ +----+----+
    |          |           |
    +-----+----+-----------+
          |
          v
+---------+------------------+
| PostgreSQL Source of Truth |
+---------+------------------+
          ^
          |
+---------+------------------+
| Scheduler + Ingestion Jobs |
+----------------------------+
```

## 5. Current Repository Mapping

Current main modules already present:

- [src/ai_quant/api/main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)
- [src/ai_quant/data](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data)
- [src/ai_quant/services/platform.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/platform.py)
- [src/ai_quant/backtest/engine.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/backtest/engine.py)
- [src/ai_quant/execution/paper_broker.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/execution/paper_broker.py)
- [src/ai_quant/risk/manager.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/risk/manager.py)

Current strengths:

- API shell exists
- PostgreSQL schema bootstrap exists
- A-share and index ingestion exists
- watchlist and workspace persistence exist
- paper trading and risk primitives exist

Current gaps against target architecture:

- no formal scheduler module yet
- no persistent orders/fills tables yet
- no backtest job/result persistence yet
- no monitor/alert domain yet
- placeholder market data path still exists for some flows
- service boundaries are still thin and partly demo-oriented

## 6. Target Runtime Topology

### 6.1 Single-User Local Deployment

Recommended local runtime:

- one FastAPI process
- one PostgreSQL instance
- one scheduler running in-process or as a companion process
- browser UI served by FastAPI static assets

### 6.2 Future-Friendly Expansion

The architecture should still allow later separation into:

- API server
- scheduler worker
- background job worker

without forcing a full redesign.

## 7. Core Layers

### 7.1 Presentation Layer

Responsibilities:

- static web UI
- page routing and view composition
- calling backend APIs
- rendering charts, tables, and risk states

Technology:

- current local static frontend under `src/ai_quant/api/static`

### 7.2 API Layer

Responsibilities:

- expose REST endpoints
- validate requests
- orchestrate application services
- return dashboard, workspace, bars, and job data

Primary entrypoint:

- [main.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/api/main.py)

### 7.3 Application Service Layer

Responsibilities:

- coordinate workflows across data, strategy, risk, and execution
- translate domain outputs into UI/API payloads

Current representative service:

- [platform.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/services/platform.py)

Recommended future split:

- `dashboard_service.py`
- `market_service.py`
- `strategy_service.py`
- `backtest_service.py`
- `execution_service.py`
- `risk_service.py`
- `monitor_service.py`

### 7.4 Domain Layer

Responsibilities:

- domain models and policy rules
- signals, orders, positions, risk checks, backtest result types

Current entrypoint:

- [domain.py](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/domain.py)

### 7.5 Infrastructure Layer

Responsibilities:

- PostgreSQL access
- provider adapters
- market data ingestion
- snapshot loaders
- scheduler integration

## 8. Data Flow Architecture

## 8.1 Ingestion Flow

```text
Scheduler Trigger
    ->
Provider Client (AkShare)
    ->
Ingestion Service
    ->
Repository / Store
    ->
PostgreSQL tables
    ->
Ingestion run log
```

Expected behavior:

- run daily after market close
- support manual sync from API/UI
- write both data rows and job status
- handle partial failure at symbol level

## 8.2 Research and Display Flow

```text
Browser UI
    ->
FastAPI endpoint
    ->
MarketDataService / WorkspaceRepository
    ->
PostgreSQL
    ->
response payload
    ->
chart / table rendering
```

## 8.3 Strategy and Backtest Flow

```text
User input
    ->
Backtest API
    ->
Strategy instance
    ->
Historical bars
    ->
Backtest engine
    ->
metrics + trades + curve
    ->
optional persistence
```

## 8.4 Execution Flow

```text
Order request
    ->
Risk validation
    ->
Paper broker
    ->
order/fill result
    ->
positions update
    ->
UI and logs
```

## 9. Scheduling Architecture

Scheduling is a required capability for this product.

Recommended MVP implementation:

- add a scheduler module using APScheduler or a similar lightweight local scheduler
- create recurring jobs for:
  - daily A-share sync
  - daily index sync
  - stale data check
  - optional end-of-day snapshot generation

Recommended schedule baseline:

- trading day evening full incremental sync
- startup catch-up sync if last successful run is stale

Scheduler responsibilities:

- register jobs
- prevent duplicate concurrent runs
- record run start and completion status
- expose latest job status to monitor UI

## 10. Database Architecture

PostgreSQL is the system of record.

### 10.1 Existing Tables

Already defined in [schema.sql](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/schema.sql):

- `securities`
- `daily_bars`
- `ingestion_runs`
- `workspace_watchlist`
- `workspace_positions`
- `workspace_strategies`

### 10.2 Required Additional Tables

The following tables should be added as the product evolves.

- `orders`
  - order request, status, timestamps, broker reference
- `fills`
  - execution details per order
- `portfolio_snapshots`
  - daily account equity, cash, exposure, drawdown
- `backtest_runs`
  - parameters, status, metrics summary
- `backtest_trades`
  - trade-by-trade records for a run
- `risk_events`
  - rejections, warnings, breaches
- `job_runs`
  - generalized scheduler run records beyond ingestion
- `news_items` or `research_notes`
  - optional later-stage AI and news enrichment

### 10.3 Data Ownership Rules

- `securities` and `daily_bars` are canonical market history tables.
- `workspace_*` tables store operator state and UI configuration.
- execution and backtest results must be persisted to dedicated tables, not mixed into workspace tables.
- logs should be queryable from SQL for the monitor UI.

## 11. API Architecture

The backend should stay API-first even when the UI is local.

### 11.1 Current Core Endpoints

- `GET /healthz`
- `GET /strategies`
- `GET /api/dashboard`
- `GET /api/workspace`
- `GET /api/securities/search`
- `POST /api/watchlist`
- `DELETE /api/watchlist/{symbol}`
- `POST /api/stocks/{symbol}/sync`
- `GET /api/stocks/{symbol}/bars`
- `GET /api/market-overview`
- `GET /backtest/{symbol}`

### 11.2 Target Endpoint Groups

- `/api/dashboard/*`
- `/api/market/*`
- `/api/strategies/*`
- `/api/backtests/*`
- `/api/portfolio/*`
- `/api/orders/*`
- `/api/risk/*`
- `/api/monitor/*`
- `/api/settings/*`

Recommended direction:

- move from flat endpoints toward grouped resources
- keep response models explicit
- reduce demo payload generation in controller code

## 12. Frontend Architecture

Frontend should follow the product modules in `spec.md`.

Stable route/page model:

- dashboard
- market
- strategy
- backtest
- portfolio
- execution
- risk
- monitor
- settings

Recommended UI composition pattern:

- shell layout
- left navigation
- top context bar
- page-specific workspace
- bottom or side detail panes only where useful

## 13. Security and Safety

Even as a personal platform, the following safety rules apply.

- paper trading is the default mode
- any future live trading must require explicit configuration
- risk checks happen before order acceptance
- provider and broker credentials stay in environment variables
- no automatic live order submission from AI-generated text alone

## 14. Observability

Minimum observability requirements:

- structured application logs
- ingestion run records
- scheduler run records
- API health endpoint
- visible latest sync timestamp
- visible failed jobs and stale data warnings

## 15. Recommended Near-Term Refactor Plan

### Phase 1: Stabilize Core

- keep current package structure
- document existing modules
- add scheduler module
- remove primary-path dependence on placeholder bars

### Phase 2: Separate Services

- split `PlatformService` into domain-focused services
- add repository classes for orders, backtests, and risk events
- make API routes resource-oriented

### Phase 3: Productionize Personal Workflow

- add monitor center
- persist backtest and execution artifacts
- add daily portfolio snapshots and review workflows

## 16. Architecture Decision Summary

- FastAPI remains the local control plane.
- PostgreSQL remains the canonical data store.
- scheduled ingestion is a first-class subsystem, not a script-only convenience.
- paper execution and risk controls are part of the base architecture.
- the UI is a professional operator console, not a generic marketing dashboard.

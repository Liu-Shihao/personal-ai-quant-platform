# Personal AI Quant Platform

A personal-first AI-assisted quantitative trading platform scaffold focused on research, backtesting, paper trading, and risk controls.

## Setup

```bash
conda create -n ai-quant python=3.11
conda activate ai-quant
pip install -e '.[dev]'
cp .env.example .env
```

```commandline
conda activate ai-quant
python -m uvicorn ai_quant.api.main:app --reload

```

## What this project includes

- `FastAPI` control plane for health checks, strategy listing, and run orchestration
- Modular Python package for data access, signals, backtesting, execution, and risk
- Opinionated project layout that keeps AI in the research loop instead of direct discretionary trading
- Local-first development setup with `uvicorn` and environment-based configuration
- Change history recorded in [CHANGELOG.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/CHANGELOG.md)

## Suggested development path

1. Connect historical market data in `src/ai_quant/data`
2. Build and validate strategies in `src/ai_quant/strategies`
3. Expand the portfolio simulator in `src/ai_quant/backtest`
4. Wire broker paper trading in `src/ai_quant/execution`
5. Add monitoring, alerts, and experiment tracking

## Quick start

```bash
python -m uvicorn ai_quant.api.main:app --reload
```

Then open:

- UI dashboard: `http://127.0.0.1:8000/`
- API docs: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/healthz`

## PostgreSQL schema for A-shares

The A-share ingestion pipeline stores three core entities:

- `securities`: stock master data such as symbol, exchange, name, listing date, and extra JSON metadata
- `daily_bars`: OHLCV daily bars with turnover, amplitude, change metrics, and raw source payload
- `ingestion_runs`: sync bookkeeping for provider runs and row counts

The SQL schema lives in [src/ai_quant/data/schema.sql](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/src/ai_quant/data/schema.sql).

## Example: ingest 中国卫星 (600118)

This project now includes an A-share ingestion service based on AkShare and PostgreSQL.

1. Create the database:

```bash
createdb ai_quant
```

2. Update `.env` if needed:

```bash
POSTGRES_DSN=postgresql://localhost:5432/ai_quant
MARKET=CN_A
STOCK_DATA_PROVIDER=akshare
```

3. Run the sync script for 中国卫星 (`600118`):

```bash
python scripts/sync_china_satellite.py

env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy python scripts/sync_china_satellite.py
```

That script will:

- bootstrap the PostgreSQL schema
- fetch A-share spot data and daily history from AkShare
- upsert security master data for `600118`
- store daily bars into `daily_bars`

After sync, the built-in `MarketDataService` will read CN A-share OHLCV from PostgreSQL. If no real bars are available, the stock bars API returns no data instead of synthetic candles.

## Example: ingest all A-shares

You can also bulk sync the full A-share universe into PostgreSQL:

```bash
python scripts/sync_all_a_shares.py --start-date 20240101 --end-date 20260418
```

If your environment has proxy variables and upstream data requests fail, run:

```bash
python scripts/sync_all_a_shares.py --disable-proxy
```

Recommended first dry run:

```bash
python scripts/sync_all_a_shares.py --limit 20

python scripts/sync_all_a_shares.py --disable-proxy --start-date 20240101 --end-date 20260418
```

Useful options:

- `--limit 100`: only sync the first 100 stocks
- `--market-prefix 60`: only sync Shanghai main-board style codes
- `--sleep 0.5`: slow down requests to reduce upstream pressure

The bulk sync script now skips symbols that already have daily bars up to the requested `--end-date`.

## Architecture

```text
               +------------------------+
               |  Dashboard / Notebook  |
               +-----------+------------+
                           |
                           v
     +---------------------+---------------------+
     |          FastAPI Control Plane            |
     +-------+---------------+-------------------+
             |               | 
             v               v
   +---------+--------+   +--+------------------+
   | Research / AI    |   | Strategy Registry   |
   | NLP / Factor Lab |   | and Run Orchestrator|
   +---------+--------+   +--+------------------+
             |               |
             v               v
   +---------+--------+   +--+------------------+
   | Data Layer       |   | Backtest Engine     |
   | Parquet / DB     |   | Portfolio Simulator |
   +---------+--------+   +--+------------------+
             |               |
             +-------+-------+
                     |
                     v
            +--------+---------+
            | Risk + Execution |
            | Paper / Live API |
            +------------------+
```

## Notes

- This scaffold intentionally defaults to paper trading mode.
- AI should enrich research, signals, and post-trade review rather than bypass risk rules.
- Production use requires exchange, broker, compliance, and tax review for your jurisdiction.

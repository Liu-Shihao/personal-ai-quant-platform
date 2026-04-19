from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from ai_quant.config import settings
from ai_quant.data.a_share_repository import AShareRepository
from ai_quant.data.backtest_repository import BacktestRepository
from ai_quant.data.bootstrap import bootstrap_schema
from ai_quant.data.execution_repository import ExecutionRepository
from ai_quant.data.job_repository import JobRepository
from ai_quant.data.market_data import MarketDataService
from ai_quant.data.postgres import PostgresStore
from ai_quant.data.research_repository import ResearchRepository
from ai_quant.data.snapshots import load_market_overview_snapshot
from ai_quant.data.risk_repository import RiskRepository
from ai_quant.data.workspace_repository import workspace_repository
from ai_quant.execution.paper_broker import PaperBroker
from ai_quant.risk.manager import RiskManager
from ai_quant.services.execution import ExecutionService
from ai_quant.services.backtest import BacktestService
from ai_quant.services.platform import PlatformService
from ai_quant.services.research import ResearchService
from ai_quant.services.scheduler import LocalSchedulerService
from ai_quant.services.strategy import StrategyService
from ai_quant.services.sync import SyncService
from ai_quant.data.strategy_repository import StrategyRepository

store = PostgresStore(settings.postgres_dsn) if settings.postgres_dsn else None
job_repository = JobRepository(store=store) if store else None
sync_service = (
    SyncService(
        store=store,
        repository=AShareRepository(store=store),
        job_repository=job_repository,
    )
    if store and job_repository
    else None
)
local_scheduler = LocalSchedulerService(sync_service=sync_service) if sync_service else None
strategy_service = (
    StrategyService(
        store=store,
        data_service=MarketDataService(),
        strategy_repository=StrategyRepository(store=store),
        security_repository=AShareRepository(store=store),
    )
    if store
    else None
)
backtest_service = (
    BacktestService(
        store=store,
        data_service=MarketDataService(),
        backtest_repository=BacktestRepository(store=store),
        strategy_repository=StrategyRepository(store=store),
        security_repository=AShareRepository(store=store),
    )
    if store
    else None
)
execution_service = (
    ExecutionService(
        store=store,
        repository=ExecutionRepository(store=store),
        security_repository=AShareRepository(store=store),
        strategy_repository=StrategyRepository(store=store),
        risk_repository=RiskRepository(store=store),
        data_service=MarketDataService(),
        risk_manager=RiskManager(),
        paper_broker=PaperBroker(),
    )
    if store
    else None
)
research_service = (
    ResearchService(
        store=store,
        repository=ResearchRepository(store=store),
        security_repository=AShareRepository(store=store),
    )
    if store
    else None
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    if sync_service is not None and local_scheduler is not None:
        try:
            local_scheduler.start()
        except Exception:
            pass
    yield
    if local_scheduler is not None:
        local_scheduler.shutdown()


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
static_dir = Path(__file__).resolve().parent / "static"
app.mount("/static", StaticFiles(directory=static_dir), name="static")

platform_service = PlatformService(
    data_service=MarketDataService(),
    risk_manager=RiskManager(),
    paper_broker=PaperBroker(),
)


class PaperTradeRequest(BaseModel):
    symbol: str = Field(..., min_length=1)
    quantity: float = Field(default=1.0, gt=0)


class ManualTradeRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=16)
    side: str = Field(..., min_length=3, max_length=4)
    quantity: float = Field(default=1.0, gt=0)


class AccountProfileRequest(BaseModel):
    total_assets: float = Field(..., gt=0)
    available_cash: float = Field(..., ge=0)
    market_value: float = Field(default=0.0, ge=0)


class WatchlistItemRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=16)
    name: str | None = Field(default=None, max_length=128)
    exchange: str | None = Field(default=None, max_length=16)
    strategy: str = Field(default="新加入观察", max_length=128)


class BacktestRunRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=16)
    strategy_key: str = Field(default="moving_average_cross", min_length=1, max_length=64)
    run_name: str | None = Field(default=None, max_length=128)
    lookback_days: int = Field(default=120, ge=30, le=1000)


class ResearchNoteRequest(BaseModel):
    symbol: str | None = Field(default=None, max_length=16)
    title: str = Field(..., min_length=1, max_length=255)
    note_type: str = Field(default="manual", min_length=1, max_length=32)
    source: str = Field(default="user", min_length=1, max_length=64)
    content: str = Field(..., min_length=1)
    summary: str | None = Field(default=None)
    tags: list[str] = Field(default_factory=list)


@app.get("/")
def frontend() -> FileResponse:
    return FileResponse(static_dir / "index.html")


@app.get("/healthz")
def healthz() -> dict:
    return {
        "status": "ok",
        "app": settings.app_name,
        "env": settings.app_env,
        "market": settings.market,
        "paper_trading": settings.paper_trading,
    }


@app.get("/strategies")
def strategies() -> dict:
    if strategy_service is None:
        return {"items": platform_service.available_strategies()}
    try:
        return {"items": [item["strategy_key"] for item in strategy_service.strategy_catalog()]}
    except Exception:
        return {"items": platform_service.available_strategies()}


@app.get("/api/strategies")
def strategy_catalog() -> dict:
    if strategy_service is None:
        return {"items": []}
    try:
        return {"items": strategy_service.strategy_catalog()}
    except Exception as exc:
        return {"items": [], "reason": str(exc)}


@app.post("/api/strategies/refresh-signals")
def refresh_strategy_signals() -> dict:
    if strategy_service is None:
        return {"started": False, "reason": "postgres not configured"}
    try:
        return {"started": True, "result": strategy_service.refresh_watchlist_signals()}
    except Exception as exc:
        return {"started": False, "reason": str(exc)}


@app.get("/api/dashboard")
def dashboard() -> dict:
    return platform_service.dashboard_snapshot()


@app.get("/api/backtests")
def list_backtests(limit: int = 20) -> dict:
    if backtest_service is None:
        return {"items": []}
    try:
        return {"items": backtest_service.list_runs(limit=limit)}
    except Exception as exc:
        return {"items": [], "reason": str(exc)}


@app.post("/api/backtests")
def create_backtest(request: BacktestRunRequest) -> dict:
    if backtest_service is None:
        return {"created": False, "reason": "postgres not configured"}
    try:
        return backtest_service.run_and_persist(
            symbol=request.symbol.upper(),
            strategy_key=request.strategy_key,
            run_name=request.run_name,
            lookback_days=request.lookback_days,
        )
    except Exception as exc:
        return {"created": False, "reason": str(exc)}


@app.get("/api/backtests/{backtest_run_id}")
def get_backtest_detail(backtest_run_id: int) -> dict:
    if backtest_service is None:
        raise HTTPException(status_code=404, detail="backtest service unavailable")
    detail = backtest_service.get_run_detail(backtest_run_id)
    if detail is None:
        raise HTTPException(status_code=404, detail=f"backtest run {backtest_run_id} not found")
    return detail


@app.get("/api/workspace")
def workspace() -> dict:
    return workspace_repository.load_workspace()


@app.post("/api/workspace/account-profile")
def update_account_profile(request: AccountProfileRequest) -> dict:
    if request.available_cash + request.market_value > request.total_assets + 0.01:
        raise HTTPException(status_code=400, detail="available cash + market value cannot exceed total assets")
    profile = workspace_repository.update_account_profile(
        total_assets=request.total_assets,
        available_cash=request.available_cash,
        market_value=request.market_value,
    )
    return {"updated": True, "account_profile": profile}


@app.get("/api/research-notes")
def list_research_notes(symbol: str | None = None, limit: int = 50) -> dict:
    if research_service is None:
        return {"items": []}
    try:
        return {"items": research_service.list_notes(symbol=symbol, limit=limit)}
    except Exception as exc:
        return {"items": [], "reason": str(exc)}


@app.post("/api/research-notes")
def create_research_note(request: ResearchNoteRequest) -> dict:
    if research_service is None:
        return {"created": False, "reason": "postgres not configured"}
    try:
        result = research_service.create_note(
            symbol=request.symbol,
            title=request.title,
            note_type=request.note_type,
            source=request.source,
            content=request.content,
            summary=request.summary,
            tags=request.tags,
        )
        return {"created": True, "item": result}
    except Exception as exc:
        return {"created": False, "reason": str(exc)}


@app.get("/api/settings")
def app_settings() -> dict:
    scheduler_state = local_scheduler.status_snapshot() if local_scheduler else {"running": False, "timezone": settings.app_timezone, "jobs": [], "reason": "scheduler unavailable"}
    workspace = workspace_repository.load_workspace()
    return {
        "app_name": settings.app_name,
        "app_env": settings.app_env,
        "app_host": settings.app_host,
        "app_port": settings.app_port,
        "app_timezone": settings.app_timezone,
        "market": settings.market,
        "stock_data_provider": settings.stock_data_provider,
        "postgres_dsn": settings.postgres_dsn,
        "paper_trading": settings.paper_trading,
        "broker_provider": settings.broker_provider,
        "startup_sync_if_stale": settings.startup_sync_if_stale,
        "stale_after_days": settings.stale_after_days,
        "default_watchlist_size": len(workspace.get("watchlist", [])),
        "account_profile": workspace.get("account_profile"),
        "scheduler": scheduler_state,
    }


@app.get("/api/orders")
def list_orders(limit: int = 50) -> dict:
    if execution_service is None:
        return {"items": []}
    try:
        return {"items": execution_service.list_orders(limit=limit)}
    except Exception as exc:
        return {"items": [], "reason": str(exc)}


@app.post("/api/orders")
def create_order(request: ManualTradeRequest) -> dict:
    if execution_service is None:
        return {"accepted": False, "reason": "execution service unavailable"}
    result = execution_service.manual_trade(
        symbol=request.symbol.upper(),
        quantity=request.quantity,
        side=request.side.upper(),
    )
    if not result.get("accepted", True):
        raise HTTPException(status_code=400, detail=result["reason"])
    return result


@app.get("/api/fills")
def list_fills(limit: int = 50) -> dict:
    if execution_service is None:
        return {"items": []}
    try:
        return {"items": execution_service.list_fills(limit=limit)}
    except Exception as exc:
        return {"items": [], "reason": str(exc)}


@app.get("/api/portfolio/snapshots")
def list_portfolio_snapshots(limit: int = 30) -> dict:
    if execution_service is None:
        return {"items": []}
    try:
        return {"items": execution_service.list_portfolio_snapshots(limit=limit)}
    except Exception as exc:
        return {"items": [], "reason": str(exc)}


@app.get("/api/risk/events")
def list_risk_events(limit: int = 50) -> dict:
    if execution_service is None:
        return {"items": []}
    try:
        return {"items": execution_service.list_risk_events(limit=limit)}
    except Exception as exc:
        return {"items": [], "reason": str(exc)}


@app.get("/api/securities/search")
def search_securities(q: str, limit: int = 8) -> dict:
    return {"items": workspace_repository.search_securities(q, limit=limit)}


def _looks_like_security_symbol(value: str) -> bool:
    normalized = value.upper()
    return normalized.isdigit() or (normalized.startswith(("SH", "SZ")) and len(normalized) == 8)


def _resolve_security_input(symbol: str, name: str | None) -> tuple[str, str | None, str | None]:
    query = (name or symbol).strip()
    if not query:
        return symbol.upper(), name, None

    candidates = workspace_repository.search_securities(query, limit=8)
    if not candidates:
        return symbol.upper(), name, None

    normalized_symbol = symbol.upper()
    normalized_query = query.upper()
    exact = next(
        (
            item
            for item in candidates
            if item["symbol"].upper() == normalized_symbol
            or item["symbol"].upper() == normalized_query
            or item["name"].strip() == query
            or item["name"].strip().upper() == normalized_query
        ),
        None,
    )
    picked = exact or (candidates[0] if len(candidates) == 1 or not _looks_like_security_symbol(symbol) else None)
    if not picked:
        return symbol.upper(), name, None
    return picked["symbol"].upper(), picked["name"], picked.get("exchange")


@app.post("/api/watchlist")
def add_watchlist_item(request: WatchlistItemRequest) -> dict:
    symbol = request.symbol.upper()
    name = request.name
    exchange = request.exchange

    if not _looks_like_security_symbol(symbol):
        symbol, resolved_name, resolved_exchange = _resolve_security_input(symbol, name)
        name = resolved_name or name
        exchange = resolved_exchange or exchange

    exchange = exchange or ("SSE" if symbol.startswith(("6", "0", "SH", "SZ")) else "NASDAQ")
    item = workspace_repository.add_watchlist(
        symbol=symbol,
        name=name or symbol,
        exchange=exchange,
        strategy=request.strategy,
    )
    return {"item": item}


@app.post("/api/watchlist/sync")
def sync_watchlist(lookback_days: int = 400) -> dict:
    if sync_service is None:
        return {"started": False, "reason": "postgres not configured"}
    try:
        return {
            "started": True,
            "result": sync_service.sync_watchlist(
                trigger_type="manual",
                requested_by="api",
                lookback_days=lookback_days,
            ),
        }
    except Exception as exc:
        return {"started": False, "reason": str(exc)}


@app.delete("/api/watchlist/{symbol}")
def delete_watchlist_item(symbol: str) -> dict:
    workspace_repository.delete_watchlist(symbol)
    return {"deleted": symbol.upper()}


@app.post("/api/stocks/{symbol}/sync")
def sync_stock_data(symbol: str, lookback_days: int = 400) -> dict:
    if sync_service is None:
        return {"symbol": symbol.upper(), "synced": False, "reason": "postgres not configured"}
    return sync_service.sync_symbol(symbol, lookback_days=lookback_days, trigger_type="manual", requested_by="api")


@app.get("/api/stocks/{symbol}/bars")
def stock_bars(symbol: str, limit: int = 120) -> dict:
    frame = platform_service.data_service.load_ohlcv(
        symbol.upper(),
        lookback_days=limit,
        allow_placeholder=False,
    )
    if frame.empty:
        raise HTTPException(status_code=404, detail=f"no bars found for {symbol.upper()}")

    frame = frame.reset_index().rename(columns={"index": "timestamp"})
    bars = []
    for row in frame.to_dict(orient="records"):
        timestamp = row["timestamp"]
        bars.append(
            {
                "timestamp": timestamp.isoformat() if hasattr(timestamp, "isoformat") else str(timestamp),
                "open": float(row["open"]),
                "high": float(row["high"]),
                "low": float(row["low"]),
                "close": float(row["close"]),
                "volume": int(row["volume"]),
            }
        )

    latest = bars[-1]
    previous = bars[-2] if len(bars) > 1 else latest
    change_pct = ((latest["close"] / previous["close"]) - 1) * 100 if previous["close"] else 0.0

    return {
        "symbol": symbol.upper(),
        "currency": "CNY" if (symbol.upper().isdigit() or symbol.upper().startswith(("SH", "SZ")) or settings.market == "CN_A") else "USD",
        "bars": bars,
        "summary": {
            "latest_close": latest["close"],
            "change_pct": round(change_pct, 2),
            "latest_volume": latest["volume"],
            "range_high": max(item["high"] for item in bars),
            "range_low": min(item["low"] for item in bars),
        },
    }


@app.get("/api/stocks/{symbol}/intraday")
def stock_intraday(symbol: str, period: str = "1", limit: int = 240) -> dict:
    frame = platform_service.data_service.load_intraday(symbol.upper(), period=period, allow_placeholder=False)
    if frame.empty:
        raise HTTPException(status_code=404, detail=f"no intraday bars found for {symbol.upper()}")

    frame = frame.tail(limit).reset_index().rename(columns={"index": "timestamp"})
    bars = []
    for row in frame.to_dict(orient="records"):
        timestamp = row["timestamp"]
        bars.append(
            {
                "timestamp": timestamp.isoformat() if hasattr(timestamp, "isoformat") else str(timestamp),
                "open": float(row["open"]),
                "high": float(row["high"]),
                "low": float(row["low"]),
                "close": float(row["close"]),
                "volume": int(row.get("volume", 0)),
            }
        )
    return {"symbol": symbol.upper(), "period": period, "bars": bars}


@app.get("/api/market-overview")
def market_overview() -> dict:
    snapshot = load_market_overview_snapshot()
    if snapshot.get("items"):
        return snapshot

    mapping = [
        ("SH000001", "上证指数"),
        ("SZ399001", "深证成指"),
        ("SZ399006", "创业板指"),
        ("SH000300", "沪深300"),
        ("SH000905", "中证500"),
    ]
    items = []
    for symbol, label in mapping:
        frame = platform_service.data_service.load_ohlcv(symbol, lookback_days=3)
        if frame.empty:
            continue
        latest = frame.iloc[-1]
        previous = frame.iloc[-2] if len(frame) > 1 else latest
        change_pct = ((float(latest["close"]) / float(previous["close"])) - 1) * 100 if float(previous["close"]) else 0.0
        items.append(
            {
                "symbol": symbol,
                "label": label,
                "close": round(float(latest["close"]), 3),
                "change_pct": round(change_pct, 2),
            }
        )
    return {"items": items}


@app.get("/api/monitor/jobs")
def monitor_jobs() -> dict:
    if job_repository is None:
        return {"items": [], "scheduler_running": False}
    try:
        bootstrap_schema(store)
        scheduler_state = local_scheduler.status_snapshot() if local_scheduler else {"running": False, "jobs": [], "reason": None, "timezone": settings.app_timezone}
        return {
            "items": job_repository.list_jobs(),
            "scheduler_running": bool(local_scheduler and local_scheduler.running),
            "scheduler": scheduler_state,
        }
    except Exception as exc:
        return {"items": [], "scheduler_running": False, "reason": str(exc)}


@app.get("/api/monitor/job-runs")
def monitor_job_runs(limit: int = 20) -> dict:
    if job_repository is None:
        return {"items": []}
    try:
        bootstrap_schema(store)
        return {"items": job_repository.list_job_runs(limit=limit)}
    except Exception as exc:
        return {"items": [], "reason": str(exc)}


@app.get("/api/monitor/stale-data")
def monitor_stale_data(stale_after_days: int = 3) -> dict:
    if sync_service is None:
        return {"checked_at": None, "items": []}
    try:
        bootstrap_schema(store)
        return sync_service.stale_data_report(stale_after_days=stale_after_days)
    except Exception as exc:
        return {"checked_at": None, "items": [], "reason": str(exc)}


@app.post("/api/monitor/jobs/{job_name}/run")
def run_monitor_job(job_name: str) -> dict:
    if sync_service is None:
        return {"job_name": job_name, "started": False, "reason": "postgres not configured"}
    try:
        bootstrap_schema(store)
        if job_name == "daily_index_sync":
            result = sync_service.sync_core_indices(trigger_type="manual", requested_by="api")
        elif job_name == "daily_a_share_watchlist_sync":
            result = sync_service.sync_watchlist(trigger_type="manual", requested_by="api")
        elif job_name == "stale_data_check":
            result = sync_service.stale_data_report()
        else:
            return {"job_name": job_name, "started": False, "reason": "unknown job"}
        return {"job_name": job_name, "started": True, "result": result}
    except Exception as exc:
        return {"job_name": job_name, "started": False, "reason": str(exc)}


@app.get("/api/monitor/scheduler")
def monitor_scheduler() -> dict:
    if local_scheduler is None:
        return {"running": False, "timezone": settings.app_timezone, "reason": "scheduler unavailable", "jobs": []}
    return local_scheduler.status_snapshot()


@app.get("/backtest/{symbol}")
def backtest(symbol: str) -> dict:
    if backtest_service is None:
        return platform_service.run_backtest(symbol.upper())
    result = backtest_service.run_and_persist(symbol=symbol.upper())
    if not result.get("created"):
        return result
    return backtest_service.get_run_detail(result["backtest_run_id"]) or result


@app.post("/paper-trade")
def paper_trade(request: PaperTradeRequest) -> dict:
    if execution_service is not None:
        result = execution_service.paper_trade(symbol=request.symbol.upper(), quantity=request.quantity)
    else:
        result = platform_service.paper_trade(request.symbol.upper(), request.quantity)
    if not result.get("accepted", True):
        raise HTTPException(status_code=400, detail=result["reason"])
    return result

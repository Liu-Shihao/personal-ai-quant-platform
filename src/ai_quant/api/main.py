from __future__ import annotations

from datetime import datetime, timedelta
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from ai_quant.config import settings
from ai_quant.data.a_share_ingestion import AShareIngestionService
from ai_quant.data.a_share_repository import AShareRepository
from ai_quant.data.akshare_client import AkshareAStockClient
from ai_quant.data.bootstrap import bootstrap_schema
from ai_quant.data.index_ingestion import IndexIngestionService
from ai_quant.data.market_data import MarketDataService
from ai_quant.data.postgres import PostgresStore
from ai_quant.data.snapshots import load_market_overview_snapshot
from ai_quant.data.workspace_repository import workspace_repository
from ai_quant.execution.paper_broker import PaperBroker
from ai_quant.risk.manager import RiskManager
from ai_quant.services.platform import PlatformService

app = FastAPI(title=settings.app_name, version="0.1.0")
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


class WatchlistItemRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=16)
    name: str | None = Field(default=None, max_length=128)
    exchange: str | None = Field(default=None, max_length=16)
    strategy: str = Field(default="新加入观察", max_length=128)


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
    return {"items": platform_service.available_strategies()}


@app.get("/api/dashboard")
def dashboard() -> dict:
    return platform_service.dashboard_snapshot()


@app.get("/api/workspace")
def workspace() -> dict:
    return workspace_repository.load_workspace()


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


@app.delete("/api/watchlist/{symbol}")
def delete_watchlist_item(symbol: str) -> dict:
    workspace_repository.delete_watchlist(symbol)
    return {"deleted": symbol.upper()}


@app.post("/api/stocks/{symbol}/sync")
def sync_stock_data(symbol: str, lookback_days: int = 400) -> dict:
    normalized = symbol.upper()
    end = datetime.utcnow().date()
    start = end - timedelta(days=lookback_days)

    if not settings.postgres_dsn:
        return {"symbol": normalized, "synced": False, "reason": "postgres not configured"}

    try:
        store = PostgresStore(settings.postgres_dsn)
        bootstrap_schema(store)
        repository = AShareRepository(store=store)
        if normalized.startswith(("SH", "SZ")) and len(normalized) == 8:
            result = IndexIngestionService(repository=repository).sync_index(
                normalized,
                start_date=start.strftime("%Y%m%d"),
                end_date=end.strftime("%Y%m%d"),
            )
            if result["rows_written"] <= 0:
                return {"symbol": normalized, "synced": False, "reason": "no bars written", "rows_written": 0}
            return {"symbol": normalized, "synced": True, "rows_written": result["rows_written"], "source": "akshare-index"}

        if normalized.isdigit():
            result = AShareIngestionService(
                client=AkshareAStockClient(),
                repository=repository,
            ).sync_symbol(
                symbol=normalized,
                start_date=start.strftime("%Y%m%d"),
                end_date=end.strftime("%Y%m%d"),
            )
            if result["rows_written"] <= 0:
                return {"symbol": normalized, "synced": False, "reason": "no bars written", "rows_written": 0}
            return {"symbol": normalized, "synced": True, "rows_written": result["rows_written"], "source": "akshare-a-share"}
    except Exception as exc:
        return {"symbol": normalized, "synced": False, "reason": str(exc)}

    return {"symbol": normalized, "synced": False, "reason": "sync unsupported for this symbol"}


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


@app.get("/api/market-overview")
def market_overview() -> dict:
    snapshot = load_market_overview_snapshot()
    if snapshot.get("items"):
        return snapshot

    mapping = [
        ("SH000001", "上证指数"),
        ("SZ399001", "深证成指"),
        ("SZ399006", "创业板指"),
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


@app.get("/backtest/{symbol}")
def backtest(symbol: str) -> dict:
    return platform_service.run_backtest(symbol.upper())


@app.post("/paper-trade")
def paper_trade(request: PaperTradeRequest) -> dict:
    result = platform_service.paper_trade(request.symbol.upper(), request.quantity)
    if not result.get("accepted", True):
        raise HTTPException(status_code=400, detail=result["reason"])
    return result

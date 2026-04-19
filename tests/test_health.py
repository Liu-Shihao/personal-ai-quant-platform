import pandas as pd
from fastapi.testclient import TestClient
from unittest.mock import patch

from ai_quant.api.main import app, platform_service
from ai_quant.data.a_share_ingestion import AShareIngestionService
from ai_quant.data.market_data import MarketDataService
from ai_quant.data.workspace_repository import WorkspaceRepository


client = TestClient(app)


def test_healthz() -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"


def test_frontend_homepage() -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert "AI Quant Trade Desk" in response.text


def test_dashboard_api() -> None:
    response = client.get("/api/dashboard")
    assert response.status_code == 200
    payload = response.json()
    assert payload["portfolio"]["equity"] > 0
    assert len(payload["market_cards"]) == 3


def test_stock_bars_api() -> None:
    sample = pd.DataFrame(
        [
            {"timestamp": "2026-04-17", "open": 10.0, "high": 10.5, "low": 9.8, "close": 10.2, "volume": 1000},
            {"timestamp": "2026-04-18", "open": 10.2, "high": 10.8, "low": 10.1, "close": 10.6, "volume": 1200},
        ]
    )
    sample["timestamp"] = pd.to_datetime(sample["timestamp"])
    sample = sample.set_index("timestamp")
    with patch.object(MarketDataService, "load_ohlcv", return_value=sample):
        response = client.get("/api/stocks/600118/bars?limit=10")
    assert response.status_code == 200
    payload = response.json()
    assert payload["symbol"] == "600118"
    assert len(payload["bars"]) == 2


def test_stock_bars_api_returns_404_without_data() -> None:
    with patch.object(
        MarketDataService,
        "load_ohlcv",
        return_value=pd.DataFrame(columns=["open", "high", "low", "close", "volume"]),
    ):
        response = client.get("/api/stocks/600879/bars?limit=10")
    assert response.status_code == 404


def test_market_overview_api() -> None:
    response = client.get("/api/market-overview")
    assert response.status_code == 200
    payload = response.json()
    assert len(payload["items"]) == 3


def test_workspace_api() -> None:
    response = client.get("/api/workspace")
    assert response.status_code == 200
    payload = response.json()
    assert "watchlist" in payload
    assert "positions" in payload
    assert "strategies" in payload


def test_watchlist_mutation_api() -> None:
    create_response = client.post("/api/watchlist", json={"symbol": "600001", "name": "示例股票", "exchange": "SSE"})
    assert create_response.status_code == 200
    assert create_response.json()["item"]["symbol"] == "600001"

    delete_response = client.delete("/api/watchlist/600001")
    assert delete_response.status_code == 200
    assert delete_response.json()["deleted"] == "600001"


def test_watchlist_mutation_resolves_name_to_symbol() -> None:
    with patch.object(
        WorkspaceRepository,
        "search_securities",
        return_value=[{"symbol": "600879", "name": "航天电子", "exchange": "SSE"}],
    ):
        create_response = client.post("/api/watchlist", json={"symbol": "航天电子", "name": "航天电子"})
    assert create_response.status_code == 200
    payload = create_response.json()["item"]
    assert payload["symbol"] == "600879"
    assert payload["name"] == "航天电子"

    delete_response = client.delete("/api/watchlist/600879")
    assert delete_response.status_code == 200


def test_security_search_api() -> None:
    response = client.get("/api/securities/search?q=上证")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"]


def test_stock_sync_api() -> None:
    response = client.post("/api/stocks/600118/sync")
    assert response.status_code == 200
    payload = response.json()
    assert payload["symbol"] == "600118"
    assert "synced" in payload


def test_stock_sync_api_returns_false_when_no_rows_written() -> None:
    with patch("ai_quant.api.main.bootstrap_schema", return_value=None), patch.object(
        AShareIngestionService,
        "sync_symbol",
        return_value={"symbol": "600879", "name": "航天电子", "exchange": "SSE", "rows_written": 0},
    ):
        response = client.post("/api/stocks/600879/sync")
    assert response.status_code == 200
    payload = response.json()
    assert payload["symbol"] == "600879"
    assert payload["synced"] is False
    assert payload["reason"] == "no bars written"

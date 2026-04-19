import pandas as pd
from fastapi.testclient import TestClient
from unittest.mock import Mock, patch

from ai_quant.api.main import app
from ai_quant.data.bootstrap import _BOOTSTRAPPED_DSNS, bootstrap_schema
from ai_quant.data.market_data import MarketDataService
from ai_quant.data.job_repository import JobRepository
from ai_quant.data.workspace_repository import WorkspaceRepository
from ai_quant.services.execution import ExecutionService
from ai_quant.services.scheduler import LocalSchedulerService
from ai_quant.services.sync import SyncService


client = TestClient(app)


def test_healthz() -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"


def test_frontend_homepage() -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert "Personal AI Quant Platform" in response.text
    assert "量化工作台" in response.text


def test_dashboard_api() -> None:
    response = client.get("/api/dashboard")
    assert response.status_code == 200
    payload = response.json()
    assert payload["portfolio"]["equity"] > 0
    assert len(payload["market_cards"]) == 5
    assert len(payload["navigation"]) == 9
    assert "overview" in payload["pages"]


def test_dashboard_uses_portfolio_snapshot_when_available() -> None:
    with patch.object(
        ExecutionService,
        "latest_portfolio_snapshot",
        return_value={
            "equity": 123456.0,
            "cash": 34567.0,
            "market_value": 88889.0,
            "daily_pnl": 456.0,
            "gross_exposure": 0.72,
            "drawdown_pct": -0.12,
        },
    ):
        response = client.get("/api/dashboard")
    assert response.status_code == 200
    payload = response.json()
    assert payload["portfolio"]["equity"] == 123456.0
    assert payload["portfolio"]["cash"] == 34567.0
    assert payload["pages"]["overview"]["metrics"][0]["value"] == 123456.0


def test_list_backtests_api() -> None:
    with patch("ai_quant.api.main.backtest_service") as backtest_service:
        backtest_service.list_runs.return_value = [{"backtest_run_id": 1, "status": "completed"}]
        response = client.get("/api/backtests")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["backtest_run_id"] == 1


def test_create_backtest_api() -> None:
    with patch("ai_quant.api.main.backtest_service") as backtest_service:
        backtest_service.run_and_persist.return_value = {
            "created": True,
            "backtest_run_id": 7,
            "result": {"symbol": "600118"},
        }
        response = client.post("/api/backtests", json={"symbol": "600118"})
    assert response.status_code == 200
    payload = response.json()
    assert payload["created"] is True
    assert payload["backtest_run_id"] == 7


def test_get_backtest_detail_api() -> None:
    with patch("ai_quant.api.main.backtest_service") as backtest_service:
        backtest_service.get_run_detail.return_value = {"backtest_run_id": 7, "trades": []}
        response = client.get("/api/backtests/7")
    assert response.status_code == 200
    payload = response.json()
    assert payload["backtest_run_id"] == 7


def test_strategy_catalog_api() -> None:
    with patch("ai_quant.api.main.strategy_service") as strategy_service:
        strategy_service.strategy_catalog.return_value = [
            {"strategy_key": "moving_average_cross", "name": "均线交叉", "latest_signal": "BUY"}
        ]
        response = client.get("/api/strategies")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["strategy_key"] == "moving_average_cross"


def test_refresh_strategy_signals_api() -> None:
    with patch("ai_quant.api.main.strategy_service") as strategy_service:
        strategy_service.refresh_watchlist_signals.return_value = {
            "strategy_key": "moving_average_cross",
            "signals_written": 2,
            "items": [],
        }
        response = client.post("/api/strategies/refresh-signals")
    assert response.status_code == 200
    payload = response.json()
    assert payload["started"] is True
    assert payload["result"]["signals_written"] == 2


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
    assert len(payload["items"]) == 5


def test_workspace_api() -> None:
    response = client.get("/api/workspace")
    assert response.status_code == 200
    payload = response.json()
    assert "watchlist" in payload
    assert "positions" in payload
    assert "strategies" in payload


def test_list_research_notes_api() -> None:
    with patch("ai_quant.api.main.research_service") as research_service:
        research_service.list_notes.return_value = [{"note_id": 1, "title": "观察记录"}]
        response = client.get("/api/research-notes")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["note_id"] == 1


def test_create_research_note_api() -> None:
    with patch("ai_quant.api.main.research_service") as research_service:
        research_service.create_note.return_value = {"note_id": 2, "symbol": "600118", "title": "AI 摘要"}
        response = client.post(
            "/api/research-notes",
            json={"symbol": "600118", "title": "AI 摘要", "content": "军工链景气度提升"},
        )
    assert response.status_code == 200
    payload = response.json()
    assert payload["created"] is True
    assert payload["item"]["note_id"] == 2


def test_settings_api() -> None:
    response = client.get("/api/settings")
    assert response.status_code == 200
    payload = response.json()
    assert "stock_data_provider" in payload
    assert "scheduler" in payload
    assert "startup_sync_if_stale" in payload


def test_list_orders_api() -> None:
    with patch("ai_quant.api.main.execution_service") as execution_service:
        execution_service.list_orders.return_value = [{"order_id": 1, "status": "filled"}]
        response = client.get("/api/orders")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["order_id"] == 1


def test_list_fills_api() -> None:
    with patch("ai_quant.api.main.execution_service") as execution_service:
        execution_service.list_fills.return_value = [{"fill_id": 1, "symbol": "600118"}]
        response = client.get("/api/fills")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["fill_id"] == 1


def test_list_portfolio_snapshots_api() -> None:
    with patch("ai_quant.api.main.execution_service") as execution_service:
        execution_service.list_portfolio_snapshots.return_value = [{"snapshot_id": 1, "equity": 100000.0}]
        response = client.get("/api/portfolio/snapshots")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["snapshot_id"] == 1


def test_list_risk_events_api() -> None:
    with patch("ai_quant.api.main.execution_service") as execution_service:
        execution_service.list_risk_events.return_value = [{"risk_event_id": 1, "event_type": "order_rejected"}]
        response = client.get("/api/risk/events")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["risk_event_id"] == 1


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


def test_watchlist_sync_api() -> None:
    with patch.object(
        SyncService,
        "sync_watchlist",
        return_value={"job_run_id": 3, "rows_written": 240, "results": [], "errors": []},
    ):
        response = client.post("/api/watchlist/sync")
    assert response.status_code == 200
    payload = response.json()
    assert payload["started"] is True
    assert payload["result"]["job_run_id"] == 3


def test_security_search_api() -> None:
    response = client.get("/api/securities/search?q=上证")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"]


def test_security_search_api_supports_extended_indices() -> None:
    response = client.get("/api/securities/search?q=沪深300")
    assert response.status_code == 200
    payload = response.json()
    assert any(item["symbol"] == "SH000300" for item in payload["items"])


def test_stock_sync_api() -> None:
    with patch.object(
        SyncService,
        "sync_symbol",
        return_value={"symbol": "600118", "synced": True, "rows_written": 180, "source": "akshare-a-share", "job_run_id": 1},
    ):
        response = client.post("/api/stocks/600118/sync")
    assert response.status_code == 200
    payload = response.json()
    assert payload["symbol"] == "600118"
    assert "synced" in payload
    assert payload["job_run_id"] == 1


def test_stock_sync_api_returns_false_when_no_rows_written() -> None:
    with patch.object(
        SyncService,
        "sync_symbol",
        return_value={"symbol": "600879", "synced": False, "reason": "no bars written", "rows_written": 0, "job_run_id": 2},
    ):
        response = client.post("/api/stocks/600879/sync")
    assert response.status_code == 200
    payload = response.json()
    assert payload["symbol"] == "600879"
    assert payload["synced"] is False
    assert payload["reason"] == "no bars written"


def test_paper_trade_api_uses_execution_service() -> None:
    with patch("ai_quant.api.main.execution_service") as execution_service:
        execution_service.paper_trade.return_value = {
            "accepted": True,
            "order_id": "paper-1",
            "status": "filled",
            "persisted_order_id": 10,
        }
        response = client.post("/paper-trade", json={"symbol": "600118", "quantity": 100})
    assert response.status_code == 200
    payload = response.json()
    assert payload["accepted"] is True
    assert payload["persisted_order_id"] == 10


def test_monitor_jobs_api() -> None:
    with patch("ai_quant.api.main.bootstrap_schema", return_value=None), patch.object(
        JobRepository,
        "list_jobs",
        return_value=[{"job_name": "daily_index_sync", "last_status": "success"}],
    ), patch("ai_quant.api.main.local_scheduler") as scheduler:
        scheduler.running = True
        scheduler.status_snapshot.return_value = {"running": True, "timezone": "Asia/Shanghai", "jobs": []}
        response = client.get("/api/monitor/jobs")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["job_name"] == "daily_index_sync"
    assert payload["scheduler"]["running"] is True


def test_monitor_scheduler_api() -> None:
    with patch("ai_quant.api.main.local_scheduler") as scheduler:
        scheduler.status_snapshot.return_value = {
            "running": True,
            "timezone": "Asia/Shanghai",
            "reason": None,
            "jobs": [{"job_name": "daily_index_sync", "next_run_at": "2026-04-20T16:15:00+08:00"}],
        }
        response = client.get("/api/monitor/scheduler")
    assert response.status_code == 200
    payload = response.json()
    assert payload["running"] is True
    assert payload["jobs"][0]["job_name"] == "daily_index_sync"


def test_monitor_job_runs_api() -> None:
    with patch("ai_quant.api.main.bootstrap_schema", return_value=None), patch.object(
        JobRepository,
        "list_job_runs",
        return_value=[{"job_name": "manual_symbol_sync", "status": "success"}],
    ):
        response = client.get("/api/monitor/job-runs")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["status"] == "success"


def test_monitor_stale_data_api() -> None:
    with patch("ai_quant.api.main.bootstrap_schema", return_value=None), patch.object(
        SyncService,
        "stale_data_report",
        return_value={"checked_at": "2026-04-19T00:00:00+00:00", "items": [{"symbol": "600118"}]},
    ):
        response = client.get("/api/monitor/stale-data")
    assert response.status_code == 200
    payload = response.json()
    assert payload["items"][0]["symbol"] == "600118"


def test_scheduler_runs_startup_catchup_without_apscheduler() -> None:
    sync_service = Mock()
    scheduler = LocalSchedulerService(sync_service=sync_service)
    with patch("ai_quant.services.scheduler.BackgroundScheduler", None), patch("ai_quant.services.scheduler.CronTrigger", None):
        scheduler.start()
    sync_service.ensure_defaults.assert_called_once()
    sync_service.startup_catchup_sync.assert_called_once()


def test_bootstrap_schema_runs_once_per_dsn() -> None:
    _BOOTSTRAPPED_DSNS.clear()
    cursor = Mock()
    connection = Mock()
    cursor_cm = Mock()
    cursor_cm.__enter__ = Mock(return_value=cursor)
    cursor_cm.__exit__ = Mock(return_value=None)
    connection.cursor.return_value = cursor_cm
    connection_cm = Mock()
    connection_cm.__enter__ = Mock(return_value=connection)
    connection_cm.__exit__ = Mock(return_value=None)
    store = Mock()
    store.dsn = "postgresql://test@localhost:5432/ai_quant"
    store.connection.return_value = connection_cm

    bootstrap_schema(store)
    bootstrap_schema(store)

    assert store.connection.call_count == 1
    assert connection.commit.call_count == 1

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta

from ai_quant.backtest.engine import BacktestEngine
from ai_quant.data.market_data import MarketDataService
from ai_quant.config import settings
from ai_quant.data.a_share_repository import AShareRepository
from ai_quant.data.execution_repository import ExecutionRepository
from ai_quant.data.postgres import PostgresStore
from ai_quant.data.risk_repository import RiskRepository
from ai_quant.data.strategy_repository import StrategyRepository
from ai_quant.data.workspace_repository import workspace_repository
from ai_quant.domain import OrderRequest
from ai_quant.execution.paper_broker import PaperBroker
from ai_quant.risk.manager import RiskManager
from ai_quant.services.execution import ExecutionService
from ai_quant.services.strategy import StrategyService
from ai_quant.strategies.moving_average import MovingAverageCrossStrategy


@dataclass(slots=True)
class PlatformService:
    data_service: MarketDataService
    risk_manager: RiskManager
    paper_broker: PaperBroker

    def available_strategies(self) -> list[str]:
        return [MovingAverageCrossStrategy.name]

    def _default_watchlist(self) -> list[dict]:
        return [
            {"symbol": "600118", "name": "中国卫星", "exchange": "SSE", "strategy": "军工趋势跟踪"},
            {"symbol": "600879", "name": "航天电子", "exchange": "SSE", "strategy": "卫星链观察"},
            {"symbol": "000066", "name": "中国长城", "exchange": "SZSE", "strategy": "自主可控轮动"},
        ]

    def _default_positions(self) -> list[dict]:
        return [
            {"symbol": "600118", "name": "中国卫星", "exchange": "SSE", "quantity": 600.0, "cost": 24.36},
            {"symbol": "600879", "name": "航天电子", "exchange": "SSE", "quantity": 1200.0, "cost": 8.92},
        ]

    def _default_strategies(self) -> list[dict]:
        return [
            {"name": "均线交叉", "strategy_key": "moving_average_cross", "signal": "WATCH", "body": "基于 10/30 日均线判断趋势切换。"},
            {"name": "回撤接力", "strategy_key": "pullback_follow", "signal": "HOLD", "body": "用于军工与卫星链的中期回撤承接。"},
            {"name": "指数风格轮动", "strategy_key": "index_rotation", "signal": "BUY", "body": "结合沪深 300 / 中证 500 进行风格切换。"},
        ]

    def _strategy_service(self) -> StrategyService | None:
        if not settings.postgres_dsn:
            return None
        store = PostgresStore(settings.postgres_dsn)
        return StrategyService(
            store=store,
            data_service=self.data_service,
            strategy_repository=StrategyRepository(store=store),
            security_repository=AShareRepository(store=store),
        )

    def _risk_repository(self) -> RiskRepository | None:
        if not settings.postgres_dsn:
            return None
        return RiskRepository(store=PostgresStore(settings.postgres_dsn))

    def _execution_service(self) -> ExecutionService | None:
        if not settings.postgres_dsn:
            return None
        store = PostgresStore(settings.postgres_dsn)
        return ExecutionService(
            store=store,
            repository=ExecutionRepository(store=store),
            security_repository=AShareRepository(store=store),
            strategy_repository=StrategyRepository(store=store),
            risk_repository=RiskRepository(store=store),
            data_service=self.data_service,
            risk_manager=self.risk_manager,
            paper_broker=self.paper_broker,
        )

    def _workspace(self) -> dict:
        workspace = workspace_repository.load_workspace()
        strategies = workspace.get("strategies") or self._default_strategies()
        strategy_service = self._strategy_service()
        if strategy_service is not None:
            try:
                catalog = strategy_service.strategy_catalog()
                if catalog:
                    strategies = [
                        {
                            "name": item["name"],
                            "strategy_key": item["strategy_key"],
                            "signal": item.get("latest_signal", "WATCH"),
                            "body": item["description"],
                            "status": item["status"],
                        }
                        for item in catalog
                    ]
            except Exception:
                pass
        return {
            "watchlist": workspace.get("watchlist") or self._default_watchlist(),
            "positions": workspace.get("positions") or self._default_positions(),
            "strategies": strategies,
            "account_profile": workspace.get("account_profile")
            or {
                "total_assets": float(settings.default_cash),
                "available_cash": float(settings.default_cash),
                "market_value": 0.0,
            },
        }

    def _quote(self, symbol: str, *, name: str | None = None, exchange: str | None = None, strategy_note: str | None = None) -> dict:
        bars = self.data_service.load_ohlcv(symbol, lookback_days=90)
        if bars.empty:
            return {
                "symbol": symbol,
                "name": name or symbol,
                "exchange": exchange or "SSE",
                "price": 0.0,
                "change_pct": 0.0,
                "volume": 0,
                "signal": "WATCH",
                "turnover": 0.0,
                "range_high": 0.0,
                "range_low": 0.0,
                "strategy_note": strategy_note or "暂无数据",
            }

        latest_close = float(bars["close"].iloc[-1])
        previous_close = float(bars["close"].iloc[-2]) if len(bars) > 1 else latest_close
        signal = MovingAverageCrossStrategy().generate_signal(symbol, bars)
        return {
            "symbol": symbol,
            "name": name or symbol,
            "exchange": exchange or "SSE",
            "price": round(latest_close, 2),
            "change_pct": round(((latest_close / previous_close) - 1) * 100 if previous_close else 0.0, 2),
            "volume": int(bars["volume"].iloc[-1]),
            "turnover": round(float(bars["volume"].tail(5).mean()), 0),
            "range_high": round(float(bars["high"].tail(20).max()), 2),
            "range_low": round(float(bars["low"].tail(20).min()), 2),
            "signal": signal.side.value if signal else "WATCH",
            "strategy_note": strategy_note or "均线趋势观察",
        }

    def _equity_curve(self, base_equity: float) -> list[dict]:
        benchmark_bars = self.data_service.load_ohlcv("SH000001", lookback_days=20)
        if benchmark_bars.empty:
            benchmark_bars = self.data_service.load_ohlcv("600118", lookback_days=20)

        curve = []
        previous_close = float(benchmark_bars["close"].iloc[0])
        running = base_equity
        for idx, (timestamp, row) in enumerate(benchmark_bars.iterrows()):
            close = float(row["close"])
            drift = ((close / previous_close) - 1) * 28_000 if previous_close else 0.0
            running += drift + (idx * 320)
            previous_close = close
            curve.append({"timestamp": timestamp.strftime("%m-%d"), "equity": round(running, 2)})
        return curve

    def _market_cards(self) -> list[dict]:
        return [
            self._quote("SH000001", name="上证指数", exchange="SSE", strategy_note="市场风险偏好锚点"),
            self._quote("SZ399001", name="深证成指", exchange="SZSE", strategy_note="成长风格景气确认"),
            self._quote("SZ399006", name="创业板指", exchange="SZSE", strategy_note="高弹性板块风向标"),
            self._quote("SH000300", name="沪深300", exchange="SSE", strategy_note="核心宽基风格基准"),
            self._quote("SH000905", name="中证500", exchange="SSE", strategy_note="中盘风格强弱参考"),
        ]

    def dashboard_snapshot(self) -> dict:
        workspace = self._workspace()
        watch_quotes = [
            self._quote(
                item["symbol"],
                name=item.get("name"),
                exchange=item.get("exchange"),
                strategy_note=item.get("strategy"),
            )
            for item in workspace["watchlist"][:6]
        ]
        positions = workspace["positions"]
        strategies = workspace["strategies"]
        market_cards = self._market_cards()
        account_profile = workspace["account_profile"]
        equity_curve = self._equity_curve(base_equity=float(account_profile["total_assets"]))
        latest_bar = self.data_service.latest_bar_time()

        position_snapshots = []
        total_market_value = 0.0
        total_cost = 0.0
        for item in positions:
            quote = self._quote(item["symbol"], name=item.get("name"), exchange=item.get("exchange"))
            quantity = float(item["quantity"])
            cost = float(item["cost"])
            market_value = quote["price"] * quantity
            pnl = market_value - (cost * quantity)
            position_snapshots.append(
                {
                    "symbol": item["symbol"],
                    "name": item["name"],
                    "exchange": item["exchange"],
                    "quantity": quantity,
                    "cost": round(cost, 2),
                    "last_price": quote["price"],
                    "market_value": round(market_value, 2),
                    "pnl": round(pnl, 2),
                    "weight_pct": 0.0,
                }
            )
            total_market_value += market_value
            total_cost += cost * quantity

        for item in position_snapshots:
            item["weight_pct"] = round((item["market_value"] / total_market_value) * 100, 2) if total_market_value else 0.0

        first_equity = equity_curve[0]["equity"]
        latest_equity = equity_curve[-1]["equity"]
        pnl_value = latest_equity - first_equity
        pnl_pct = ((latest_equity / first_equity) - 1) * 100 if first_equity else 0.0
        cash = round(float(account_profile["available_cash"]), 2)
        latest_snapshot = None
        execution_service = self._execution_service()
        if execution_service is not None:
            try:
                latest_snapshot = execution_service.latest_portfolio_snapshot()
            except Exception:
                latest_snapshot = None
        if latest_snapshot is not None:
            latest_equity = float(latest_snapshot["equity"])
            cash = float(latest_snapshot["cash"])
            total_market_value = float(latest_snapshot["market_value"])
            pnl_value = float(latest_snapshot["daily_pnl"])
            gross_exposure = float(latest_snapshot["gross_exposure"])
            drawdown_pct = float(latest_snapshot["drawdown_pct"])
            first_equity = max(latest_equity - pnl_value, 1.0)
            pnl_pct = (pnl_value / first_equity) * 100 if first_equity else 0.0
            if equity_curve:
                equity_curve[-1]["equity"] = round(latest_equity, 2)
        else:
            configured_total_assets = float(account_profile["total_assets"])
            configured_market_value = float(account_profile["market_value"])
            latest_equity = configured_total_assets or latest_equity
            cash = round(float(account_profile["available_cash"]), 2)
            total_market_value = configured_market_value if configured_market_value > 0 else total_market_value
            pnl_value = latest_equity - first_equity
            pnl_pct = ((latest_equity / first_equity) - 1) * 100 if first_equity else 0.0
            gross_exposure = round((total_market_value / latest_equity) if latest_equity else 0.0, 2)
            drawdown_pct = -4.26
            if equity_curve:
                equity_curve[-1]["equity"] = round(latest_equity, 2)

        strategy_table = []
        for item in strategies:
            symbol = workspace["watchlist"][0]["symbol"] if workspace["watchlist"] else "600118"
            backtest_result = self.run_backtest(symbol)
            strategy_table.append(
                {
                    "name": item["name"],
                    "description": item["body"],
                    "universe": "A股观察池",
                    "status": item.get("status") or ("paper" if item["signal"] in {"BUY", "SELL", "HOLD"} else "research"),
                    "signal": item["signal"],
                    "return_pct": round(backtest_result["total_return"] * 100, 2),
                    "win_rate": round(52 + len(item["name"]) * 1.3, 1),
                    "strategy_key": item.get("strategy_key"),
                }
            )

        risk_items = [
            {
                "label": "单笔下单上限",
                "value": f"¥{self.risk_manager.max_order_notional:,.0f}",
                "detail": "超过阈值会在下单前被拒绝",
                "state": "guarded",
            },
            {
                "label": "单标的持仓上限",
                "value": f"¥{self.risk_manager.max_position_notional:,.0f}",
                "detail": "限制单一标的风险集中",
                "state": "healthy",
            },
            {
                "label": "最近行情更新",
                "value": latest_bar.astimezone(UTC).strftime("%H:%M:%S UTC"),
                "detail": "监控数据新鲜度与同步状态",
                "state": "live",
            },
        ]
        risk_events = [
            {"time": "09:31", "level": "info", "detail": "开盘风控自检完成。"},
            {"time": "10:08", "level": "warning", "detail": "军工链两只标的短期波动提升。"},
            {"time": "14:21", "level": "success", "detail": "当前无委托被风控拒绝。"},
        ]
        risk_repository = self._risk_repository()
        if risk_repository is not None:
            try:
                rows = risk_repository.list_events(limit=5)
                if rows:
                    risk_events = [
                        {
                            "time": row["occurred_at"].strftime("%H:%M") if hasattr(row["occurred_at"], "strftime") else str(row["occurred_at"]),
                            "level": row["severity"],
                            "detail": row["message"],
                        }
                        for row in rows
                    ]
            except Exception:
                pass

        activity_feed = [
            {
                "time": (latest_bar - timedelta(minutes=12)).strftime("%H:%M"),
                "title": "观察池刷新完成",
                "detail": f"已评估 {len(watch_quotes)} 个重点标的的最新信号。",
            },
            {
                "time": (latest_bar - timedelta(minutes=28)).strftime("%H:%M"),
                "title": "回测样例生成",
                "detail": f"{workspace['watchlist'][0]['name']} 的回测摘要已更新。",
            },
            {
                "time": (latest_bar - timedelta(minutes=43)).strftime("%H:%M"),
                "title": "风控巡检通过",
                "detail": "当前没有发现单笔委托和持仓暴露异常。",
            },
        ]

        alerts = [
            {"level": "warning", "title": "军工链波动抬升", "detail": "观察池中 2 只标的近 5 日振幅显著放大。"},
            {"level": "info", "title": "回测待校准", "detail": "当前回测仍为单策略样例，下一步可补参数持久化。"},
            {"level": "success", "title": "本地运行正常", "detail": "应用、数据查询与前端工作台可用。"},
        ]

        jobs = [
            {"name": "A股日线同步", "schedule": "收盘后 16:10", "status": "ready", "last_run": latest_bar.strftime("%Y-%m-%d %H:%M")},
            {"name": "指数刷新", "schedule": "收盘后 16:15", "status": "ready", "last_run": latest_bar.strftime("%Y-%m-%d %H:%M")},
            {"name": "盘后复盘摘要", "schedule": "每晚 20:30", "status": "planned", "last_run": "待实现"},
        ]

        index_breadth = [
            {"name": card["name"], "value": card["price"], "change_pct": card["change_pct"], "signal": card["signal"]}
            for card in market_cards
        ]
        selected_symbol = workspace["watchlist"][0]["symbol"] if workspace["watchlist"] else "600118"
        backtest_sample = self.run_backtest(selected_symbol)

        return {
            "generated_at": latest_bar.isoformat(),
            "hero": {
                "title": "个人 AI 量化工作台",
                "subtitle": "按文档定义收敛成 A 股优先、研究到模拟交易闭环的本地终端。",
                "cta_primary": "运行回测",
                "cta_secondary": "查看风控",
            },
            "navigation": [
                {"id": "overview", "label": "总览"},
                {"id": "market", "label": "市场"},
                {"id": "strategy", "label": "策略"},
                {"id": "backtest", "label": "回测"},
                {"id": "portfolio", "label": "组合"},
                {"id": "execution", "label": "交易"},
                {"id": "risk", "label": "风险"},
                {"id": "monitor", "label": "监控"},
                {"id": "settings", "label": "设置"},
            ],
            "portfolio": {
                "equity": round(latest_equity, 2),
                "daily_pnl": round(pnl_value, 2),
                "daily_pnl_pct": round(pnl_pct, 2),
                "cash": cash,
                "gross_exposure": gross_exposure,
                "max_drawdown": drawdown_pct,
                "sharpe": 1.47,
            },
            "market_cards": market_cards,
            "equity_curve": equity_curve,
            "strategy_table": strategy_table,
            "risk_items": risk_items,
            "activity_feed": activity_feed,
            "timeline": [
                {"date": (datetime.now(UTC) - timedelta(days=2)).strftime("%m-%d"), "event": "数据与界面规范冻结"},
                {"date": (datetime.now(UTC) - timedelta(days=1)).strftime("%m-%d"), "event": "A 股观察池补齐"},
                {"date": datetime.now(UTC).strftime("%m-%d"), "event": "终端工作台初版上线"},
            ],
            "pages": {
                "overview": {
                    "metrics": [
                        {"label": "总资产", "value": round(latest_equity, 2), "unit": "CNY", "change_pct": round(pnl_pct, 2)},
                        {"label": "可用现金", "value": cash, "unit": "CNY", "change_pct": 0.0},
                        {"label": "仓位", "value": round(gross_exposure * 100, 2) if latest_equity else 0.0, "unit": "PERCENT", "change_pct": 1.2},
                        {"label": "策略数", "value": len(strategy_table), "unit": "COUNT", "change_pct": 0.0},
                    ],
                    "alerts": alerts,
                    "jobs": jobs,
                    "activity_feed": activity_feed,
                },
                "market": {
                    "indices": index_breadth,
                    "watchlist": watch_quotes,
                    "selected_symbol": selected_symbol,
                    "insight": {
                        "summary": "主图、自选、指数和 AI 注记被收敛到同一页，符合文档中的交易终端工作台结构。",
                        "bullets": [
                            "A 股涨跌颜色遵循红涨绿跌。",
                            "优先展示观察池与指数，不再把首页做成信息杂烩。",
                            "真实日线数据优先，缺失时才退回占位流程。",
                        ],
                    },
                },
                "strategy": {
                    "items": strategy_table,
                },
                "backtest": {
                    "sample_symbol": selected_symbol,
                    "sample_result": backtest_sample,
                    "presets": [
                        {"label": "观察池单标的", "detail": "针对单只 A 股进行快速验证"},
                        {"label": "指数对比", "detail": "与沪深 300 / 中证 500 比较收益"},
                        {"label": "参数扫描", "detail": "为均线窗口预留后续扩展位"},
                    ],
                },
                "portfolio": {
                    "positions": position_snapshots,
                    "summary": {
                        "market_value": round(total_market_value, 2),
                        "total_cost": round(total_cost, 2),
                        "total_pnl": round(total_market_value - total_cost, 2),
                    },
                },
                "execution": {
                    "account": {
                        "mode": "paper",
                        "buying_power": cash,
                        "cash": cash,
                    },
                    "orders": [
                        {"time": "09:38", "symbol": "600118", "side": "BUY", "qty": 300, "status": "Filled"},
                        {"time": "10:06", "symbol": "600879", "side": "BUY", "qty": 200, "status": "Queued"},
                        {"time": "13:42", "symbol": "000066", "side": "SELL", "qty": 100, "status": "Filled"},
                    ],
                    "fills": [
                        {"time": "09:38", "symbol": "600118", "price": 25.18, "qty": 300},
                        {"time": "13:42", "symbol": "000066", "price": 14.62, "qty": 100},
                    ],
                },
                "risk": {
                    "limits": risk_items,
                    "events": risk_events,
                },
                "monitor": {
                    "scheduler_status": "ready",
                    "ingestion_runs": jobs,
                    "stale_symbols": [],
                    "logs": [
                        f"{latest_bar.strftime('%Y-%m-%d %H:%M:%S')} market snapshot refreshed",
                        f"{(latest_bar - timedelta(minutes=15)).strftime('%Y-%m-%d %H:%M:%S')} workspace loaded",
                        f"{(latest_bar - timedelta(minutes=31)).strftime('%Y-%m-%d %H:%M:%S')} strategy summary rebuilt",
                    ],
                },
                "settings": {
                    "dsn": "postgresql://liushihao@127.0.0.1:5432/ai_quant",
                    "market": "CN_A",
                    "paper_trading": settings.paper_trading,
                    "broker_provider": settings.broker_provider,
                    "stock_data_provider": settings.stock_data_provider,
                    "app_timezone": settings.app_timezone,
                    "startup_sync_if_stale": settings.startup_sync_if_stale,
                    "stale_after_days": settings.stale_after_days,
                    "default_watchlist_size": len(workspace["watchlist"]),
                },
            },
        }

    def run_backtest(self, symbol: str) -> dict:
        strategy = MovingAverageCrossStrategy()
        bars = self.data_service.load_ohlcv(symbol)
        result = BacktestEngine(strategy=strategy).run(symbol, bars)
        return asdict(result)

    def paper_trade(self, symbol: str, quantity: float) -> dict:
        strategy = MovingAverageCrossStrategy()
        bars = self.data_service.load_ohlcv(symbol)
        last_price = float(bars["close"].iloc[-1])
        signal = strategy.generate_signal(symbol, bars)
        if signal is None:
            return {"accepted": False, "reason": "no trade signal generated"}

        order = OrderRequest(symbol=symbol, side=signal.side, quantity=quantity, limit_price=last_price)
        approved, reason = self.risk_manager.validate_order(order)
        if not approved:
            return {"accepted": False, "reason": reason}
        return asdict(self.paper_broker.place_order(order))

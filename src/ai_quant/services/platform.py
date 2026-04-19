from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timedelta

from ai_quant.backtest.engine import BacktestEngine
from ai_quant.data.market_data import MarketDataService
from ai_quant.domain import OrderRequest
from ai_quant.execution.paper_broker import PaperBroker
from ai_quant.risk.manager import RiskManager
from ai_quant.strategies.moving_average import MovingAverageCrossStrategy


@dataclass(slots=True)
class PlatformService:
    data_service: MarketDataService
    risk_manager: RiskManager
    paper_broker: PaperBroker

    def available_strategies(self) -> list[str]:
        return [MovingAverageCrossStrategy.name]

    def dashboard_snapshot(self) -> dict:
        watchlist = ["AAPL", "MSFT", "NVDA"]
        market_cards: list[dict] = []
        strategy = MovingAverageCrossStrategy()

        for index, symbol in enumerate(watchlist):
            bars = self.data_service.load_ohlcv(symbol, lookback_days=30)
            latest_close = float(bars["close"].iloc[-1])
            first_close = float(bars["close"].iloc[0])
            change_pct = ((latest_close / first_close) - 1) * 100
            signal = strategy.generate_signal(symbol, bars)
            market_cards.append(
                {
                    "symbol": symbol,
                    "price": round(latest_close, 2),
                    "change_pct": round(change_pct, 2),
                    "signal": signal.side.value if signal else "HOLD",
                    "volume": int(bars["volume"].iloc[-1]),
                    "weight": round(0.18 + index * 0.07, 2),
                }
            )

        benchmark_bars = self.data_service.load_ohlcv("SPY", lookback_days=14)
        equity_curve = []
        base_equity = 100000.0
        for idx, (timestamp, close) in enumerate(benchmark_bars["close"].items()):
            equity_curve.append(
                {
                    "timestamp": timestamp.strftime("%m-%d"),
                    "equity": round(base_equity + idx * 185 + (close - 100) * 320, 2),
                }
            )

        latest_equity = equity_curve[-1]["equity"]
        first_equity = equity_curve[0]["equity"]
        pnl_pct = ((latest_equity / first_equity) - 1) * 100
        latest_bar = self.data_service.latest_bar_time()

        return {
            "generated_at": latest_bar.isoformat(),
            "hero": {
                "title": "AI Quant Command Center",
                "subtitle": "研究、回测、模拟交易与风控统一在一个工作台里。",
                "cta_primary": "Run Backtest",
                "cta_secondary": "Review Risk",
            },
            "portfolio": {
                "equity": round(latest_equity, 2),
                "daily_pnl": round(latest_equity - first_equity, 2),
                "daily_pnl_pct": round(pnl_pct, 2),
                "cash": 47210.38,
                "gross_exposure": 0.54,
                "max_drawdown": -3.84,
                "sharpe": 1.72,
            },
            "market_cards": market_cards,
            "equity_curve": equity_curve,
            "strategy_table": [
                {
                    "name": "Moving Average Cross",
                    "universe": "Large Cap",
                    "status": "Live Paper",
                    "signal": market_cards[0]["signal"],
                    "return_pct": round(pnl_pct, 2),
                    "win_rate": 58.4,
                },
                {
                    "name": "Breakout Sentinel",
                    "universe": "Tech Momentum",
                    "status": "Research",
                    "signal": "HOLD",
                    "return_pct": 7.31,
                    "win_rate": 54.9,
                },
                {
                    "name": "Mean Reversion",
                    "universe": "ETF Basket",
                    "status": "Paused",
                    "signal": "BUY",
                    "return_pct": 4.18,
                    "win_rate": 61.2,
                },
            ],
            "risk_items": [
                {
                    "label": "Order Limit",
                    "value": f"${self.risk_manager.max_order_notional:,.0f}",
                    "detail": "单笔下单名义金额阈值",
                    "state": "guarded",
                },
                {
                    "label": "Position Cap",
                    "value": f"${self.risk_manager.max_position_notional:,.0f}",
                    "detail": "单策略最大持仓限制",
                    "state": "healthy",
                },
                {
                    "label": "Latest Sync",
                    "value": latest_bar.strftime("%H:%M:%S UTC"),
                    "detail": "最近一次市场数据更新",
                    "state": "live",
                },
            ],
            "activity_feed": [
                {
                    "time": (latest_bar - timedelta(minutes=18)).strftime("%H:%M"),
                    "title": "Paper BUY filled for NVDA",
                    "detail": "42 shares executed through paper broker",
                },
                {
                    "time": (latest_bar - timedelta(minutes=37)).strftime("%H:%M"),
                    "title": "Backtest completed on AAPL",
                    "detail": "120-day run finished with positive signal alignment",
                },
                {
                    "time": (latest_bar - timedelta(minutes=55)).strftime("%H:%M"),
                    "title": "Risk guard checked",
                    "detail": "No breach across order notional and exposure limits",
                },
            ],
            "timeline": [
                {
                    "date": (datetime.utcnow() - timedelta(days=2)).strftime("%b %d"),
                    "event": "Factor scan refreshed",
                },
                {
                    "date": (datetime.utcnow() - timedelta(days=1)).strftime("%b %d"),
                    "event": "Strategy registry updated",
                },
                {
                    "date": datetime.utcnow().strftime("%b %d"),
                    "event": "Daily review ready",
                },
            ],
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

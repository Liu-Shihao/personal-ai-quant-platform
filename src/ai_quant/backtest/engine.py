from __future__ import annotations

from dataclasses import dataclass

import pandas as pd

from ai_quant.domain import Side
from ai_quant.strategies.base import Strategy


@dataclass(slots=True)
class BacktestResult:
    symbol: str
    total_return: float
    trades: int
    latest_signal: str | None


@dataclass(slots=True)
class BacktestEngine:
    strategy: Strategy
    starting_cash: float = 100000.0

    def run(self, symbol: str, bars: pd.DataFrame) -> BacktestResult:
        signal = self.strategy.generate_signal(symbol, bars)
        latest_signal = signal.side.value if signal else None

        if len(bars) < 2:
            return BacktestResult(symbol=symbol, total_return=0.0, trades=0, latest_signal=latest_signal)

        total_return = (bars["close"].iloc[-1] / bars["close"].iloc[0]) - 1
        trades = 1 if signal and signal.side in {Side.BUY, Side.SELL} else 0
        return BacktestResult(
            symbol=symbol,
            total_return=float(total_return),
            trades=trades,
            latest_signal=latest_signal,
        )

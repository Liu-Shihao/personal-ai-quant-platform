from __future__ import annotations

import pandas as pd

from ai_quant.domain import Side, Signal
from ai_quant.strategies.base import Strategy


class MovingAverageCrossStrategy(Strategy):
    name = "moving_average_cross"

    def __init__(self, fast_window: int = 10, slow_window: int = 30) -> None:
        self.fast_window = fast_window
        self.slow_window = slow_window

    def generate_signal(self, symbol: str, bars: pd.DataFrame) -> Signal | None:
        if len(bars) < self.slow_window:
            return None

        close = bars["close"]
        fast = close.rolling(self.fast_window).mean().iloc[-1]
        slow = close.rolling(self.slow_window).mean().iloc[-1]
        confidence = min(abs(fast - slow) / max(slow, 1e-6), 1.0)

        if fast > slow:
            return Signal(symbol=symbol, side=Side.BUY, confidence=confidence, reason="fast_ma_above_slow_ma")
        if fast < slow:
            return Signal(symbol=symbol, side=Side.SELL, confidence=confidence, reason="fast_ma_below_slow_ma")
        return None

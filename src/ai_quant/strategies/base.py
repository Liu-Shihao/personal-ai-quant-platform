from __future__ import annotations

from abc import ABC, abstractmethod

import pandas as pd

from ai_quant.domain import Signal


class Strategy(ABC):
    name: str

    @abstractmethod
    def generate_signal(self, symbol: str, bars: pd.DataFrame) -> Signal | None:
        raise NotImplementedError

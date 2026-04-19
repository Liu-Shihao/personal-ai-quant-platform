from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum


class Side(str, Enum):
    BUY = "BUY"
    SELL = "SELL"


@dataclass(slots=True)
class Signal:
    symbol: str
    side: Side
    confidence: float
    reason: str
    generated_at: datetime = field(default_factory=datetime.utcnow)


@dataclass(slots=True)
class Position:
    symbol: str
    quantity: float
    average_price: float


@dataclass(slots=True)
class OrderRequest:
    symbol: str
    side: Side
    quantity: float
    limit_price: float | None = None


@dataclass(slots=True)
class OrderResult:
    order_id: str
    accepted: bool
    status: str
    message: str

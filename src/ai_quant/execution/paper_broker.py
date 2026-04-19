from __future__ import annotations

from dataclasses import dataclass, field
from itertools import count

from ai_quant.domain import OrderRequest, OrderResult


@dataclass(slots=True)
class PaperBroker:
    _counter: count = field(default_factory=lambda: count(1))

    def place_order(self, order: OrderRequest) -> OrderResult:
        order_id = f"paper-{next(self._counter)}"
        return OrderResult(
            order_id=order_id,
            accepted=True,
            status="filled",
            message=f"paper order filled for {order.symbol}",
        )

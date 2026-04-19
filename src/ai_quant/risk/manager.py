from __future__ import annotations

from dataclasses import dataclass

from ai_quant.domain import OrderRequest


@dataclass(slots=True)
class RiskManager:
    max_position_notional: float = 20_000.0
    max_order_notional: float = 10_000.0

    def validate_order(self, order: OrderRequest) -> tuple[bool, str]:
        notional = order.quantity * (order.limit_price or 100.0)
        if notional > self.max_order_notional:
            return False, f"order notional {notional:.2f} exceeds max {self.max_order_notional:.2f}"
        return True, "approved"

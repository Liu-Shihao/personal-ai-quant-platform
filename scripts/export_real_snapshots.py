from __future__ import annotations

import json
from pathlib import Path

from ai_quant.config import settings
from ai_quant.data.a_share_repository import AShareRepository
from ai_quant.data.postgres import PostgresStore


SNAPSHOT_DIR = Path(__file__).resolve().parents[1] / "data" / "snapshots"
SYMBOLS = ["600118", "SH000001", "SZ399001", "SZ399006"]
LABELS = {
    "SH000001": "上证指数",
    "SZ399001": "深证成指",
    "SZ399006": "创业板指",
}


def main() -> None:
    SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)
    repo = AShareRepository(PostgresStore(settings.postgres_dsn))

    overview_items = []
    for symbol in SYMBOLS:
        frame = repo.load_daily_bars(symbol, limit=180)
        if frame.empty:
            continue

        payload = {
            "symbol": symbol,
            "bars": [
                {
                    "timestamp": index.strftime("%Y-%m-%d"),
                    "open": float(row["open"]),
                    "high": float(row["high"]),
                    "low": float(row["low"]),
                    "close": float(row["close"]),
                    "volume": int(row["volume"]),
                }
                for index, row in frame.iterrows()
            ],
        }
        (SNAPSHOT_DIR / f"{symbol}.json").write_text(
            json.dumps(payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        if symbol in LABELS and len(payload["bars"]) >= 2:
            latest = payload["bars"][-1]
            previous = payload["bars"][-2]
            change_pct = ((latest["close"] / previous["close"]) - 1) * 100 if previous["close"] else 0.0
            overview_items.append(
                {
                    "symbol": symbol,
                    "label": LABELS[symbol],
                    "close": round(latest["close"], 3),
                    "change_pct": round(change_pct, 2),
                }
            )

    (SNAPSHOT_DIR / "market_overview.json").write_text(
        json.dumps({"items": overview_items}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()

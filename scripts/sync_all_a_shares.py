from __future__ import annotations

import argparse
import json
import os
import time
from datetime import datetime, timedelta

import akshare as ak

from ai_quant.config import settings
from ai_quant.data.a_share_ingestion import AShareIngestionService, normalize_exchange
from ai_quant.data.a_share_repository import AShareRepository
from ai_quant.data.akshare_client import AkshareAStockClient
from ai_quant.data.bootstrap import bootstrap_schema
from ai_quant.data.postgres import PostgresStore


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="同步全部 A 股日线到 PostgreSQL")
    parser.add_argument("--start-date", default=None, help="开始日期，格式 YYYYMMDD")
    parser.add_argument("--end-date", default=None, help="结束日期，格式 YYYYMMDD")
    parser.add_argument("--limit", type=int, default=None, help="仅同步前 N 只股票，便于试跑")
    parser.add_argument("--sleep", type=float, default=0.35, help="每只股票之间的等待秒数，默认 0.35")
    parser.add_argument("--market-prefix", default=None, help="仅同步指定代码前缀，例如 60 或 30")
    parser.add_argument("--disable-proxy", action="store_true", help="同步前清理 HTTP(S)_PROXY 等代理环境变量")
    return parser.parse_args()


def resolve_date_range(args: argparse.Namespace) -> tuple[str, str]:
    end = args.end_date or datetime.utcnow().strftime("%Y%m%d")
    start = args.start_date or (datetime.utcnow() - timedelta(days=420)).strftime("%Y%m%d")
    return start, end


def load_a_share_universe(limit: int | None, market_prefix: str | None) -> list[dict[str, str]]:
    frame = ak.stock_info_a_code_name()
    frame["code"] = frame["code"].astype(str).str.zfill(6)
    frame["name"] = frame["name"].astype(str)

    if market_prefix:
        frame = frame[frame["code"].str.startswith(market_prefix)]

    frame = frame.sort_values("code").reset_index(drop=True)
    if limit:
        frame = frame.head(limit)

    return frame.to_dict(orient="records")


def clear_proxy_env() -> list[str]:
    removed: list[str] = []
    for key in ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]:
        if os.environ.pop(key, None) is not None:
            removed.append(key)
    os.environ["NO_PROXY"] = "*"
    os.environ["no_proxy"] = "*"
    return removed


def main() -> None:
    args = parse_args()
    start_date, end_date = resolve_date_range(args)
    end_date_obj = datetime.strptime(end_date, "%Y%m%d").date()

    removed_proxy_keys = clear_proxy_env() if args.disable_proxy else []

    store = PostgresStore(settings.postgres_dsn)
    bootstrap_schema(store)

    repository = AShareRepository(store=store)
    service = AShareIngestionService(
        client=AkshareAStockClient(),
        repository=repository,
    )

    universe = load_a_share_universe(args.limit, args.market_prefix)
    results: list[dict[str, object]] = []
    success = 0
    failed = 0
    skipped = 0

    print(
        json.dumps(
            {
                "message": "start sync all a shares",
                "count": len(universe),
                "start_date": start_date,
                "end_date": end_date,
                "postgres_dsn": settings.postgres_dsn,
                "disable_proxy": args.disable_proxy,
                "removed_proxy_keys": removed_proxy_keys,
            },
            ensure_ascii=False,
        )
    )

    for index, item in enumerate(universe, start=1):
        symbol = item["code"]
        name = item["name"]
        try:
            latest_trade_date = repository.latest_trade_date(symbol, adjust_type="")
            if latest_trade_date is not None and latest_trade_date >= end_date_obj:
                skipped += 1
                skipped_item = {
                    "status": "skipped",
                    "symbol": symbol,
                    "name": name,
                    "exchange": normalize_exchange(symbol),
                    "index": index,
                    "total": len(universe),
                    "latest_trade_date": latest_trade_date.isoformat(),
                }
                results.append(skipped_item)
                print(json.dumps(skipped_item, ensure_ascii=False))
                continue

            result = service.sync_symbol(
                symbol=symbol,
                start_date=start_date,
                end_date=end_date,
                adjust="",
                profile_override={
                    "symbol": symbol,
                    "name": name,
                    "listing_date": None,
                    "industry": None,
                    "latest_price": None,
                    "total_shares": None,
                    "floating_shares": None,
                    "total_market_value": None,
                    "circulating_market_value": None,
                },
            )
            result["index"] = index
            result["total"] = len(universe)
            results.append(result)
            success += 1
            print(json.dumps({"status": "ok", "symbol": symbol, "name": name, "index": index, "total": len(universe), "rows_written": result["rows_written"]}, ensure_ascii=False))
        except Exception as exc:
            failed += 1
            error = {
                "status": "error",
                "symbol": symbol,
                "name": name,
                "exchange": normalize_exchange(symbol),
                "index": index,
                "total": len(universe),
                "reason": str(exc),
            }
            results.append(error)
            print(json.dumps(error, ensure_ascii=False))

        if args.sleep > 0:
            time.sleep(args.sleep)

    print(
        json.dumps(
            {
                "message": "sync finished",
                "success": success,
                "failed": failed,
                "skipped": skipped,
                "total": len(universe),
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()

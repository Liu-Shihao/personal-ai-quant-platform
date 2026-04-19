from __future__ import annotations

import json

from ai_quant.config import settings
from ai_quant.data.a_share_ingestion import AShareIngestionService
from ai_quant.data.a_share_repository import AShareRepository
from ai_quant.data.akshare_client import AkshareAStockClient
from ai_quant.data.bootstrap import bootstrap_schema
from ai_quant.data.postgres import PostgresStore


def main() -> None:
    store = PostgresStore(settings.postgres_dsn)
    bootstrap_schema(store)

    service = AShareIngestionService(
        client=AkshareAStockClient(),
        repository=AShareRepository(store=store),
    )
    result = service.sync_symbol(
        symbol="600118",
        start_date="20240101",
        end_date="20260418",
        adjust="",
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

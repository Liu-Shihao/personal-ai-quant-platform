from __future__ import annotations

import json

from ai_quant.config import settings
from ai_quant.data.a_share_repository import AShareRepository
from ai_quant.data.bootstrap import bootstrap_schema
from ai_quant.data.index_ingestion import INDEX_PROFILES, IndexIngestionService
from ai_quant.data.postgres import PostgresStore


def main() -> None:
    store = PostgresStore(settings.postgres_dsn)
    bootstrap_schema(store)
    service = IndexIngestionService(repository=AShareRepository(store=store))

    results = []
    for symbol in INDEX_PROFILES:
        results.append(service.sync_index(symbol, start_date="20240101", end_date="20260418"))

    print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

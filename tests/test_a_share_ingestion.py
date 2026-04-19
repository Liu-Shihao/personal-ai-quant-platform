import pandas as pd

from ai_quant.data.a_share_ingestion import (
    normalize_daily_bars,
    normalize_exchange,
    normalize_security_profile,
)


def test_normalize_exchange() -> None:
    assert normalize_exchange("600118") == "SSE"
    assert normalize_exchange("000001") == "SZSE"
    assert normalize_exchange("430001") == "BSE"


def test_normalize_daily_bars() -> None:
    frame = normalize_daily_bars(
        pd.DataFrame(
            [
                {
                    "日期": "2026-04-18",
                    "开盘": 25.1,
                    "收盘": 25.8,
                    "最高": 26.0,
                    "最低": 24.9,
                    "成交量": 123456,
                    "成交额": 4567890,
                    "振幅": 4.2,
                    "涨跌幅": 2.4,
                    "涨跌额": 0.6,
                    "换手率": 1.9,
                }
            ]
        )
    )

    row = frame.iloc[0]
    assert row["trade_date"].isoformat() == "2026-04-18"
    assert row["open"] == 25.1
    assert row["close"] == 25.8
    assert row["volume"] == 123456


def test_normalize_security_profile() -> None:
    profile = normalize_security_profile(
        pd.DataFrame(
            [
                {"item": "股票代码", "value": "600118"},
                {"item": "股票简称", "value": "中国卫星"},
                {"item": "上市时间", "value": "19970908"},
                {"item": "行业", "value": "航天装备Ⅱ"},
                {"item": "最新", "value": 85.93},
            ]
        )
    )

    assert profile["symbol"] == "600118"
    assert profile["name"] == "中国卫星"
    assert profile["listing_date"].isoformat() == "1997-09-08"

"""Exchange-rate stream for LAC currencies.

Three layers, each written to data/fx/:
  1. fred_daily.csv, fred_monthly.csv, fred_annual.csv
     Brazilian real, Mexican peso and Korean won per US dollar, read from the
     jinawinwin/FRED_Exchange repository (Federal Reserve H.10 via FRED). The
     won column allows won-per-real and won-per-peso cross rates.
  2. bis_monthly.csv
     Monthly average US dollar exchange rates for every LAC currency the BIS
     publishes (dataset WS_XRU). Collected on GitHub Actions. If the BIS API
     cannot be reached the existing file is kept.
  3. wdi_fx.csv (written by fetch_wdi.py)
     Official annual average rate (PA.NUS.FCRF), REER and PPP factors.
"""
from __future__ import annotations

import csv
import io
import sys

from lac_common import DATA, countries, http_get, now_utc, update_metadata, write_csv

FRED_RAW = "https://raw.githubusercontent.com/jinawinwin/FRED_Exchange/main/data/{name}"
FRED_COLS = ["BRL", "MXN", "KRW"]

# BIS SDMX REST endpoints, tried in order. Key = FREQ.REF_AREA.CURRENCY.COLLECTION (A = period average)
BIS_URLS = [
    "https://stats.bis.org/api/v1/data/WS_XRU/M.{areas}..A/all?format=csv&detail=dataonly&startPeriod=1990-01",
    "https://stats.bis.org/api/v2/data/dataflow/BIS/WS_XRU/1.0/M.{areas}..A?format=csv&startPeriod=1990-01",
]


def import_fred() -> dict:
    info = {}
    for name, key, out in [("daily_per_usd.csv", "date", "fred_daily.csv"),
                           ("monthly_per_usd.csv", "month", "fred_monthly.csv"),
                           ("annual_per_usd.csv", "year", "fred_annual.csv")]:
        text = http_get(FRED_RAW.format(name=name)).text
        rows = list(csv.DictReader(io.StringIO(text)))
        keep = []
        for r in rows:
            vals = {c: r.get(c, "") for c in FRED_COLS}
            if not any(vals[c] for c in ("BRL", "MXN")):
                continue
            rec = {key: r[key], **vals}
            if "partial" in r:
                rec["partial"] = r["partial"]
            keep.append(rec)
        fields = [key] + (["partial"] if rows and "partial" in rows[0] else []) + FRED_COLS
        write_csv(DATA / "fx" / out, keep, fields)
        info[out] = {"rows": len(keep), "first": keep[0][key] if keep else None,
                     "last": keep[-1][key] if keep else None}
        print(f"wrote data/fx/{out} ({len(keep)} rows, last {info[out]['last']})")
    return info


def fetch_bis() -> dict | None:
    iso2 = {c["iso2"]: c for c in countries()}
    areas = "+".join(sorted(iso2))
    last_err = None
    for tpl in BIS_URLS:
        url = tpl.format(areas=areas)
        try:
            text = http_get(url, timeout=120, retries=3).text
        except RuntimeError as e:
            last_err = e
            continue
        reader = csv.DictReader(io.StringIO(text))
        cols = {c.upper(): c for c in (reader.fieldnames or [])}
        need = ["REF_AREA", "CURRENCY", "TIME_PERIOD", "OBS_VALUE"]
        if not all(n in cols for n in need):
            last_err = RuntimeError(f"unexpected columns {reader.fieldnames}")
            continue
        out = []
        for r in reader:
            area = (r[cols["REF_AREA"]] or "").split(":")[0]
            val = r[cols["OBS_VALUE"]]
            if area in iso2 and val not in ("", "NaN", None):
                out.append({"iso3": iso2[area]["iso3"], "currency": r[cols["CURRENCY"]].split(":")[0],
                            "month": r[cols["TIME_PERIOD"]][:7], "lcu_per_usd": val})
        if not out:
            last_err = RuntimeError("no LAC observations in the BIS response")
            continue
        out.sort(key=lambda r: (r["iso3"], r["month"]))
        write_csv(DATA / "fx" / "bis_monthly.csv", out, ["iso3", "currency", "month", "lcu_per_usd"])
        n = len({r["iso3"] for r in out})
        print(f"wrote data/fx/bis_monthly.csv ({len(out)} rows, {n} economies)")
        return {"rows": len(out), "economies": n, "last": max(r["month"] for r in out), "url": url}
    print(f"BIS exchange rates not collected ({last_err}). Existing file kept.", file=sys.stderr)
    return None


def main() -> int:
    ok = True
    try:
        fred = import_fred()
        update_metadata("fx_fred", {"fetched_at": now_utc(), "source": "jinawinwin/FRED_Exchange (FRED H.10)",
                                    "source_url": "https://github.com/jinawinwin/FRED_Exchange", "files": fred})
    except Exception as e:  # noqa: BLE001
        print(f"FRED_Exchange import failed: {e}", file=sys.stderr)
        ok = False
    bis = fetch_bis()
    if bis:
        update_metadata("fx_bis", {"fetched_at": now_utc(), "source": "BIS US dollar exchange rates (WS_XRU)",
                                   "source_url": "https://data.bis.org/topics/XRU", **bis})
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

"""Collect World Development Indicators for the 33 LAC economies and comparators.

Sources, tried in order (``--source auto``):
  1. World Bank Indicators API v2 (api.worldbank.org), the primary source.
  2. Gapminder Open Numbers mirror of WDI on GitHub, used only when the API
     cannot be reached. The mirror is refreshed by Gapminder a few times a year.

Output, one long file per stream (``data/<stream>/wdi_<stream>.csv``):
  iso3, year, key, value
Indicators and their stream are listed in ``config/indicators.csv``.
"""
from __future__ import annotations

import argparse
import csv
import io
import sys
from datetime import date

from lac_common import (DATA, all_codes, http_get, indicators, now_utc,
                        update_metadata, write_csv, fnum)

WB_API = "https://api.worldbank.org/v2/country/{countries}/indicator/{code}"
MIRROR = ("https://raw.githubusercontent.com/open-numbers/"
          "ddf--open_numbers--world_development_indicators/master/datapoints/"
          "ddf--datapoints--{name}--by--{dim}--time.csv")
FIRST_YEAR = 1960


def fetch_api(code: str, isos: list[str]) -> list[tuple[str, int, float]]:
    """All years for one indicator from the World Bank API."""
    url = WB_API.format(countries=";".join(isos), code=code)
    params = {"format": "json", "per_page": 20000,
              "date": f"{FIRST_YEAR}:{date.today().year}"}
    out, page, pages = [], 1, 1
    while page <= pages:
        params["page"] = page
        js = http_get(url, params=params, expect_json=True).json()
        if not isinstance(js, list) or len(js) < 2:
            msg = js[0].get("message") if isinstance(js, list) and js else js
            raise RuntimeError(f"unexpected API response for {code}: {msg}")
        pages = int(js[0].get("pages", 1) or 1)
        for row in js[1] or []:
            v = fnum(row.get("value"))
            iso = row.get("countryiso3code") or ""
            if v is None or not iso:
                continue
            out.append((iso, int(row["date"]), v))
        page += 1
    return out


def fetch_mirror(code: str, isos: list[str]) -> list[tuple[str, int, float]]:
    """Same indicator from the Open Numbers WDI mirror (geo files plus the world file)."""
    name = code.lower().replace(".", "_")
    want = {i.lower(): i for i in isos}
    out = []
    for dim in ("geo", "global"):
        try:
            text = http_get(MIRROR.format(name=name, dim=dim), retries=3).text
        except RuntimeError:
            if dim == "geo":
                raise
            continue
        for row in csv.DictReader(io.StringIO(text)):
            key = row.get("geo") or row.get("global") or ""
            if dim == "global":
                iso = "WLD" if key == "world" and "WLD" in isos else None
            else:
                iso = want.get(key)
            v = fnum(row.get(name))
            if iso and v is not None:
                out.append((iso, int(row["time"]), v))
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", choices=["auto", "api", "mirror"], default="auto")
    args = ap.parse_args()

    isos = all_codes()
    inds = indicators()
    source = args.source
    if source == "auto":
        try:
            fetch_api(inds[0]["code"], ["BRA"])
            source = "api"
        except Exception as e:  # noqa: BLE001
            print(f"World Bank API unreachable ({e}), using the GitHub mirror", file=sys.stderr)
            source = "mirror"

    by_stream: dict[str, list[dict]] = {}
    missing, counts = [], {}
    for ind in inds:
        try:
            rows = fetch_api(ind["code"], isos) if source == "api" else fetch_mirror(ind["code"], isos)
        except Exception as e:  # noqa: BLE001
            print(f"  {ind['key']:<14} {ind['code']:<22} failed: {e}", file=sys.stderr)
            missing.append(ind["key"])
            continue
        counts[ind["key"]] = len(rows)
        last = max((y for _, y, _ in rows), default=None)
        print(f"  {ind['key']:<14} {ind['code']:<22} {len(rows):>6} obs, latest {last}")
        lst = by_stream.setdefault(ind["stream"], [])
        for iso, y, v in rows:
            lst.append({"iso3": iso, "year": y, "key": ind["key"], "value": f"{v:.10g}"})

    if not by_stream:
        print("No indicator could be collected, existing files are kept.", file=sys.stderr)
        return 1

    for stream, rows in by_stream.items():
        # keep previously collected series for indicators that failed this time
        path = DATA / stream / f"wdi_{stream}.csv"
        failed_here = {i["key"] for i in inds if i["stream"] == stream and i["key"] in missing}
        if failed_here and path.exists():
            with open(path, newline="", encoding="utf-8") as f:
                rows += [r for r in csv.DictReader(f) if r["key"] in failed_here]
        rows.sort(key=lambda r: (r["key"], r["iso3"], int(r["year"])))
        write_csv(path, rows, ["iso3", "year", "key", "value"])
        print(f"wrote {path.relative_to(DATA.parent)} ({len(rows)} rows)")

    update_metadata("wdi", {
        "fetched_at": now_utc(),
        "source": "World Bank Indicators API" if source == "api" else "Open Numbers WDI mirror on GitHub",
        "source_url": "https://api.worldbank.org/v2/" if source == "api"
        else "https://github.com/open-numbers/ddf--open_numbers--world_development_indicators",
        "indicators": len(counts), "failed": missing,
    })
    return 0


if __name__ == "__main__":
    sys.exit(main())

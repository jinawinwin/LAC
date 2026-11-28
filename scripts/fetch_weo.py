"""IMF World Economic Outlook figures and projections for LAC (IMF DataMapper API).

Output: data/macro/imf_weo.csv with iso3, year, key, value.
The WEO edition is read from the API's indicator metadata and stored in
data/metadata.json. Cuba is not covered by the WEO. Collected on GitHub
Actions. If the API cannot be reached the existing file is kept.
"""
from __future__ import annotations

import re
import sys

from lac_common import DATA, all_codes, http_get, now_utc, update_metadata, write_csv, fnum

API = "https://www.imf.org/external/datamapper/api/v1"
WEO = {
    # key in the dashboard: IMF indicator code
    "weo_gdp_usd": "NGDPD",          # GDP, current prices, US$ billion
    "weo_gdppc_usd": "NGDPDPC",      # GDP per capita, current prices, US$
    "weo_gdp_ppp": "PPPGDP",         # GDP, current prices, PPP, intl$ billion
    "weo_gdppc_ppp": "PPPPC",        # GDP per capita, PPP, intl$
    "weo_growth": "NGDP_RPCH",       # real GDP growth, %
    "weo_inflation": "PCPIPCH",      # inflation, average consumer prices, %
    "weo_unemp": "LUR",              # unemployment rate, %
    "weo_debt": "GGXWDG_NGDP",       # general government gross debt, % of GDP
    "weo_cab": "BCA_NGDPD",          # current account balance, % of GDP
}


def main() -> int:
    want = set(all_codes())
    edition = None
    try:
        meta = http_get(f"{API}/indicators", expect_json=True).json().get("indicators", {})
        src = (meta.get("NGDPD") or {}).get("source") or ""
        m = re.search(r"(April|October)\s+(\d{4})", src)
        edition = f"{m.group(1)} {m.group(2)}" if m else (src or None)
    except Exception as e:  # noqa: BLE001
        print(f"IMF indicator metadata unavailable ({e})", file=sys.stderr)

    rows, failed = [], []
    for i, (key, code) in enumerate(WEO.items()):
        try:
            js = http_get(f"{API}/{code}", expect_json=True, timeout=120, retries=4 if i else 2).json()
            series = (js.get("values") or {}).get(code) or {}
        except Exception as e:  # noqa: BLE001
            print(f"  {code} failed: {e}", file=sys.stderr)
            failed.append(key)
            if i == 0:
                print("IMF API unreachable, skipping the remaining indicators.", file=sys.stderr)
                break
            continue
        n = 0
        for iso, years in series.items():
            if iso not in want:
                continue
            for y, v in years.items():
                v = fnum(v)
                if v is not None and y.isdigit():
                    rows.append({"iso3": iso, "year": int(y), "key": key, "value": f"{v:.10g}"})
                    n += 1
        print(f"  {key:<14} {code:<12} {n:>6} obs")

    if not rows:
        print("IMF WEO not collected. Existing file kept.", file=sys.stderr)
        return 0  # optional stream, do not fail the workflow
    rows.sort(key=lambda r: (r["key"], r["iso3"], r["year"]))
    write_csv(DATA / "macro" / "imf_weo.csv", rows, ["iso3", "year", "key", "value"])
    proj = None
    if edition and edition.split()[-1].isdigit():
        proj = int(edition.split()[-1])  # WEO projections start in the edition year
    update_metadata("imf_weo", {"fetched_at": now_utc(), "source": "IMF World Economic Outlook (DataMapper API)",
                                "source_url": "https://www.imf.org/external/datamapper/", "edition": edition,
                                "projection_from": proj, "failed": failed, "rows": len(rows)})
    print(f"wrote data/macro/imf_weo.csv ({len(rows)} rows, edition {edition})")
    return 0


if __name__ == "__main__":
    sys.exit(main())

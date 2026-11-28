"""Combine the WDI streams into a research panel and compute regional aggregates.

Outputs:
  data/panel/lac_panel_wide.csv   one row per economy and year, one column per indicator key
                                  (33 LAC economies and comparators), ready for R, Stata or Python
  data/panel/lac_aggregates.csv   LAC (33 economies) and the three subregions

Aggregation rules (column ``agg`` in config/indicators.csv):
  sum     sum of member values
  ratio   sum of the numerator over sum of the denominator (times ``mult``),
          for example manufacturing value added as a share of GDP
  growth  growth of the summed constant-price series, members with both years only
  none    not aggregated (country values only)
An aggregate is published only when the members with data hold at least
COVERAGE_MIN of the region's population in that year.
"""
from __future__ import annotations

import collections
import csv

from lac_common import DATA, STREAMS, countries, indicators, write_csv

COVERAGE_MIN = 0.90


def load_wdi() -> dict:
    vals: dict = collections.defaultdict(dict)  # (key, iso3) -> {year: value}
    for s in STREAMS:
        p = DATA / s / f"wdi_{s}.csv"
        if not p.exists():
            continue
        with open(p, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                vals[(r["key"], r["iso3"])][int(r["year"])] = float(r["value"])
    return vals


def main() -> None:
    inds = indicators()
    keys = [i["key"] for i in inds]
    vals = load_wdi()
    cs = countries()
    regions = {"LAC": [c["iso3"] for c in cs]}
    for c in cs:
        regions.setdefault(c["subregion"], []).append(c["iso3"])

    isos = sorted({iso for (_, iso) in vals})
    years = sorted({y for d in vals.values() for y in d})

    wide = []
    for iso in isos:
        for y in years:
            row = {"iso3": iso, "year": y}
            has = False
            for k in keys:
                v = vals.get((k, iso), {}).get(y)
                if v is not None:
                    row[k] = f"{v:.10g}"
                    has = True
            if has:
                wide.append(row)
    write_csv(DATA / "panel" / "lac_panel_wide.csv", wide, ["iso3", "year"] + keys)
    print(f"wrote data/panel/lac_panel_wide.csv ({len(wide)} rows, {len(keys)} indicators)")

    pop = lambda iso, y: vals.get(("pop", iso), {}).get(y)  # noqa: E731
    agg_rows = []
    for reg, members in regions.items():
        for y in years:
            tot_pop = sum(pop(m, y) or 0 for m in members)
            if not tot_pop:
                continue
            for ind in inds:
                k, how = ind["key"], ind["agg"]
                used, value = [], None
                if how == "sum":
                    xs = [(m, vals.get((k, m), {}).get(y)) for m in members]
                    used = [m for m, v in xs if v is not None]
                    value = sum(v for _, v in xs if v is not None) if used else None
                elif how == "ratio":
                    num, den, mult = ind["num"], ind["den"], float(ind["mult"] or 1)
                    pairs = [(m, vals.get((num, m), {}).get(y), vals.get((den, m), {}).get(y)) for m in members]
                    pairs = [(m, a, b) for m, a, b in pairs if a is not None and b]
                    used = [m for m, _, _ in pairs]
                    if used:
                        value = sum(a for _, a, _ in pairs) / sum(b for _, _, b in pairs) * mult
                elif how == "growth":
                    base = ind["num"]
                    pairs = [(m, vals.get((base, m), {}).get(y), vals.get((base, m), {}).get(y - 1)) for m in members]
                    pairs = [(m, a, b) for m, a, b in pairs if a is not None and b]
                    used = [m for m, _, _ in pairs]
                    if used:
                        value = (sum(a for _, a, _ in pairs) / sum(b for _, _, b in pairs) - 1) * 100
                if value is None:
                    continue
                cov = sum(pop(m, y) or 0 for m in used) / tot_pop
                if k == "pop":
                    cov = len(used) / len(members)
                if cov < COVERAGE_MIN:
                    continue
                agg_rows.append({"region": reg, "year": y, "key": k, "value": f"{value:.10g}",
                                 "coverage": f"{cov:.3f}", "members": len(used)})
    write_csv(DATA / "panel" / "lac_aggregates.csv", agg_rows,
              ["region", "year", "key", "value", "coverage", "members"])
    print(f"wrote data/panel/lac_aggregates.csv ({len(agg_rows)} rows)")


if __name__ == "__main__":
    main()

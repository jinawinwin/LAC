"""Build the dashboard data files (docs/data/*.json) from the collected streams.

  meta.json   countries, groups, indicator definitions, source status
  wdi.json    WDI series 1990 onwards for economies, comparators and aggregates
  weo.json    IMF WEO figures and projections (when data/macro/imf_weo.csv exists)
  fx.json     FRED daily and monthly rates (BRL, MXN, KRW) and BIS monthly rates
  tiva.json   OECD TiVA participation, industry, source and destination tables
"""
from __future__ import annotations

import csv
import json
import math
from collections import defaultdict

from lac_common import (CONFIG, DATA, DOCS_DATA, STREAMS, comparators, countries,
                        indicators, load_metadata, now_utc, read_csv, subregions)

WDI_FROM = 1990
FX_DAILY_FROM = "2010-01-01"
REGIONS = [
    {"code": "LAC", "ko": "중남미·카리브 33개국", "en": "Latin America & Caribbean (33)"},
    {"code": "SA", "ko": "남미", "en": "South America"},
    {"code": "MCA", "ko": "멕시코·중미", "en": "Mexico & Central America"},
    {"code": "CAR", "ko": "카리브", "en": "Caribbean"},
]


def sig(v: float | None, n: int = 5):
    if v is None or not math.isfinite(v):
        return None
    if v == 0:
        return 0
    d = n - int(math.floor(math.log10(abs(v)))) - 1
    r = round(v, max(d, 0))
    return int(r) if float(r).is_integer() and abs(r) >= 1e4 else r


def dump(name: str, obj) -> None:
    DOCS_DATA.mkdir(parents=True, exist_ok=True)
    p = DOCS_DATA / name
    p.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote docs/data/{name} ({p.stat().st_size / 1024:.0f} KB)")


def build_wdi(inds: list[dict]) -> dict:
    scale = {i["key"]: float(i["scale"] or 1) for i in inds}
    vals: dict = defaultdict(lambda: defaultdict(dict))
    last_year = WDI_FROM
    for s in STREAMS:
        p = DATA / s / f"wdi_{s}.csv"
        if not p.exists():
            continue
        for r in read_csv(p):
            y = int(r["year"])
            if y >= WDI_FROM:
                vals[r["key"]][r["iso3"]][y] = float(r["value"]) / scale[r["key"]]
                last_year = max(last_year, y)
    agg = DATA / "panel" / "lac_aggregates.csv"
    if agg.exists():
        for r in read_csv(agg):
            y = int(r["year"])
            if y >= WDI_FROM:
                vals[r["key"]][r["region"]][y] = float(r["value"]) / scale[r["key"]]
    years = list(range(WDI_FROM, last_year + 1))
    series = {k: {iso: [sig(d.get(y)) for y in years] for iso, d in by_iso.items()}
              for k, by_iso in vals.items()}
    latest = {}
    for k, by_iso in vals.items():
        lys = [max(d) for iso, d in by_iso.items() if d and iso not in {"LAC", "SA", "MCA", "CAR", "WLD"}]
        latest[k] = max(lys) if lys else None
    return {"years": years, "s": series, "latest": latest}


def build_weo(meta: dict) -> dict | None:
    p = DATA / "macro" / "imf_weo.csv"
    if not p.exists():
        return None
    s: dict = defaultdict(lambda: defaultdict(dict))
    for r in read_csv(p):
        y = int(r["year"])
        if y >= 2015:
            s[r["key"]][r["iso3"]][str(y)] = sig(float(r["value"]))
    info = meta.get("streams", {}).get("imf_weo", {})
    return {"edition": info.get("edition"), "projection_from": info.get("projection_from"), "s": s}


def build_fx() -> dict:
    out: dict = {}
    p = DATA / "fx" / "fred_daily.csv"
    if p.exists():
        rows = [r for r in read_csv(p) if r["date"] >= FX_DAILY_FROM]
        out["daily"] = {"dates": [r["date"] for r in rows],
                        **{c: [sig(float(r[c]), 6) if r[c] else None for r in rows] for c in ("BRL", "MXN", "KRW")}}
    p = DATA / "fx" / "fred_monthly.csv"
    if p.exists():
        rows = read_csv(p)
        out["monthly"] = {"months": [r["month"] for r in rows],
                          **{c: [sig(float(r[c]), 6) if r[c] else None for r in rows] for c in ("BRL", "MXN", "KRW")}}
    p = DATA / "fx" / "bis_monthly.csv"
    if p.exists():
        bis: dict = defaultdict(lambda: {"m": [], "v": []})
        for r in read_csv(p):
            bis[r["iso3"]]["m"].append(r["month"])
            bis[r["iso3"]]["v"].append(sig(float(r["lcu_per_usd"]), 6))
        out["bis"] = bis
    return out


def build_tiva() -> dict | None:
    gdir = DATA / "gvc"
    if not (gdir / "tiva_participation.csv").exists():
        return None
    part = read_csv(gdir / "tiva_participation.csv")
    years = sorted({int(r["year"]) for r in part})
    P: dict = defaultdict(lambda: defaultdict(dict))
    for r in part:
        if r["iso3"] == "W":
            continue
        for m in ("back", "fwd", "gvc", "dva_sh", "int_sh", "EXGR"):
            v = r.get(m)
            if v not in ("", None):
                val = float(v) / (1000 if m == "EXGR" else 1)  # EXGR in US$ bn
                P[m][r["activity"]].setdefault(r["iso3"], [None] * len(years))
                P[m][r["activity"]][r["iso3"]][years.index(int(r["year"]))] = sig(val)

    ind = read_csv(gdir / "tiva_industry.csv")
    ind_years = sorted({int(r["year"]) for r in ind})
    I: dict = defaultdict(lambda: defaultdict(dict))  # metric -> iso3 -> act -> [by year]
    tot = {(r["iso3"], int(r["year"])): float(r["EXGR"]) for r in ind if r["activity"] == "_T" and r["EXGR"]}
    for r in ind:
        y = int(r["year"])
        key = (r["iso3"], r["activity"])
        if r["back"]:
            I["back"][r["iso3"]].setdefault(r["activity"], [None] * len(ind_years))[ind_years.index(y)] = sig(float(r["back"]), 4)
        if r["EXGR"] and tot.get((r["iso3"], y)):
            I["exsh"][r["iso3"]].setdefault(r["activity"], [None] * len(ind_years))[ind_years.index(y)] = \
                sig(float(r["EXGR"]) / tot[(r["iso3"], y)] * 100, 4)
        del key

    def group_table(name: str, col: str) -> dict:
        rows = read_csv(gdir / name)
        yrs = sorted({int(r["year"]) for r in rows})
        T: dict = defaultdict(lambda: defaultdict(dict))
        for r in rows:
            T[r["activity"]][r["iso3"]].setdefault(str(r["year"]), {})[r["group"]] = sig(float(r["share"]), 4)
        return {"years": yrs, "s": T}

    acts = read_csv(CONFIG / "tiva_activities.csv")
    return {
        "years": years, "part": P,
        "ind": {"years": ind_years, "s": I},
        "src": group_table("tiva_fva_sources.csv", "share"),
        "dst": group_table("tiva_va_destinations.csv", "share"),
        "groups": [
            {"code": "USA", "ko": "미국", "en": "United States"},
            {"code": "CHN", "ko": "중국", "en": "China"},
            {"code": "EU27", "ko": "EU 27", "en": "EU 27"},
            {"code": "LAC", "ko": "TiVA 내 다른 중남미", "en": "Other LAC in TiVA"},
            {"code": "KOR", "ko": "한국", "en": "Korea"},
            {"code": "JPN", "ko": "일본", "en": "Japan"},
            {"code": "OTH", "ko": "기타", "en": "Other"},
        ],
        "acts": [{"code": a["code"], "ko": a["name_ko"], "en": a["name_en"]} for a in acts],
    }


def main() -> None:
    inds = indicators()
    meta = load_metadata()
    wdi = build_wdi(inds)
    weo = build_weo(meta)
    fx = build_fx()
    tiva = build_tiva()

    cs = [{"iso3": c["iso3"], "ko": c["name_ko"], "en": c["name_en"], "sub": c["subregion"],
           "cur": c["currency"], "tiva": c["tiva"] == "1"} for c in countries()]
    comp = [{"iso3": c["iso3"], "ko": c["name_ko"], "en": c["name_en"]} for c in comparators()]
    dump("meta.json", {
        "built_at": now_utc(),
        "countries": cs, "comparators": comp,
        "subregions": [{"code": s["code"], "ko": s["name_ko"], "en": s["name_en"]} for s in subregions()],
        "regions": REGIONS,
        "indicators": [{"key": i["key"], "stream": i["stream"], "code": i["code"], "ko": i["label_ko"],
                        "en": i["label_en"], "uko": i["unit_ko"], "uen": i["unit_en"], "dec": int(i["decimals"]),
                        "agg": i["agg"]} for i in inds],
        "latest": wdi["latest"],
        "sources": meta.get("streams", {}),
        "has": {"weo": weo is not None, "bis": "bis" in fx, "tiva": tiva is not None},
    })
    dump("wdi.json", {"years": wdi["years"], "s": wdi["s"]})
    if weo:
        dump("weo.json", weo)
    dump("fx.json", fx)
    if tiva:
        dump("tiva.json", tiva)


if __name__ == "__main__":
    main()

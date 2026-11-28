"""GVC stream: OECD TiVA 2025 indicators for the LAC economies covered by TiVA.

Reads the processed files of the jinawinwin/OECD_TiVA_GVC repository (raw
GitHub URLs by default, or a local clone with --local PATH) and writes:

  data/gvc/tiva_participation.csv  backward, forward and GVC participation,
                                   domestic value added share, all industries
                                   and manufacturing (LAC economies and comparators)
  data/gvc/tiva_industry.csv       gross exports, foreign and domestic value added
                                   in exports by industry (LAC economies)
  data/gvc/tiva_fva_sources.csv    foreign value added in gross exports by source
                                   group (who supplies the inputs)
  data/gvc/tiva_va_destinations.csv domestic value added absorbed in foreign final
                                   demand by destination group (who consumes it)

TiVA 2025 covers Argentina, Brazil, Chile, Colombia, Costa Rica, Mexico and Peru.
The other LAC economies are part of the TiVA rest of the world (WXD).
"""
from __future__ import annotations

import argparse
import io
import json
import sys
from pathlib import Path

import pandas as pd
import requests

from lac_common import DATA, USER_AGENT, countries, now_utc, update_metadata

RAW = "https://raw.githubusercontent.com/jinawinwin/OECD_TiVA_GVC/main/data/processed/{name}"
COMPARATORS = ["KOR", "CHN", "USA", "W"]
EU27 = ["AUT", "BEL", "BGR", "HRV", "CYP", "CZE", "DNK", "EST", "FIN", "FRA", "DEU", "GRC", "HUN", "IRL",
        "ITA", "LVA", "LTU", "LUX", "MLT", "NLD", "POL", "PRT", "ROU", "SVK", "SVN", "ESP", "SWE"]
GROUP_ORDER = ["USA", "CHN", "EU27", "LAC", "KOR", "JPN", "OTH"]
MANUF = ["C10T12", "C13T15", "C16", "C17_18", "C19", "C20", "C21", "C22", "C23", "C241_2431",
         "C242_2432", "C25", "C26", "C27", "C28", "C29", "C301", "C302T309", "C31T33"]
INDUSTRY_ACTS = ["_T", "A", "B", "C", "GTT"] + MANUF


def load(name: str, local: Path | None) -> bytes:
    if local:
        return (local / "data" / "processed" / name).read_bytes()
    r = requests.get(RAW.format(name=name), timeout=300, headers={"User-Agent": USER_AGENT})
    r.raise_for_status()
    return r.content


def group_of(area: str, lac: set[str]) -> str:
    if area in ("USA", "CHN", "KOR", "JPN"):
        return area
    if area in EU27:
        return "EU27"
    if area in lac:
        return "LAC"
    return "OTH"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--local", type=Path, help="path to a local clone of OECD_TiVA_GVC")
    args = ap.parse_args()

    lac = {c["iso3"] for c in countries() if c["tiva"] == "1"}
    out = DATA / "gvc"
    out.mkdir(parents=True, exist_ok=True)

    manifest = json.loads(load("manifest.json", args.local))
    summ = pd.read_csv(io.BytesIO(load("country_summary.csv", args.local)))
    part = summ[summ["area"].isin(sorted(lac) + COMPARATORS)].copy()
    part = part.rename(columns={"area": "iso3"})
    part.to_csv(out / "tiva_participation.csv", index=False, float_format="%.4f")
    print(f"wrote data/gvc/tiva_participation.csv ({len(part)} rows)")

    lv = pd.read_parquet(io.BytesIO(load("tiva_levels.parquet", args.local)))
    lv = lv[lv["REF_AREA"].isin(lac) & lv["ACTIVITY"].isin(INDUSTRY_ACTS)
            & lv["MEASURE"].isin(["EXGR", "EXGR_DVA", "EXGR_FVA", "VALU"])]
    ind = (lv.pivot_table(index=["REF_AREA", "ACTIVITY", "year"], columns="MEASURE", values="value")
             .reset_index().rename(columns={"REF_AREA": "iso3", "ACTIVITY": "activity"}))
    ind["back"] = ind["EXGR_FVA"] / ind["EXGR"] * 100
    ind.loc[ind["EXGR"] <= 0, "back"] = None
    ind.to_csv(out / "tiva_industry.csv", index=False, float_format="%.4f")
    print(f"wrote data/gvc/tiva_industry.csv ({len(ind)} rows)")

    ob = pd.read_parquet(io.BytesIO(load("tiva_origin_backward.parquet", args.local)))
    ob = ob[ob["EXPORTING_AREA"].isin(lac) & (ob["VALUE_ADDED_SOURCE_ACTIVITY"] == "_T")
            & ob["EXPORTING_ACTIVITY"].isin(["_T", "C"])]
    ob = ob[ob["VALUE_ADDED_SOURCE_AREA"] != ob["EXPORTING_AREA"]]  # foreign sources only
    ob = ob.assign(group=[group_of(a, lac) for a in ob["VALUE_ADDED_SOURCE_AREA"]])
    fva = (ob.groupby(["EXPORTING_AREA", "EXPORTING_ACTIVITY", "year", "group"])["value"].sum()
             .reset_index().rename(columns={"EXPORTING_AREA": "iso3", "EXPORTING_ACTIVITY": "activity",
                                            "value": "fva_usd_mn"}))
    fva["share"] = fva["fva_usd_mn"] / fva.groupby(["iso3", "activity", "year"])["fva_usd_mn"].transform("sum") * 100
    fva["group"] = pd.Categorical(fva["group"], GROUP_ORDER, ordered=True)
    fva = fva.sort_values(["iso3", "activity", "year", "group"])
    fva.to_csv(out / "tiva_fva_sources.csv", index=False, float_format="%.4f")
    print(f"wrote data/gvc/tiva_fva_sources.csv ({len(fva)} rows)")

    de = pd.read_parquet(io.BytesIO(load("tiva_destination.parquet", args.local)))
    de = de[de["REF_AREA"].isin(lac) & (de["MEASURE"] == "FFD_DVA") & de["ACTIVITY"].isin(["_T", "C"])]
    de = de[de["COUNTERPART_AREA"] != de["REF_AREA"]]
    de = de.assign(group=[group_of(a, lac) for a in de["COUNTERPART_AREA"]])
    dst = (de.groupby(["REF_AREA", "ACTIVITY", "year", "group"])["value"].sum().reset_index()
             .rename(columns={"REF_AREA": "iso3", "ACTIVITY": "activity", "value": "dva_ffd_usd_mn"}))
    dst["share"] = dst["dva_ffd_usd_mn"] / dst.groupby(["iso3", "activity", "year"])["dva_ffd_usd_mn"].transform("sum") * 100
    dst["group"] = pd.Categorical(dst["group"], GROUP_ORDER, ordered=True)
    dst = dst.sort_values(["iso3", "activity", "year", "group"])
    dst.to_csv(out / "tiva_va_destinations.csv", index=False, float_format="%.4f")
    print(f"wrote data/gvc/tiva_va_destinations.csv ({len(dst)} rows)")

    update_metadata("tiva", {
        "fetched_at": now_utc(), "source": "jinawinwin/OECD_TiVA_GVC (OECD TiVA)",
        "source_url": "https://github.com/jinawinwin/OECD_TiVA_GVC",
        "edition": manifest.get("edition"), "oecd_fetched_at": manifest.get("fetched_at"),
        "years": [int(part["year"].min()), int(part["year"].max())],
        "economies": sorted(lac),
    })
    return 0


if __name__ == "__main__":
    sys.exit(main())

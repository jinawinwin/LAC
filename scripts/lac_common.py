"""Shared helpers for the LAC macro data pipeline.

Paths, configuration loading, HTTP with retries and small CSV helpers used by
every fetch and build script.
"""
from __future__ import annotations

import csv
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "config"
DATA = ROOT / "data"
DOCS_DATA = ROOT / "docs" / "data"

# Streams are stored in separate folders under data/
STREAMS = ["macro", "structure", "trade", "investment", "fx", "gvc", "society"]

USER_AGENT = "jinawinwin-LAC-data/1.0 (+https://github.com/jinawinwin/LAC)"


def now_utc() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def read_csv(path: Path) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def write_csv(path: Path, rows: list[dict], fields: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in fields})


def countries() -> list[dict]:
    return read_csv(CONFIG / "countries.csv")


def comparators() -> list[dict]:
    return read_csv(CONFIG / "comparators.csv")


def subregions() -> list[dict]:
    return read_csv(CONFIG / "subregions.csv")


def indicators() -> list[dict]:
    return read_csv(CONFIG / "indicators.csv")


def lac_codes() -> list[str]:
    return [c["iso3"] for c in countries()]


def all_codes() -> list[str]:
    return lac_codes() + [c["iso3"] for c in comparators()]


def http_get(url: str, *, params=None, timeout=90, retries=5, expect_json=False):
    """GET with retries and backoff. Returns the Response, raises after the last try."""
    last = None
    for attempt in range(retries):
        try:
            r = requests.get(url, params=params, timeout=timeout,
                             headers={"User-Agent": USER_AGENT})
            if r.status_code == 429 or r.status_code >= 500:
                wait = int(r.headers.get("Retry-After", 0) or 0) or 5 * (attempt + 1)
                time.sleep(min(wait, 60))
                last = RuntimeError(f"HTTP {r.status_code} for {r.url}")
                continue
            r.raise_for_status()
            if expect_json:
                r.json()  # validate
            return r
        except (requests.RequestException, ValueError) as e:  # ValueError from bad JSON
            last = e
            time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"GET failed after {retries} tries: {url} ({last})")


def load_metadata() -> dict:
    p = DATA / "metadata.json"
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    return {"streams": {}}


def save_metadata(meta: dict) -> None:
    p = DATA / "metadata.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(meta, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def update_metadata(key: str, info: dict) -> None:
    meta = load_metadata()
    meta.setdefault("streams", {})[key] = info
    meta["updated_at"] = now_utc()
    save_metadata(meta)


def fnum(v) -> float | None:
    if v is None or v == "":
        return None
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if x == x else None  # drop NaN


def env_flag(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in {"1", "true", "yes"}

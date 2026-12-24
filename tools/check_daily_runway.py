#!/usr/bin/env python3
"""Fail while there is still time to act if Daily Trick pages or their link-preview images are
about to run out. Runs weekly in .github/workflows/daily-runway.yml; GitHub emails the owner.

    python3 tools/check_daily_runway.py
"""
from __future__ import annotations

import datetime as dt
import json

import build_daily as b

PAGE_DAYS = 30
IMAGE_DAYS = 7


def last(slug: str, start: int, path) -> int:
    """The last number from `start` on with no gap (start - 1 if even that one is missing)."""
    n = start
    while path(slug, n).exists():
        n += 1
    return n - 1


def problems(today: dt.date) -> list[str]:
    epoch = json.loads((b.DAILY / "data" / "spades" / "index.json").read_text())["epochDay"]
    now = (today - b.EPOCH_DATE).days - epoch + 1
    out = []
    for g in b.GAMES:
        pages = last(g["slug"], now, lambda s, n: b.DAILY / s / str(n) / "index.html")
        images = last(g["slug"], now, lambda s, n: b.DAILY / "og" / f"{s}-{n}.jpg")
        if pages < now + PAGE_DAYS:
            out.append(f"{g['title']}: puzzle pages end at #{pages} (today is #{now}). "
                       "Export more puzzles, then run tools/build_daily.py.")
        if images < now + IMAGE_DAYS:
            out.append(f"{g['title']}: link-preview images end at #{images} (today is #{now}). On a Mac run "
                       f"tools/render_daily_images.py --from {images + 1} --to {now + 45}, then tools/build_daily.py.")
    return out


if __name__ == "__main__":
    found = problems(dt.date.today())
    print("\n".join(found) or "Daily Trick pages and images have enough days left.")
    raise SystemExit(bool(found))

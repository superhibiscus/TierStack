"""Verify the covers actually used by the app, including the archive's second choice."""
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from io import BytesIO
from pathlib import Path
import re
import time
from urllib.error import HTTPError

from PIL import Image, ImageStat

from metadata import fetch, rating, require


def igdb_url(code):
    return "https://images.igdb.com/igdb/image/upload/t_cover_big/" + code + ".jpg"


def inspect_image(raw):
    with Image.open(BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as img:
        w, h = img.size
        require(64 <= w and 64 <= h and w * h <= 16_000_000, "Invalid poster size")
        img.load()
        # A pair of wide, flat strips is typical of padded box art.
        def strip(y):
            band = img.crop((0, y, w, y + h // 10)).convert("RGBA")
            stat = ImageStat.Stat(band)
            return max(stat.stddev) < 3.5 and (max(stat.mean[:3]) < 22 or stat.mean[3] < 5)
        if strip(0) and strip(h - h // 10):
            return "bars"
        return "portrait" if w < h * 0.9 else "wide"


@lru_cache(maxsize=12000)
def check(url):
    if not url.startswith("https://"):
        require(re.fullmatch(r"(?:covers/[\w-]+\.webp|posters/[\w-]+\.svg)", url), "Unexpected asset path")
        raw = Path("public", url).read_bytes()
        if url.endswith(".svg"):
            require(b"<svg" in raw, "Invalid local SVG")
            return "portrait"
        return inspect_image(raw)
    for attempt in range(2):
        try:
            raw = fetch(url)
        except HTTPError as exc:
            if exc.code not in (404, 410):
                return "offline"
        except (OSError, ValueError):
            return "offline"
        else:
            try:
                return inspect_image(raw)
            except (OSError, ValueError, Image.DecompressionBombError):
                pass
        if not attempt:
            time.sleep(1)
    return "broken"


def replacement(game, candidates, metadata, probe=check):
    """Promote only a working portrait, or any working image if the original is gone."""
    first = probe(candidates[0]) if candidates else "broken"
    if first in ("portrait", "offline") or (game.get("frame") and first != "broken"):
        return
    other = None
    for url in candidates[1:]:
        status = probe(url)
        if status == "portrait":
            return url
        if status in ("wide", "bars") and not other:
            other = url
    if first != "broken":
        return
    info = metadata.get(game["name"])
    if info is None and game["year"]:
        info = rating((game["name"], game["year"]))
    if info and info[2] and info[0] == game["year"]:
        url = igdb_url(info[2])
        if probe(url) == "portrait":
            return url
    return other


def audit(data, report):
    updates = data["updates"]
    cards = data["games"] + data["posters"]
    urls = {item["urls"][0] for item in cards if item["urls"]}
    urls.update(g["urls"][1] for g in data["posters"] if len(g["urls"]) > 1)
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(check, sorted(urls)))
    offline = results.count("offline")
    print(f"Covers: {len(cards)} cards, {len(urls)} unique sources, "
          f"{offline} temporarily unavailable, {results.count('broken')} missing or corrupt")
    require(offline + results.count("broken") < len(urls) * 0.1, "Mass cover outage, keeping snapshot")
    metadata = report.result()

    def repair(card):
        return replacement(card, card["urls"], metadata)

    repaired = unresolved = 0
    with ThreadPoolExecutor(5) as pool:
        replacements = list(pool.map(repair, cards))
    for card, url in zip(cards, replacements):
        key = card["id"] or card["name"]
        urls = card["urls"]
        if url:
            updates[key] = url
            repaired += 1
        elif not urls or check(urls[0]) == "broken":
            unresolved += 1
    for card in data["posters"]:
        urls = card["urls"]
        if len(urls) < 2 or check(urls[1]) != "broken":
            continue
        key = card["id"] or card["name"]
        for url in urls[2:]:
            if url != updates.get(key) and check(url) in ("portrait", "wide"):
                data["fallbacks"][key] = url
                break
    print(f"Covers: {repaired} replacements, {unresolved} unresolved primary images")
    require(not unresolved, "No verified fallback for one or more posters")
    return offline

"""Read the public sources as data. Never load scripts from the remote pages."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
import json
import re
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request

from lxml import html

TGA = "https://thegameawards.com"
IGDB = "https://www.igdb.com/games/"
AGENT = "TierStack public game metadata/1.0; https://github.com/superhibiscus/TierStack"
HOSTS = {"thegameawards.com", "www.igdb.com", "assets.thegameawards.com",
         "images.igdb.com", "shared.akamai.steamstatic.com", "thumb.wikimedia.org",
         "upload.wikimedia.org", "img.itch.zone"}
ALIASES = json.loads(Path(__file__).with_name("igdb-aliases.json").read_text())
CATEGORIES = {
    "game-of-the-year": "game", "best-game-direction": "direction",
    "best-narrative": "story", "best-art-direction": "art",
    "best-score-and-music": "music", "best-audio-design": "sound",
    "best-performance": "acting", "games-for-impact": "impact",
    "innovation-in-accessibility": "access", "best-ongoing": "ongoing",
    "best-community-support": "community", "best-independent-game": "indie",
    "best-debut-indie-game": "debut", "best-mobile-game": "mobile",
    "best-vr-ar": "xreality", "best-action": "action",
    "best-action-adventure": "adventure", "best-role-playing": "rpg",
    "best-fighting": "fighting", "best-family": "family", "best-sim-strategy": "sim",
    "best-sports-racing": "sport", "best-multiplayer": "multi",
    "best-esports-game": "esports", "most-anticipated-game": "anticipated",
}
EXCLUDED = {"best-adaptation", "best-user-creation", "content-creator-of-the-year",
            "best-esports-athlete", "best-esports-team"}
YEAR = datetime.now(timezone.utc).year


def require(ok, message):
    if not ok:
        raise ValueError(message)


def trusted(url):
    parts = urlsplit(url)
    return parts.scheme == "https" and parts.netloc in HOSTS and len(url) <= 1024


class Redirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        require(trusted(newurl), "Unexpected redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url, limit=6_000_000):
    require(trusted(url), "Unexpected source")
    for attempt in range(2):
        try:
            request = Request(url, headers={"User-Agent": AGENT})
            with build_opener(Redirect).open(request, timeout=14) as res:
                data = res.read(limit + 1)
                require(len(data) <= limit, "Response too large")
                return data
        except (URLError, OSError) as exc:
            status = getattr(exc, "code", None)
            if attempt or status in (400, 401, 403, 404, 410):
                raise
            time.sleep(20 if status == 429 else 1)


def page(url):
    return html.fromstring(fetch(url).decode("utf-8"), parser=html.HTMLParser(no_network=True))


def text(node):
    return " ".join(node.text_content().split())


def slug(name):
    value = unicodedata.normalize("NFD", name.lower()).replace("’", "").replace("'", "")
    return re.sub("[^a-z0-9]+", "-", value.replace("&", " and ")).strip("-")


def identity(name):
    return "".join(c for c in unicodedata.normalize("NFD", name.casefold()) if c.isalnum())


def parse_igdb(doc, title, year):
    for raw in doc.xpath('//script[@type="application/ld+json"]/text()'):
        item = json.loads(raw)
        if not isinstance(item, dict) or item.get("@type") != "VideoGame":
            continue
        if identity(item.get("name", "").replace("&", " and ")) != identity(title.replace("&", " and ")):
            continue
        date = re.match(r"^(\d{4})\b", str(item.get("datePublished", "")))
        if not date:
            date = re.search(r"\((\d{4})\)", doc.findtext(".//title", ""))
        if not date or (year and int(date[1]) != year):
            continue
        count = (item.get("aggregateRating") or {}).get("ratingCount", 0)
        require(type(count) is int and 0 <= count < 100_000_000, "Invalid rating count")
        image = item.get("image") or {}
        code = re.search(r"/(co[a-z0-9]+)\.", image.get("contentUrl", "") if isinstance(image, dict) else "")
        return int(date[1]), count, code[1] if code else ""


def check_igdb():
    # Avoid hundreds of requests when the source is unavailable from a runner.
    for path in ("cyberpunk-2077", "hades"):
        try:
            doc = page(IGDB + path)
            for raw in doc.xpath('//script[@type="application/ld+json"]/text()'):
                data = json.loads(raw)
                if isinstance(data, dict) and data.get("@type") == "VideoGame" and data.get("aggregateRating"):
                    print("IGDB: public rating data available")
                    return True
            print("IGDB: no VideoGame rating in the page metadata")
        except HTTPError as exc:
            print(f"IGDB: HTTP {exc.code}")
            if exc.code in (401, 403, 429):
                break
        except (OSError, ValueError, TypeError) as exc:
            print("IGDB: " + type(exc).__name__)
    return False


def rating(entry):
    name, year = entry[:2]
    path, title, expected = ALIASES.get(name, (slug(name), name, year))
    if not re.fullmatch("[a-z0-9-]{1,160}", path):
        return
    time.sleep(0.65)
    try:
        return parse_igdb(page(IGDB + path), title, expected)
    except (OSError, ValueError, TypeError, AttributeError, HTTPError):
        return


def ratings(records):
    with ThreadPoolExecutor(4) as pool:
        return {r[0]: v for r, v in zip(records, pool.map(rating, records)) if v}


def category_index(doc):
    years = doc.xpath('//*[@class="categories-header__year"]/text()')
    require(len(set(years)) == 1 and years[0].isdigit(), "No explicit TGA ceremony year")
    year = int(years[0])
    require(2026 <= year <= YEAR, "Unexpected ceremony year")
    links = {}
    for link in doc.xpath('//a[contains(@class,"category-tile")]/@href'):
        found = re.fullmatch(r"/(?:winners|categories|nominees)/([a-z0-9-]+)", link)
        if not found or found[1] in EXCLUDED:
            continue
        require(found[1] in CATEGORIES, "Unrecognized TGA category, review mapping")
        links[CATEGORIES[found[1]]] = link
    require(set(links) == set(CATEGORIES.values()), "Incomplete TGA category index")
    return year, links


def poster_url(row):
    src = row.xpath(".//img/@src")
    if not src:
        return ""
    url = parse_qs(urlsplit(src[0]).query).get("url", src)[0]
    return url if re.fullmatch(r"https://assets\.thegameawards\.com/20\d\d/\d\d/[\w.%-]+\.(?:png|webp|jpe?g)", url, re.I) else ""


def category(doc, key, year):
    voice = key == "voice"
    selector = "pv-nominee__title" if voice else "category-detail__nominee-title"
    entries = []
    for node in doc.xpath('//*[@class=$selector]', selector=selector):
        row = node.xpath("ancestor::li[1]")[0]
        title, person = text(node), ""
        poster = poster_url(row)
        if key == "acting":
            person, title = title, text(row.xpath('.//*[@class="category-detail__nominee-subtitle"]')[0])
            poster = ""  # Photos of performers are not game covers.
        for value in (title, person or title):
            require(1 <= len(value) <= 160 and identity(value) and not re.search(r"[<>\x00-\x1f]", value),
                    "Unexpected nominee text")
        require(":" not in person, "Invalid performer")
        winner = bool(row.xpath('.//*[normalize-space(text())="Winner"]'))
        entries.append((title, key + (":" + person if person else ""), winner, poster))
    if voice and len(entries) != 5:
        return []  # Only the last round of Players' Voice belongs in the archive.
    require(4 <= len(entries) <= 10 and len({(identity(n), k) for n, k, _, _ in entries}) == len(entries),
            "Missing or duplicate nominees in " + key)
    require(sum(w for _, _, w, _ in entries) <= 1, "Multiple winners in " + key)
    require(any(str(year) in text(n) for n in doc.xpath('//*[@class="site-footer__copyright"]')),
            "Mixed TGA years")
    return entries


def awards():
    year, links = category_index(page(TGA + "/categories"))

    def read(pair):
        key, path = pair
        time.sleep(0.3)
        return category(page(TGA + path), key, year)

    with ThreadPoolExecutor(3) as pool:
        groups = list(pool.map(read, links.items()))
    winners = sum(w for group in groups for _, _, w, _ in group)
    require(winners in (0, len(groups)), "Ceremony still in progress or partial scrape")
    try:
        voice = category(page(TGA + "/brackets/players-voice"), "voice", year)
    except HTTPError as exc:
        if exc.code != 404 or winners:
            raise
        voice = []
    if winners:
        require(any(w for _, _, w, _ in voice), "Missing Players' Voice final")
    if voice:
        groups.append(voice)
    return year, [row for group in groups for row in group]

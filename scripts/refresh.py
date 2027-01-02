"""Refresh the static archive from the repository root. No user or browser data."""
from copy import deepcopy
from pathlib import Path
import argparse
import json
import re
import subprocess

from metadata import awards, check_igdb, identity, ratings, require, trusted
from posters import audit, check, igdb_url

ROMAN = {n: str(i) for i, n in enumerate("I II III IV V VI VII VIII IX X".split(), 1) if i > 1}


def key(name):
    return identity(re.sub(r"\b(?:II|III|IV|V|VI|VII|VIII|IX|X)\b",
                           lambda m: ROMAN[m[0]], name))


def inventory():
    return json.loads(subprocess.check_output(["node", "scripts/inventory.mjs"]))


def seasons(records, year):
    return {(key(name), identity(category)): category in wins
            for name, _, _, history in records for date, wins, others in history
            if date == year for category in wins + others}


def import_year(data, year, entries):
    """Allow new nominations and a nomination → win transition, never a partial rollback."""
    records = data["records"]
    latest = max(s[0] for r in records for s in r[3])
    require(latest <= year <= latest + 1, "Stale ceremony or year gap")
    old = seasons(records, year)
    incoming = {(key(n), identity(c)): w for n, c, w, _ in entries}
    require(len(incoming) == len(entries), "Duplicate award entries")
    require(old.keys() <= incoming.keys() and all(incoming[k] for k, won in old.items() if won),
            "Nominations or winners would be lost")
    if old == incoming:
        return set()
    require(year > 2026, "Unexpected change to the curated archive")
    previous = seasons(records, year - 1)
    require({n for n, c in incoming if c == "game"} != {n for n, c in previous if c == "game"},
            "Prior year's nominees under a new date")
    known = {key(r[0]): r for r in records}
    affected = set()
    for title, category, won, _ in entries:
        name = key(title)
        if name not in known:
            row = [title, 0, "", []]
            records.append(row)
            known[name] = row
        record = known[name]
        history = record[3]
        if record[0] not in affected:
            if history and history[0][0] == year:
                history.pop(0)
            history.insert(0, [year, [], []])
            affected.add(record[0])
        history[0][1 if won else 2].append(category)
    require(seasons(records, year) == incoming, "Lost award entry")
    return affected


def store_releases(names):
    """Look up only new nominees in the same store index that powers search."""
    result = {}
    if not names:
        return result
    for path in Path("public/games").glob("??.json"):
        for row in json.loads(path.read_text()):
            if len(row) < 3 or not row[2]:
                continue
            name = key(row[1])
            if name not in names or not re.fullmatch(r"(?:\d{2}\.\d{2}\.)?\d{4}", row[2]):
                continue
            year = int(row[2][-4:])
            sources = result.setdefault(name, {}).setdefault(year, [])
            if re.fullmatch(r"\d{1,10}", row[0]):
                art = row[4] if len(row) >= 5 and row[4] else "library_600x900.jpg"
                if re.fullmatch(r"(?:[\da-f]{40}/)?[\w-]+\.(?:png|webp|jpg)", art):
                    sources.append("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/"
                                   + row[0] + "/" + art)
    return result


def update_games(data, affected, entries, metadata, probe=check):
    """Only attach a store ID for a unique matching release. Otherwise keep a title-only nominee."""
    posters = {key(n): url for n, _, _, url in entries if url}
    games = {}
    for g in data["games"]:
        games.setdefault(key(g["name"]), []).append(g)
    ids = {r[2] for r in data["records"] if r[2]}
    previous = {p["name"] for p in data["posters"]}
    releases = store_releases({key(n) for n in affected - previous})
    for record in data["records"]:
        name, year, _, history = record
        info = metadata.get(name)
        recent = history[0][0]
        added = name in affected and name not in previous
        if not year and recent > 2026:
            years = set(releases.get(key(name), {}))
            years.update(g["year"] for g in games.get(key(name), []) if g["year"])
            candidate = info[0] if info else next(iter(years)) if len(years) == 1 else 0
            if recent - 1 <= candidate <= recent + 4:
                record[1] = year = candidate
        if info and info[1] and any(s[0] == year for s in history):
            data["votes"][name] = info[1]
        if not added and (record[2] or history[-1][0] <= 2026):
            continue
        matches = [g for g in games.get(key(name), []) if g["year"] == year and year]
        if len(matches) == 1 and matches[0]["id"] not in ids:
            record[2] = matches[0]["id"]
            ids.add(record[2])
            if name in data["updates"]:
                data["fallbacks"][record[2]] = data["updates"].pop(name)
                data["fallbacks"].pop(name, None)
            continue
        if not added:
            continue
        # Prefer a matching portrait. TGA art also covers newly announced exclusives.
        candidates = [igdb_url(info[2])] if info and info[2] and year == info[0] else []
        steam = releases.get(key(name), {}).get(year, [])
        if len(steam) == 1:
            candidates.extend(steam)
        if key(name) in posters:
            candidates.append(posters[key(name)])
        valid = [(probe(url), url) for url in candidates]
        choices = [url for status in ("portrait", "wide", "bars") for result, url in valid if result == status]
        require(choices, "No verified artwork for a new nominee")
        data["updates"][name] = choices[0]
        if len(choices) > 1:
            data["fallbacks"][name] = choices[1]


def js(value, compact=False):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":") if compact else (", ", ": ")).replace(
        "<", r"\u003c").replace("\u2028", r"\u2028").replace("\u2029", r"\u2029")


def replace_block(source, name, value):
    if isinstance(value, list):
        block = "[\n" + ",\n".join(" " + js(r, True) for r in value) + "\n]"
    else:
        block = "{\n" + ",\n".join(" " + js(k) + ": " + js(v) for k, v in sorted(value.items())) + "\n}"
    pattern = r"^const " + name + r"=[\[{]\n.*?^[\]}]$"
    result, count = re.subn(pattern, lambda _: "const " + name + "=" + block, source, flags=re.M | re.S)
    require(count == 1, "Missing generated block: " + name)
    return result


def publish(data, before):
    # Only ever replace JSON literals. HTML, scripts and arbitrary image hosts are never copied.
    for url in list(data["updates"].values()) + list(data["fallbacks"].values()):
        local = re.fullmatch(r"(?:covers/[\w-]+\.webp|posters/[\w-]+\.svg)", url)
        require(local or (trusted(url) and not re.search(r"""[\s<>"'\\]""", url)), "Invalid cover URL")
    for path, fields in [("awards", {"records": "awardRecords", "updates": "coverUpdates", "fallbacks": "coverFallbacks"}),
                         ("archive", {"votes": "igdbVotes"})]:
        file = Path("public", path + ".js")
        original = source = file.read_text()
        for field, name in fields.items():
            if before[field] != data[field]:
                source = replace_block(source, name, data[field])
        if source != original:
            file.write_text(source)
    reread = inventory()
    for field in ("records", "votes", "updates", "fallbacks"):
        require(reread[field] == data[field], "Failed round-trip: " + field)


def update_ratings(data):
    require(check_igdb(), "IGDB unavailable, retaining all prior counts")
    info = ratings(data["records"])
    missing = [n for n in data["votes"] if n not in info or not info[n][1]]
    print(f"IGDB: {len(info)}/{len(data['records'])} matched, {len(missing)} previous counts retained")
    require(len(missing) <= len(data["votes"]) * 0.1, "IGDB: too many missing ratings")
    update_games(data, set(), [], info)


def update_awards(data):
    year, entries = awards()
    affected = import_year(data, year, entries)
    wins = sum(w for _, _, w, _ in entries)
    print(f"TGA {year}: {len(entries)} nominations, {wins} winners, {len(affected)} titles checked for changes")
    if affected:
        update_games(data, affected, entries, {})


def refresh(monthly, ratings_only=False):
    before = inventory()
    data = before
    failures = []
    sources = {"IGDB": update_ratings} if ratings_only else {"TGA": update_awards}
    if monthly:
        sources["Covers"] = audit
    for source, update in sources.items():
        # A failed source cannot publish a partially modified snapshot or roll back the others.
        draft = deepcopy(data)
        try:
            update(draft)
            data = draft
        except Exception as exc:
            failures.append(source + ": " + str(exc))
    publish(data, before)
    for problem in failures:
        print("::warning::" + problem.replace("\n", " ")[:200])
    return not failures


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--monthly", action="store_true", help="Also check cover images and backups")
    mode.add_argument("--ratings-only", action="store_true", help="Refresh all IGDB counts independently")
    args = parser.parse_args()
    if not refresh(args.monthly, args.ratings_only):
        raise SystemExit(2)  # Workflow still tests and publishes independently verified sources.

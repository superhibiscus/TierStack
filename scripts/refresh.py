"""Refresh the static archive from the repository root. No user or browser data."""
from concurrent.futures import ThreadPoolExecutor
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


def update_games(data, affected, entries, metadata, probe=check):
    """Only attach a store ID for a unique matching release. Otherwise keep a title-only nominee."""
    posters = {key(n): url for n, _, _, url in entries if url}
    games = {}
    for g in data["games"]:
        games.setdefault(key(g["name"]), []).append(g)
    ids = {r[2] for r in data["records"] if r[2]}
    previous = {p["name"] for p in data["posters"]}
    for record in data["records"]:
        name, year, _, history = record
        info = metadata.get(name)
        if not year and info and history[0][0] > 2026 and history[0][0] - 1 <= info[0] <= history[0][0] + 4:
            record[1] = year = info[0]
        if info and info[1] and any(s[0] == year for s in history):
            data["votes"][name] = info[1]
        if name not in affected or name in previous:
            continue
        matches = [g for g in games.get(key(name), []) if g["year"] == year and year]
        if len(matches) == 1 and matches[0]["id"] not in ids:
            record[2] = matches[0]["id"]
            ids.add(record[2])
            continue
        # Prefer reviewed IGDB metadata. TGA art also covers newly announced exclusives.
        candidates = [igdb_url(info[2])] if info and info[2] and year == info[0] else []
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


def refresh(monthly, ratings_only=False):
    before = inventory()
    data = deepcopy(before)
    failures = []
    affected, entries = set(), []
    if not ratings_only:
        try:
            year, entries = awards()
            affected = import_year(data, year, entries)
            wins = sum(w for _, _, w, _ in entries)
            print(f"TGA {year}: {len(entries)} nominations, {wins} winners, {len(affected)} changed titles")
        except Exception as exc:
            data = deepcopy(before)
            affected, entries = set(), []
            failures.append("TGA: " + str(exc))

    # Independent requests on different hosts. Do not fetch the whole archive every day.
    targets = [r for r in data["records"] if monthly or ratings_only or r[0] in affected]
    if targets and not check_igdb():
        targets = []
    with ThreadPoolExecutor(1) as pool:
        report = pool.submit(ratings, targets)
        if monthly:
            try:
                audit(data, report)
            except Exception as exc:
                data["updates"] = before["updates"].copy()
                data["fallbacks"] = before["fallbacks"].copy()
                failures.append("Covers: " + str(exc))
        info = report.result()
    if monthly or ratings_only:
        missing = [n for n in before["votes"] if n not in info or not info[n][1]]
        print(f"IGDB: {len(info)}/{len(data['records'])} matched, {len(missing)} previous counts retained")
        if len(missing) > len(before["votes"]) * 0.1:
            failures.append("IGDB: too many missing ratings")
            info = {n: v for n, v in info.items() if n not in before["votes"]}
    fallback_snapshot = data["fallbacks"].copy()
    try:
        update_games(data, affected, entries, info)
    except ValueError as exc:
        failures.append("New nominees: " + str(exc))
        data["records"] = before["records"]
        data["fallbacks"] = fallback_snapshot
        data["updates"] = {k: v for k, v in data["updates"].items()
                           if k in before["updates"] or k not in affected}
        data["votes"] = {k: v for k, v in data["votes"].items() if k in before["votes"]}
    publish(data, before)
    for problem in failures:
        print("::warning::" + problem.replace("\n", " ")[:200])
    return not failures


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--monthly", action="store_true", help="Also check previous ratings and cover images")
    mode.add_argument("--ratings-only", action="store_true", help="Refresh all IGDB counts independently")
    args = parser.parse_args()
    if not refresh(args.monthly, args.ratings_only):
        raise SystemExit(2)  # Workflow still tests and publishes independently verified sources.

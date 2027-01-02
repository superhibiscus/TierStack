import json
import unittest
from copy import deepcopy
from io import BytesIO
from unittest.mock import patch

from lxml import html
from PIL import Image, ImageDraw

import metadata
import posters
import refresh


def fixture():
    return {
        "records": [["Earlier II", 2026, "1", [[2026, ["game"], []]]]],
        "games": [{"name": "Earlier II", "id": "1", "year": 2026},
                  {"name": "New", "id": "2", "year": 2027}],
        "posters": [{"name": "Earlier II"}], "updates": {}, "fallbacks": {}, "votes": {"Earlier II": 20}
    }


def entries(finished=False):
    return [("New", "game", finished, ""), ("Earlier 2", "game", False, ""),
            ("New", "acting:Actor A", finished, ""), ("New", "acting:Actor B", False, "")]


class RefreshTests(unittest.TestCase):
    def test_bulk_rating_loss_keeps_previous_snapshot(self):
        data = fixture()
        with patch.object(refresh, "check_igdb", return_value=True), patch.object(refresh, "ratings", return_value={}), \
             patch("builtins.print"), self.assertRaises(ValueError):
            refresh.update_ratings(data)
        self.assertEqual(data, fixture())

    def test_store_portrait_and_official_backup(self):
        data = fixture()
        url = "https://assets.thegameawards.com/2027/11/new.jpg"
        art = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/456/library_600x900.jpg"
        rows = [("Upcoming", "game", False, url)]
        affected = refresh.import_year(data, 2027, rows)
        with patch.object(refresh, "store_releases", return_value={"upcoming": {2027: [art]}}):
            refresh.update_games(data, affected, rows, {}, lambda u: "portrait" if u == art else "wide")
        self.assertEqual(data["records"][-1][1], 2027)
        self.assertEqual(data["updates"]["Upcoming"], art)
        self.assertEqual(data["fallbacks"]["Upcoming"], url)

    def test_announcements_then_results(self):
        data = fixture()
        names = refresh.import_year(data, 2027, entries())
        with patch.object(refresh, "store_releases", return_value={}):
            refresh.update_games(data, names, entries(), {"New": (2027, 3, "co123")})
        self.assertEqual(data["records"][1], ["New", 2027, "2", [
            [2027, [], ["game", "acting:Actor A", "acting:Actor B"]]]])
        self.assertEqual(data["votes"], {"Earlier II": 20, "New": 3})
        self.assertFalse(refresh.import_year(data, 2027, entries()))
        refresh.import_year(data, 2027, entries(True))
        self.assertEqual(data["records"][1][3], [[2027, ["game", "acting:Actor A"], ["acting:Actor B"]]])
        self.assertEqual(data["records"][0][3][-1], [2026, ["game"], []])
        self.assertFalse(refresh.import_year(data, 2027, entries(True)))

    def test_incomplete_or_replayed_data(self):
        data = fixture()
        refresh.import_year(data, 2027, entries(True))
        original = deepcopy(data)
        for year, rows in [(2026, entries()), (2029, entries()), (2027, entries()),
                           (2027, entries(True)[:-1]), (2027, entries(True) * 2),
                           (2028, entries(True))]:
            with self.assertRaises(ValueError):
                refresh.import_year(data, year, rows)
            self.assertEqual(data, original)

    def test_category_mapping(self):
        links = "".join(f'<a class="category-tile" href="/categories/{slug}"></a>'
                        for slug in metadata.CATEGORIES)
        header = '<span class="categories-header__year">2026</span>'
        self.assertEqual(metadata.category_index(html.fromstring(header + links))[1]["game"],
                         "/categories/game-of-the-year")
        for raw in [links, header, header + links.replace("game-of-the-year", "unexpected")]:
            with self.assertRaises(ValueError):
                metadata.category_index(html.fromstring(raw))

    def test_performance_and_explicit_winner(self):
        body = '<p class="site-footer__copyright">© The Game Awards 2026</p>' + "".join(
            '<li><figure><figcaption><span>' + ("Winner" if i == 2 else "Voting closed") +
            '</span></figcaption></figure><h2 class="category-detail__nominee-title">Actor ' +
            str(i) + '</h2><p class="category-detail__nominee-subtitle">New</p></li>' for i in range(5))
        rows = metadata.category(html.fromstring(body), "acting", 2026)
        self.assertEqual(rows[2], ("New", "acting:Actor 2", True, ""))
        self.assertFalse(rows[0][2])
        rows = metadata.category(html.fromstring(body.replace("Winner", "Vote")), "acting", 2026)
        self.assertFalse(any(row[2] for row in rows))
        with self.assertRaises(ValueError):
            metadata.category(html.fromstring(body), "acting", 2027)

    def test_igdb_uses_counts_for_the_right_release(self):
        item = {"@type": "VideoGame", "name": "New", "datePublished": "2027-02-01",
                "aggregateRating": {"ratingValue": 9, "ratingCount": 53},
                "image": {"contentUrl": "https://images.igdb.com/igdb/image/upload/t_1080p/co42.webp"}}
        doc = html.fromstring('<script type="application/ld+json">' + json.dumps(item) + '</script>')
        self.assertEqual(metadata.parse_igdb(doc, "New", 2027), (2027, 53, "co42"))
        self.assertIsNone(metadata.parse_igdb(doc, "New", 2021))
        self.assertIsNone(metadata.parse_igdb(doc, "New Remake", 2027))
        data = fixture()
        refresh.update_games(data, set(), [], {"Earlier II": (2026, 0, "")})
        self.assertEqual(data["votes"], {"Earlier II": 20})

    def test_unavailable_source_cannot_erase_the_archive(self):
        data = fixture()
        with patch.object(refresh, "inventory", return_value=data), \
             patch.object(refresh, "awards", side_effect=ValueError("test outage")), \
             patch.object(refresh, "publish") as publish, patch("builtins.print"):
            self.assertFalse(refresh.refresh(False))
            publish.assert_called_once_with(data, data)

    def test_safely_serialized_and_scoped(self):
        title = 'Game "</script>\n& <script>'
        source = refresh.replace_block("const rows=[\n]\nother()", "rows", [[title]])
        self.assertNotIn("<script>", source)
        self.assertEqual(json.loads(source[11:-8]), [[title]])
        for url in ["http://www.igdb.com/", "https://images.igdb.com.example.com/a",
                    "https://images.igdb.com@localhost/a", "file:///etc/hosts"]:
            self.assertFalse(metadata.trusted(url))

    def test_cover_verification(self):
        def generate(bars):
            img = Image.new("RGB", (160, 240))
            ImageDraw.Draw(img).rectangle((50, bars, 100, 239 - bars), fill="white")
            blob = BytesIO()
            img.save(blob, "PNG")
            return blob.getvalue()
        self.assertEqual(posters.inspect_image(generate(0)), "portrait")
        self.assertEqual(posters.inspect_image(generate(24)), "bars")
        with self.assertRaises(OSError):
            posters.inspect_image(b"<html>not an image</html>")

    def test_promote_portraits_only_when_verified(self):
        card = {"name": "New", "year": 2027}
        for status in ("broken", "bars", "wide"):
            choices = [status, "wide", "portrait"]
            self.assertEqual(posters.replacement(card, choices, lambda url: url), "portrait")
        self.assertIsNone(posters.replacement(card, ["offline", "portrait"], lambda url: url))
        self.assertEqual(posters.replacement(card, ["broken", "wide"], lambda url: url), "wide")

    def test_new_nominee_with_no_catalog_id_uses_verified_art(self):
        data = fixture()
        url = "https://assets.thegameawards.com/2027/11/new.jpg"
        rows = [("Upcoming", "game", False, url)]
        affected = refresh.import_year(data, 2027, rows)
        with patch.object(refresh, "store_releases", return_value={}):
            refresh.update_games(data, affected, rows, {}, lambda _: "portrait")
        self.assertEqual(data["updates"], {"Upcoming": url})
        self.assertEqual(data["records"][-1][1:3], [0, ""])


if __name__ == "__main__":
    unittest.main()

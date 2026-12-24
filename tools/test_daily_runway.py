import datetime as dt
import json
import unittest

import build_daily as b
import check_daily_runway as r

EPOCH = json.loads((b.DAILY / "data" / "spades" / "index.json").read_text())["epochDay"]


def day(n: int) -> dt.date:
    return b.EPOCH_DATE + dt.timedelta(days=EPOCH + n - 1)


class RunwayTest(unittest.TestCase):
    def test_enough_days_left_is_quiet(self):
        self.assertEqual(r.problems(day(40)), [])

    def test_warns_before_pages_run_out(self):
        self.assertTrue(any("pages end at #180" in p for p in r.problems(day(160))))

    def test_every_page_with_a_preview_image_uses_it(self):
        for g in b.GAMES:
            for img in (b.DAILY / "og").glob(f"{g['slug']}-[0-9]*.jpg"):
                n = img.stem.rsplit("-", 1)[1]
                page = (b.DAILY / g["slug"] / n / "index.html").read_text()
                self.assertIn(f"/daily/og/{img.name}", page, f"{g['slug']} #{n}: run tools/build_daily.py")


if __name__ == "__main__":
    unittest.main()

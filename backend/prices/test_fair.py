from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import SimpleTestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit

from .models import PriceSubmission
from .stats import fair_price

User = get_user_model()
PRICES = [4000, 5000, 5500, 6000, 6000, 7000]  # band works out to 4,550 to 6,575


class FairPriceLogicTests(SimpleTestCase):
    def label(self, quoted, prices=PRICES):
        return fair_price(prices, quoted)["label"]

    def test_band_edges(self):
        result = fair_price(PRICES, 6000)
        self.assertEqual(result["normal_range"], {"low": 4550, "high": 6575})
        self.assertEqual(result["median"], 5750)

    def test_cheap_normal_and_overpriced(self):
        self.assertEqual(self.label(4000), "cheap")
        self.assertEqual(self.label(4500), "cheap")
        self.assertEqual(self.label(4550), "normal")
        self.assertEqual(self.label(6000), "normal")
        self.assertEqual(self.label(6575), "normal")
        self.assertEqual(self.label(6600), "overpriced")
        self.assertEqual(self.label(7000), "overpriced")

    def test_not_enough_reports_gives_unknown(self):
        result = fair_price([5000, 6000], 5500)
        self.assertEqual(result["label"], "unknown")
        self.assertFalse(result["reliable"])
        self.assertEqual(result["count"], 2)
        self.assertEqual(result["min_reports"], 3)

    def test_stale_reports_do_not_produce_dependable_verdict(self):
        stale_date = timezone.localdate() - timedelta(days=45)
        result = fair_price(PRICES, 9000, latest_price_date=stale_date)
        self.assertEqual(result["label"], "unknown")
        self.assertFalse(result["reliable"])
        self.assertTrue(result["is_stale"])
        self.assertEqual(result["days_since_latest"], 45)
        self.assertIn("45 days old", result["reason"])
        self.assertEqual(result["normal_range"], {"low": 4550, "high": 6575})

    def test_identical_prices_still_have_a_band(self):
        prices = [5000, 5000, 5000]
        self.assertEqual(self.label(5500, prices), "normal")
        self.assertEqual(self.label(5600, prices), "overpriced")
        self.assertEqual(self.label(4400, prices), "cheap")


class FairPriceEndpointTests(APITestCase):
    def setUp(self):
        cache.clear()
        user = User.objects.create_user("sokha", "s@example.com", "Str0ng-pass-123")
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="plate")
        self.item = Item.objects.create(category=category, unit=unit, name_en="Fried rice")
        area = Area.objects.create(name="Psar Nath area")
        self.location = Location.objects.create(area=area, name="Psar Nath")
        for price in PRICES:
            self.add(user, price)
        self.user = user

    def add(self, user, price, status="approved", **flags):
        return PriceSubmission.objects.create(
            item=self.item, location=self.location, user=user, price_riel=price,
            status=status, price_date=timezone.localdate() - timedelta(days=1), **flags,
        )

    def get(self, **params):
        params.setdefault("item", self.item.id)
        query = "&".join(f"{key}={value}" for key, value in params.items())
        return self.client.get(f"/api/prices/fair/?{query}")

    def test_public_endpoint_and_dollar_conversion(self):
        response = self.get(price="1.5", currency="USD")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["quoted_price"], 6000)
        self.assertEqual(response.data["label"], "normal")

    def test_overpriced_quote(self):
        self.assertEqual(self.get(price=9000).data["label"], "overpriced")

    def test_pending_and_outlier_prices_do_not_move_the_band(self):
        self.add(self.user, 99999, status="pending")
        self.add(self.user, 50000, is_outlier=True)
        result = self.get(price=6000).data
        self.assertEqual(result["count"], 6)
        self.assertEqual(result["normal_range"]["high"], 6575)

    def test_stale_reports_endpoint_returns_unknown_verdict(self):
        PriceSubmission.objects.filter(item=self.item).update(
            price_date=timezone.localdate() - timedelta(days=45)
        )
        res = self.get(price=9000)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["label"], "unknown")
        self.assertFalse(res.data["reliable"])
        self.assertTrue(res.data["is_stale"])
        self.assertEqual(res.data["days_since_latest"], 45)

    def test_input_is_validated(self):
        self.assertEqual(self.get(price=0).status_code, 400)
        self.assertEqual(self.get(price="abc").status_code, 400)
        self.assertEqual(self.get(price="NaN").status_code, 400)
        self.assertEqual(self.get(price=5000, currency="EUR").status_code, 400)
        self.assertEqual(self.client.get("/api/prices/fair/?price=5000").status_code, 400)
        self.assertEqual(self.get(item=9999, price=5000).status_code, 404)
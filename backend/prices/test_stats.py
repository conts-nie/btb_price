from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit

from .models import PriceSubmission
from .stats import approved_prices, summarize

User = get_user_model()


class SummaryTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("sokha", "s@example.com", "Str0ng-pass-123")
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="plate")
        self.item = Item.objects.create(category=category, unit=unit, name_en="Fried rice")
        self.area_a = Area.objects.create(name="Psar Nath area")
        self.area_b = Area.objects.create(name="Riverside area")
        self.loc_a = Location.objects.create(area=self.area_a, name="Psar Nath")
        self.loc_b = Location.objects.create(area=self.area_b, name="Riverside cafe")

    def add(self, price, status="approved", days_ago=0, location=None, **flags):
        return PriceSubmission.objects.create(
            item=self.item, location=location or self.loc_a, user=self.user,
            price_riel=price, status=status,
            price_date=timezone.localdate() - timedelta(days=days_ago), **flags,
        )

    def stats(self, **kwargs):
        return summarize(approved_prices(self.item.id, **kwargs))

    def test_average_median_min_max(self):
        for price in (4000, 5000, 6000, 7000):
            self.add(price)
        result = self.stats()
        self.assertEqual(result["count"], 4)
        self.assertEqual((result["min"], result["max"]), (4000, 7000))
        self.assertEqual((result["average"], result["median"]), (5500, 5500))
        self.assertTrue(result["reliable"])

    def test_median_resists_an_unusual_price(self):
        for price in (4000, 5000, 9000):
            self.add(price)
        result = self.stats()
        self.assertEqual(result["average"], 6000)
        self.assertEqual(result["median"], 5000)

    def test_only_approved_prices_count(self):
        self.add(5000)
        self.add(99999, status="pending")
        self.add(88888, status="rejected")
        result = self.stats()
        self.assertEqual(result["count"], 1)
        self.assertEqual(result["max"], 5000)

    def test_flagged_outliers_and_duplicates_are_ignored(self):
        self.add(5000)
        self.add(50000, is_outlier=True)
        self.add(5000, is_duplicate=True)
        self.assertEqual(self.stats()["count"], 1)

    def test_old_prices_are_ignored(self):
        self.add(5000)
        self.add(1000, days_ago=91)
        self.assertEqual(self.stats()["count"], 1)

    def test_few_reports_are_marked_not_reliable(self):
        self.add(5000)
        self.add(6000)
        result = self.stats()
        self.assertFalse(result["reliable"])
        self.assertFalse(result["is_stale"])
        self.assertEqual(result["days_since_latest"], 0)

    def test_stale_reports_are_marked_not_reliable_even_with_three_reports(self):
        for price in (4000, 5000, 6000):
            self.add(price, days_ago=45)
        result = self.stats()
        self.assertEqual(result["count"], 3)
        self.assertEqual(result["days_since_latest"], 45)
        self.assertTrue(result["is_stale"])
        self.assertFalse(result["reliable"])

    def test_no_data_returns_empty_summary(self):
        result = self.stats()
        self.assertEqual(result["count"], 0)
        self.assertIsNone(result["average"])

    def test_filter_by_area_and_location(self):
        self.add(4000, location=self.loc_a)
        self.add(8000, location=self.loc_b)
        self.assertEqual(self.stats(area_id=self.area_b.id)["max"], 8000)
        self.assertEqual(self.stats(location_id=self.loc_a.id)["max"], 4000)

    def test_summary_endpoint_is_public(self):
        self.add(5000)
        response = self.client.get(f"/api/prices/summary/?item={self.item.id}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["average"], 5000)
        self.assertEqual(response.data["unit"], "plate")

    def test_summary_endpoint_validates_input(self):
        self.assertEqual(self.client.get("/api/prices/summary/").status_code, 400)
        self.assertEqual(self.client.get("/api/prices/summary/?item=abc").status_code, 400)
        self.assertEqual(self.client.get("/api/prices/summary/?item=9999").status_code, 404)
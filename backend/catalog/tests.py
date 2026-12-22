import io
import tempfile
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase

from prices.models import PriceSubmission, SubmissionPhoto

from .models import Area, Category, Item, Location, Unit

User = get_user_model()


def make_photo(name="proof.png"):
    buf = io.BytesIO()
    Image.new("RGB", (10, 10), "white").save(buf, "PNG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")


class CatalogApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("sokha", "s@example.com", "Str0ng-pass-123")
        self.food = Category.objects.create(name_en="Food")
        self.transport = Category.objects.create(name_en="Transport")
        plate = Unit.objects.create(name_en="plate")
        ride = Unit.objects.create(name_en="ride")
        self.rice = Item.objects.create(category=self.food, unit=plate, name_en="Fried rice")
        self.tuk = Item.objects.create(category=self.transport, unit=ride, name_en="Tuk-tuk")
        self.area_a = Area.objects.create(name="Psar Nath area")
        self.area_b = Area.objects.create(name="Riverside area")
        self.loc_a = Location.objects.create(area=self.area_a, name="Psar Nath")
        self.loc_b = Location.objects.create(area=self.area_b, name="Riverside cafe")

    def add(self, item, price, status="approved", days_ago=0, location=None, **flags):
        return PriceSubmission.objects.create(
            item=item, location=location or self.loc_a, user=self.user, price_riel=price,
            status=status, price_date=timezone.localdate() - timedelta(days=days_ago), **flags,
        )

    def rows(self, query=""):
        response = self.client.get(f"/api/catalog/items/{query}")
        self.assertEqual(response.status_code, 200)
        return {row["name_en"]: row for row in response.data["results"]}

    def test_categories_and_areas_are_public(self):
        self.assertEqual(self.client.get("/api/catalog/categories/").status_code, 200)
        self.assertEqual(len(self.client.get("/api/catalog/areas/").data), 2)

    def test_item_list_counts_only_valid_prices(self):
        for price in (4000, 5000, 6000):
            self.add(self.rice, price)
        self.add(self.rice, 99999, status="pending")
        self.add(self.rice, 88888, status="rejected")
        self.add(self.rice, 50000, is_outlier=True)
        self.add(self.rice, 1000, days_ago=100)
        rice = self.rows()["Fried rice"]
        self.assertEqual(rice["report_count"], 3)
        self.assertEqual((rice["min_price"], rice["max_price"]), (4000, 6000))
        self.assertEqual(rice["average_price"], 5000)
        self.assertTrue(rice["reliable"])
        tuk = self.rows()["Tuk-tuk"]
        self.assertEqual(tuk["report_count"], 0)
        self.assertIsNone(tuk["average_price"])
        self.assertFalse(tuk["reliable"])
        self.assertFalse(tuk["is_stale"])

    def test_stale_item_is_flagged_as_not_reliable(self):
        for price in (4000, 5000, 6000):
            self.add(self.rice, price, days_ago=45)
        rice = self.rows()["Fried rice"]
        self.assertEqual(rice["report_count"], 3)
        self.assertEqual(rice["days_since_latest"], 45)
        self.assertTrue(rice["is_stale"])
        self.assertFalse(rice["reliable"])

    def test_inactive_item_is_hidden(self):
        self.rice.is_active = False
        self.rice.save()
        self.assertNotIn("Fried rice", self.rows())
        self.assertEqual(self.client.get(f"/api/catalog/items/{self.rice.id}/").status_code, 404)

    def test_search_and_category_filter(self):
        self.assertEqual(list(self.rows("?search=fried")), ["Fried rice"])
        self.assertEqual(list(self.rows(f"?category={self.transport.id}")), ["Tuk-tuk"])

    def test_invalid_filter_is_rejected(self):
        self.assertEqual(self.client.get("/api/catalog/items/?category=abc").status_code, 400)
        self.assertEqual(self.client.get("/api/catalog/locations/?area=x").status_code, 400)

    def test_sort_by_price(self):
        for price in (4000, 5000, 6000):
            self.add(self.rice, price)
        for price in (9000, 10000, 11000):
            self.add(self.tuk, price)
        response = self.client.get("/api/catalog/items/?sort=price_desc")
        self.assertEqual(response.data["results"][0]["name_en"], "Tuk-tuk")
        response = self.client.get("/api/catalog/items/?sort=price_asc")
        self.assertEqual(response.data["results"][0]["name_en"], "Fried rice")

    def test_area_filter_changes_the_range(self):
        self.add(self.rice, 4000, location=self.loc_a)
        self.add(self.rice, 8000, location=self.loc_b)
        rice = self.rows(f"?area={self.area_a.id}")["Fried rice"]
        self.assertEqual(rice["report_count"], 1)
        self.assertEqual(rice["max_price"], 4000)

    def test_unapproved_locations_are_hidden(self):
        Location.objects.create(area=self.area_a, name="Unchecked stall", is_approved=False)
        names = [row["name"] for row in self.client.get("/api/catalog/locations/").data]
        self.assertIn("Psar Nath", names)
        self.assertNotIn("Unchecked stall", names)

    def test_directions_url(self):
        self.loc_a.latitude = Decimal("13.095000")
        self.loc_a.longitude = Decimal("103.202000")
        self.loc_a.google_place_id = "abc123"
        self.loc_a.save()
        rows = {row["name"]: row for row in self.client.get("/api/catalog/locations/").data}
        url = rows["Psar Nath"]["directions_url"]
        self.assertIn("destination=13.095000,103.202000", url)
        self.assertIn("destination_place_id=abc123", url)
        self.assertEqual(rows["Riverside cafe"]["directions_url"], "")

    def test_item_detail_has_summary_and_no_usernames(self):
        for price in (4000, 5000, 6000):
            self.add(self.rice, price)
        self.add(self.rice, 99999, status="pending")
        response = self.client.get(f"/api/catalog/items/{self.rice.id}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["count"], 3)
        recent = response.data["recent_prices"]
        self.assertEqual(len(recent), 3)
        self.assertNotIn("user", recent[0])
        self.assertNotIn("username", recent[0])

    def test_item_detail_unknown_id_is_404(self):
        self.assertEqual(self.client.get("/api/catalog/items/9999/").status_code, 404)

    @override_settings(MEDIA_ROOT=tempfile.mkdtemp())
    def test_item_list_photo_matches_price_aggregate_filters(self):
        # Invalid photos (pending, rejected, outlier, duplicate, expired) must never be selected.
        for name, kwargs in (
            ("pending.png", {"status": "pending"}),
            ("rejected.png", {"status": "rejected"}),
            ("outlier.png", {"is_outlier": True}),
            ("duplicate.png", {"is_duplicate": True}),
            ("expired.png", {"days_ago": 100}),
        ):
            sub = self.add(self.rice, 5000, location=self.loc_a, **kwargs)
            SubmissionPhoto.objects.create(submission=sub, image=make_photo(name))

        rice = self.rows()["Fried rice"]
        self.assertEqual(rice["report_count"], 0)
        self.assertIsNone(rice["latest_photo"])

        # Add recent approved photos in two different areas/locations.
        sub_a = self.add(self.rice, 5000, location=self.loc_a, days_ago=2)
        photo_a = SubmissionPhoto.objects.create(submission=sub_a, image=make_photo("area_a.png"))

        # Filtering to area B or location B where there are no photos must return None.
        rice_area_b = self.rows(f"?area={self.area_b.id}")["Fried rice"]
        self.assertEqual(rice_area_b["report_count"], 0)
        self.assertIsNone(rice_area_b["latest_photo"])

        rice_loc_b = self.rows(f"?location={self.loc_b.id}")["Fried rice"]
        self.assertEqual(rice_loc_b["report_count"], 0)
        self.assertIsNone(rice_loc_b["latest_photo"])

        # Filtering to area A / location A returns area A's photo.
        rice_area_a = self.rows(f"?area={self.area_a.id}")["Fried rice"]
        self.assertEqual(rice_area_a["report_count"], 1)
        self.assertIn("area_a", rice_area_a["latest_photo"])

        # Add a newer photo in area B and verify each filter returns only its own photo.
        sub_b = self.add(self.rice, 7000, location=self.loc_b, days_ago=0)
        photo_b = SubmissionPhoto.objects.create(submission=sub_b, image=make_photo("area_b.png"))

        self.assertIn("area_b", self.rows()["Fried rice"]["latest_photo"])
        self.assertIn(photo_a.image.name.split("/")[-1].split(".")[0], self.rows(f"?area={self.area_a.id}")["Fried rice"]["latest_photo"])
        self.assertIn(photo_a.image.name.split("/")[-1].split(".")[0], self.rows(f"?location={self.loc_a.id}")["Fried rice"]["latest_photo"])
        self.assertIn(photo_b.image.name.split("/")[-1].split(".")[0], self.rows(f"?area={self.area_b.id}")["Fried rice"]["latest_photo"])
        self.assertIn(photo_b.image.name.split("/")[-1].split(".")[0], self.rows(f"?location={self.loc_b.id}")["Fried rice"]["latest_photo"])
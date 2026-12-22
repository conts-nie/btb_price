from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit
from prices.models import PriceSubmission

User = get_user_model()


class PriceSubmissionDescriptionTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="submitter",
            password="Password123!",
            phone="+85512345670",
            phone_verified=True,
        )
        self.moderator = User.objects.create_user(
            username="moderator",
            password="Password123!",
            role=User.Role.ADMIN,
            is_staff=True,
        )

        self.cat = Category.objects.create(name_en="Drinks", name_km="ភេសជ្ជៈ")
        self.unit = Unit.objects.create(name_en="cup", name_km="កែវ")
        self.item = Item.objects.create(
            category=self.cat, unit=self.unit, name_en="Iced Latte", name_km="ឡាតេទឹកកក"
        )
        self.empty_item = Item.objects.create(
            category=self.cat, unit=self.unit, name_en="Green Tea", name_km="តែបៃតង"
        )
        self.area = Area.objects.create(name="Battambang City", type=Area.AreaType.CITY)
        self.loc = Location.objects.create(
            area=self.area,
            name="Forest Coffee and Bakery",
            address="Street 159D, Battambang, Cambodia",
            latitude=Decimal("13.102912"),
            longitude=Decimal("103.201192"),
            is_approved=True,
        )

    def _base_payload(self, **overrides):
        data = {
            "category": self.cat.id,
            "item": self.item.id,
            "location": self.loc.id,
            "price": "8000",
            "currency": "KHR",
            "price_date": date.today().isoformat(),
        }
        data.update(overrides)
        return data

    def test_submit_without_description_defaults_to_empty_string(self):
        self.client.force_authenticate(self.user)
        res = self.client.post("/api/prices/submit/", self._base_payload())
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["description"], "")
        saved = PriceSubmission.objects.get(pk=res.data["id"])
        self.assertEqual(saved.description, "")

    def test_submit_with_description_trims_outer_whitespace_and_preserves_khmer_emoji_newlines(self):
        self.client.force_authenticate(self.user)
        raw = "  Large cup ☕ — <b>hi</b>\r\nរសជាតិឆ្ងាញ់!  "
        res = self.client.post("/api/prices/submit/", self._base_payload(description=raw))
        self.assertEqual(res.status_code, 201)
        expected = "Large cup ☕ — <b>hi</b>\nរសជាតិឆ្ងាញ់!"
        self.assertEqual(res.data["description"], expected)
        saved = PriceSubmission.objects.get(pk=res.data["id"])
        self.assertEqual(saved.description, expected)

    def test_submit_whitespace_only_description_collapses_to_empty_string(self):
        self.client.force_authenticate(self.user)
        res = self.client.post(
            "/api/prices/submit/",
            self._base_payload(description="   \n\t  \r\n  "),
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["description"], "")
        saved = PriceSubmission.objects.get(pk=res.data["id"])
        self.assertEqual(saved.description, "")

    def test_submit_rejects_description_over_300_chars_and_accepts_300(self):
        self.client.force_authenticate(self.user)
        too_long = self.client.post(
            "/api/prices/submit/",
            self._base_payload(description="a" * 301),
        )
        self.assertEqual(too_long.status_code, 400)
        self.assertIn("description", too_long.data)

        exact = self.client.post(
            "/api/prices/submit/",
            self._base_payload(description="a" * 300),
        )
        self.assertEqual(exact.status_code, 201)
        self.assertEqual(len(exact.data["description"]), 300)

    def test_description_appears_in_browse_detail_my_prices_review_queue_and_existing_empty_returns_blank(self):
        existing_no_desc = PriceSubmission.objects.create(
            category=self.cat,
            item=self.empty_item,
            location=self.loc,
            user=self.user,
            price_riel=5000,
            price_date=date.today(),
            status=PriceSubmission.Status.APPROVED,
        )
        with_desc = PriceSubmission.objects.create(
            category=self.cat,
            item=self.item,
            location=self.loc,
            user=self.user,
            price_riel=8000,
            price_date=date.today(),
            description="Freshly brewed\nIncludes ice",
            status=PriceSubmission.Status.APPROVED,
        )

        # Browse list (/api/catalog/items/)
        browse_res = self.client.get("/api/catalog/items/")
        self.assertEqual(browse_res.status_code, 200)
        by_id = {row["id"]: row for row in browse_res.data["results"]}
        self.assertEqual(by_id[self.item.id]["description"], "Freshly brewed\nIncludes ice")
        self.assertEqual(by_id[self.empty_item.id]["description"], "")

        # Item detail (/api/catalog/items/<id>/)
        detail_with = self.client.get(f"/api/catalog/items/{self.item.id}/")
        self.assertEqual(detail_with.status_code, 200)
        self.assertEqual(detail_with.data["recent_prices"][0]["description"], "Freshly brewed\nIncludes ice")

        detail_empty = self.client.get(f"/api/catalog/items/{self.empty_item.id}/")
        self.assertEqual(detail_empty.status_code, 200)
        self.assertEqual(detail_empty.data["recent_prices"][0]["description"], "")

        # My Prices (/api/prices/my/)
        self.client.force_authenticate(self.user)
        my_res = self.client.get("/api/prices/my/")
        self.assertEqual(my_res.status_code, 200)
        my_by_id = {row["id"]: row for row in my_res.data["results"]}
        self.assertEqual(my_by_id[with_desc.id]["description"], "Freshly brewed\nIncludes ice")
        self.assertEqual(my_by_id[existing_no_desc.id]["description"], "")

        # Review Queue (/api/prices/queue/?status=approved)
        self.client.force_authenticate(self.moderator)
        queue_res = self.client.get("/api/prices/queue/?status=approved")
        self.assertEqual(queue_res.status_code, 200)
        queue_by_id = {row["id"]: row for row in queue_res.data["results"]}
        self.assertEqual(queue_by_id[with_desc.id]["description"], "Freshly brewed\nIncludes ice")
        self.assertEqual(queue_by_id[existing_no_desc.id]["description"], "")

    def test_moderator_can_edit_description_on_pending_report_with_validation(self):
        pending = PriceSubmission.objects.create(
            category=self.cat,
            item=self.item,
            location=self.loc,
            user=self.user,
            price_riel=8500,
            price_date=date.today(),
            description="Initial note",
            status=PriceSubmission.Status.PENDING,
        )

        # Non-moderator cannot edit
        self.client.force_authenticate(self.user)
        forbidden = self.client.patch(
            f"/api/prices/{pending.id}/edit/",
            {"description": "Hacked"},
            format="json",
        )
        self.assertEqual(forbidden.status_code, 403)

        # Moderator rejects >300 chars
        self.client.force_authenticate(self.moderator)
        too_long = self.client.patch(
            f"/api/prices/{pending.id}/edit/",
            {"description": "x" * 301},
            format="json",
        )
        self.assertEqual(too_long.status_code, 400)
        self.assertIn("description", too_long.data)

        # Moderator updates description cleanly
        ok = self.client.patch(
            f"/api/prices/{pending.id}/edit/",
            {"description": "  Cleaned note\nSecond line  "},
            format="json",
        )
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.data["description"], "Cleaned note\nSecond line")
        pending.refresh_from_db()
        self.assertEqual(pending.description, "Cleaned note\nSecond line")

        # Whitespace-only collapses to ""
        cleared = self.client.patch(
            f"/api/prices/{pending.id}/edit/",
            {"description": "   \t  "},
            format="json",
        )
        self.assertEqual(cleared.status_code, 200)
        self.assertEqual(cleared.data["description"], "")

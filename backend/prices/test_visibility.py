from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit
from prices.models import PriceComment, PriceSubmission
from prices.quality import outlier_note

User = get_user_model()


class OwnerPriceVisibilityTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="owner",
            password="Password123!",
            phone="+85512345678",
            phone_verified=True,
        )
        self.other = User.objects.create_user(
            username="other",
            password="Password123!",
            phone="+85598765432",
            phone_verified=True,
        )
        self.moderator = User.objects.create_user(
            username="mod",
            password="Password123!",
            role=User.Role.ADMIN,
            is_staff=True,
        )

        self.cat = Category.objects.create(name_en="Drinks", name_km="ភេសជ្ជៈ")
        self.unit = Unit.objects.create(name_en="cup", name_km="កែវ")
        self.item = Item.objects.create(
            category=self.cat, unit=self.unit, name_en="Latte", name_km="ឡាតេ"
        )
        self.area = Area.objects.create(name="Battambang City", type=Area.AreaType.CITY)
        self.loc = Location.objects.create(
            area=self.area,
            name="Forest Coffee and Bakery",
            address="Forest, Street 159D, Battambang, Cambodia",
            latitude=Decimal("13.102912"),
            longitude=Decimal("103.201192"),
            is_approved=True,
        )

        self.approved = PriceSubmission.objects.create(
            category=self.cat,
            item=self.item,
            location=self.loc,
            user=self.owner,
            price_riel=8000,
            price_date=date.today(),
            status=PriceSubmission.Status.APPROVED,
        )
        self.pending = PriceSubmission.objects.create(
            category=self.cat,
            item=self.item,
            location=self.loc,
            user=self.owner,
            price_riel=9000,
            price_date=date.today(),
            status=PriceSubmission.Status.PENDING,
        )
        self.rejected = PriceSubmission.objects.create(
            category=self.cat,
            item=self.item,
            location=self.loc,
            user=self.owner,
            price_riel=7000,
            price_date=date.today(),
            status=PriceSubmission.Status.REJECTED,
        )

    def test_permissions_owner_ok_other_and_anonymous_denied(self):
        url = f"/api/prices/my/{self.approved.pk}/visibility/"

        # Anonymous denied
        anon = self.client.patch(url, {"hidden": True}, format="json")
        self.assertIn(anon.status_code, (401, 403))

        # Another user denied
        self.client.force_authenticate(self.other)
        other_res = self.client.patch(url, {"hidden": True}, format="json")
        self.assertEqual(other_res.status_code, 403)

        # Moderator who is not the owner is also denied
        self.client.force_authenticate(self.moderator)
        mod_res = self.client.patch(url, {"hidden": True}, format="json")
        self.assertEqual(mod_res.status_code, 403)

        # Owner succeeds and status stays approved
        self.client.force_authenticate(self.owner)
        hide_res = self.client.patch(url, {"hidden": True}, format="json")
        self.assertEqual(hide_res.status_code, 200)
        self.assertTrue(hide_res.data["is_hidden_by_owner"])
        self.assertEqual(hide_res.data["status"], PriceSubmission.Status.APPROVED)

        show_res = self.client.patch(url, {"hidden": False}, format="json")
        self.assertEqual(show_res.status_code, 200)
        self.assertFalse(show_res.data["is_hidden_by_owner"])
        self.assertEqual(show_res.data["status"], PriceSubmission.Status.APPROVED)

    def test_only_approved_reports_and_boolean_payload_are_accepted(self):
        self.client.force_authenticate(self.owner)

        for sub in (self.pending, self.rejected):
            res = self.client.patch(
                f"/api/prices/my/{sub.pk}/visibility/", {"hidden": True}, format="json"
            )
            self.assertEqual(res.status_code, 400)
            sub.refresh_from_db()
            self.assertFalse(sub.is_hidden_by_owner)

        bad_payload = self.client.patch(
            f"/api/prices/my/{self.approved.pk}/visibility/",
            {"hidden": "yes"},
            format="json",
        )
        self.assertEqual(bad_payload.status_code, 400)

    def test_hidden_report_excluded_from_public_queries_aggregates_and_interactions_but_visible_to_owner_and_moderator(self):
        # Add 2 more approved visible reports so summary/outlier stats have >= 3 reports when visible.
        for price in (8000, 8200):
            PriceSubmission.objects.create(
                category=self.cat,
                item=self.item,
                location=self.loc,
                user=self.other,
                price_riel=price,
                price_date=date.today(),
                status=PriceSubmission.Status.APPROVED,
            )
        PriceComment.objects.create(
            submission=self.approved, user=self.other, text="Nice coffee"
        )

        # Verify Part 1 read-only location coordinates are present on public item detail before hiding.
        before_detail = self.client.get(f"/api/catalog/items/{self.item.pk}/").data
        self.assertEqual(before_detail["summary"]["count"], 3)
        sample_row = before_detail["recent_prices"][0]
        self.assertEqual(sample_row["location_name"], "Forest Coffee and Bakery")
        self.assertEqual(sample_row["area_name"], "Battambang City")
        self.assertEqual(sample_row["location_latitude"], "13.102912")
        self.assertEqual(sample_row["location_longitude"], "103.201192")
        self.assertTrue(outlier_note(self.item.pk, 80000))

        # Owner hides self.approved
        self.client.force_authenticate(self.owner)
        res = self.client.patch(
            f"/api/prices/my/{self.approved.pk}/visibility/",
            {"hidden": True},
            format="json",
        )
        self.assertEqual(res.status_code, 200)

        # Public Browse & Search drop count from 3 to 2
        self.client.force_authenticate(None)
        browse_rows = self.client.get("/api/catalog/items/?search=Latte").data["results"]
        self.assertEqual(browse_rows[0]["report_count"], 2)

        # Public Item Detail drops count to 2 and omits self.approved from recent_prices
        detail = self.client.get(f"/api/catalog/items/{self.item.pk}/").data
        self.assertEqual(detail["summary"]["count"], 2)
        recent_ids = [r["id"] for r in detail["recent_prices"]]
        self.assertNotIn(self.approved.pk, recent_ids)

        # Summary, Fair Price, Outlier checks, Latest, and Home all exclude hidden report
        self.assertEqual(
            self.client.get(f"/api/prices/summary/?item={self.item.pk}").data["count"], 2
        )
        self.assertEqual(
            self.client.get(f"/api/prices/fair/?item={self.item.pk}&price=8000").data["count"], 2
        )
        # With only 2 visible reports (< MIN_REPORTS_FOR_SUMMARY=3), outlier check returns ""
        self.assertEqual(outlier_note(self.item.pk, 80000), "")
        latest_ids = [r["id"] for r in self.client.get("/api/prices/latest/").data]
        self.assertNotIn(self.approved.pk, latest_ids)
        home_data = self.client.get("/api/home/").data
        self.assertEqual(home_data["stats"]["prices"], 2)
        self.assertNotIn(self.approved.pk, [r["id"] for r in home_data["latest_prices"]])

        # Single price detail: anonymous & non-owner get 404; owner & moderator get 200
        self.assertEqual(self.client.get(f"/api/prices/{self.approved.pk}/").status_code, 404)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(f"/api/prices/{self.approved.pk}/").status_code, 404)
        self.assertEqual(self.client.post(f"/api/prices/{self.approved.pk}/like/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/prices/{self.approved.pk}/comments/").status_code, 404)

        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(f"/api/prices/{self.approved.pk}/").status_code, 200)
        my_rows = {r["id"]: r for r in self.client.get("/api/prices/my/").data["results"]}
        self.assertIn(self.approved.pk, my_rows)
        self.assertTrue(my_rows[self.approved.pk]["is_hidden_by_owner"])

        # Moderator still sees hidden report in Review Queue with is_hidden_by_owner=True
        self.client.force_authenticate(self.moderator)
        self.assertEqual(self.client.get(f"/api/prices/{self.approved.pk}/").status_code, 200)
        queue_rows = {
            r["id"]: r
            for r in self.client.get("/api/prices/queue/?status=approved").data["results"]
        }
        self.assertIn(self.approved.pk, queue_rows)
        self.assertTrue(queue_rows[self.approved.pk]["is_hidden_by_owner"])

        # Unhiding restores public visibility
        self.client.force_authenticate(self.owner)
        self.assertEqual(
            self.client.patch(
                f"/api/prices/my/{self.approved.pk}/visibility/",
                {"hidden": False},
                format="json",
            ).status_code,
            200,
        )
        self.client.force_authenticate(None)
        self.assertEqual(
            self.client.get(f"/api/catalog/items/{self.item.pk}/").data["summary"]["count"], 3
        )
        self.assertEqual(self.client.get(f"/api/prices/{self.approved.pk}/").status_code, 200)

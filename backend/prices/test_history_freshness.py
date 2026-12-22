from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

from django.contrib.admin.sites import AdminSite
from django.contrib.auth import get_user_model
from django.contrib.messages.storage.fallback import FallbackStorage
from django.core.cache import cache
from django.db import IntegrityError, connections, transaction
from django.test import RequestFactory, TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit

from .admin import PriceConfirmationAdmin, PriceSubmissionAdmin
from .freshness import (
    FRESHNESS_AGING,
    FRESHNESS_OUTDATED,
    FRESHNESS_RECENT,
    FRESHNESS_RECHECK,
    calculate_freshness,
)
from .models import PriceConfirmation, PriceSubmission
from .services import create_submission, review_submission

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


class FreshnessRuleTests(TestCase):
    def test_freshness_boundaries(self):
        now = timezone.now()
        cases = [
            (0, FRESHNESS_RECENT),
            (30, FRESHNESS_RECENT),
            (31, FRESHNESS_AGING),
            (90, FRESHNESS_AGING),
            (91, FRESHNESS_RECHECK),
            (180, FRESHNESS_RECHECK),
            (181, FRESHNESS_OUTDATED),
            (400, FRESHNESS_OUTDATED),
        ]
        for days, expected in cases:
            with self.subTest(days=days):
                result = calculate_freshness(now - timedelta(days=days))
                self.assertEqual(result["status"], expected)
                self.assertEqual(result["days_since_verified"], days)

        empty = calculate_freshness(None)
        self.assertIsNone(empty["status"])
        self.assertIsNone(empty["days_since_verified"])


class PriceHistoryAndFreshnessTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            "sokha", "sokha@example.com", PASSWORD, phone="+85512345678", phone_verified=True
        )
        self.other = User.objects.create_user(
            "dara", "dara@example.com", PASSWORD, phone="+85512999888", phone_verified=True
        )
        self.admin = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        self.category = Category.objects.create(name_en="Food", name_km="ម្ហូប")
        self.unit = Unit.objects.create(name_en="plate", name_km="ចាន")
        self.item = Item.objects.create(
            category=self.category, unit=self.unit, name_en="Fried rice", name_km="បាយឆា"
        )
        self.area = Area.objects.create(name="Battambang City")
        self.loc_a = Location.objects.create(area=self.area, name="Old Market", is_approved=True)
        self.loc_b = Location.objects.create(area=self.area, name="Riverside", is_approved=True)

    def submit_and_approve(self, price_riel, *, location=None, user=None, days_ago=0):
        loc = location or self.loc_a
        sub = create_submission(
            user=user or self.user,
            price_riel=price_riel,
            price_date=timezone.localdate(),
            category=self.category,
            item=self.item,
            location=loc,
        )
        self.assertEqual(sub.status, PriceSubmission.Status.PENDING)
        self.assertEqual(sub.price_status, PriceSubmission.PriceStatus.PENDING)
        approved = review_submission(
            sub.pk, self.admin, PriceSubmission.Status.APPROVED, confirm_flagged=True
        )
        if days_ago:
            verified_ts = timezone.now() - timedelta(days=days_ago)
            PriceSubmission.objects.filter(pk=approved.pk).update(verified_at=verified_ts)
            approved.refresh_from_db()
        return approved

    def test_approval_promotes_new_price_and_preserves_previous_as_outdated(self):
        first = self.submit_and_approve(5000, days_ago=40)
        self.assertEqual(first.price_status, PriceSubmission.PriceStatus.CURRENT)
        self.assertEqual(first.verified_by, self.admin)
        self.assertIsNotNone(first.verified_at)

        # Pending submission does not change the current price.
        pending = create_submission(
            user=self.other,
            price_riel=6000,
            price_date=timezone.localdate(),
            category=self.category,
            item=self.item,
            location=self.loc_a,
        )
        first.refresh_from_db()
        self.assertEqual(first.price_status, PriceSubmission.PriceStatus.CURRENT)
        self.assertEqual(pending.price_status, PriceSubmission.PriceStatus.PENDING)

        # Approving pending promotes it to current and marks first as outdated without overwriting/deleting it.
        second = review_submission(pending.pk, self.admin, PriceSubmission.Status.APPROVED)
        first.refresh_from_db()
        self.assertEqual(first.price_riel, 5000)
        self.assertEqual(first.status, PriceSubmission.Status.APPROVED)
        self.assertEqual(first.price_status, PriceSubmission.PriceStatus.OUTDATED)
        self.assertEqual(second.price_status, PriceSubmission.PriceStatus.CURRENT)
        self.assertEqual(PriceSubmission.objects.count(), 2)

        # Separate location keeps its own independent current price.
        loc_b_price = self.submit_and_approve(7500, location=self.loc_b)
        second.refresh_from_db()
        self.assertEqual(second.price_status, PriceSubmission.PriceStatus.CURRENT)
        self.assertEqual(loc_b_price.price_status, PriceSubmission.PriceStatus.CURRENT)

    def test_rejected_submission_never_affects_current_price(self):
        current = self.submit_and_approve(5000)
        bad = create_submission(
            user=self.other,
            price_riel=9999,
            price_date=timezone.localdate(),
            category=self.category,
            item=self.item,
            location=self.loc_a,
        )
        review_submission(bad.pk, self.admin, PriceSubmission.Status.REJECTED, reason="Typo")
        current.refresh_from_db()
        bad.refresh_from_db()
        self.assertEqual(current.price_status, PriceSubmission.PriceStatus.CURRENT)
        self.assertEqual(bad.price_status, PriceSubmission.PriceStatus.REJECTED)
        self.assertIsNone(bad.verified_at)

    def test_partial_unique_constraint_prevents_two_current_prices_same_item_location(self):
        self.submit_and_approve(5000)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                PriceSubmission.objects.create(
                    item=self.item,
                    location=self.loc_a,
                    user=self.other,
                    price_riel=6000,
                    price_date=timezone.localdate(),
                    status=PriceSubmission.Status.APPROVED,
                    price_status=PriceSubmission.PriceStatus.CURRENT,
                )

    def test_visitor_confirmation_records_once_and_never_changes_price(self):
        old_price = self.submit_and_approve(5000, days_ago=10)
        current = self.submit_and_approve(6000)
        original_verified_at = current.verified_at

        # Anonymous cannot confirm.
        anon = self.client.post(f"/api/prices/{current.pk}/confirm/")
        self.assertEqual(anon.status_code, 401)

        # Authenticated user cannot confirm an outdated price.
        self.client.force_authenticate(self.user)
        outdated_res = self.client.post(f"/api/prices/{old_price.pk}/confirm/")
        self.assertEqual(outdated_res.status_code, 404)

        # First confirmation succeeds.
        res = self.client.post(f"/api/prices/{current.pk}/confirm/")
        self.assertEqual(res.status_code, 201)
        self.assertTrue(res.data["confirmed"])
        self.assertEqual(res.data["confirmation_count"], 1)

        # Duplicate confirmation by same user returns 409 without adding a second row.
        dup = self.client.post(f"/api/prices/{current.pk}/confirm/")
        self.assertEqual(dup.status_code, 409)
        self.assertTrue(dup.data["confirmed_by_me"])
        self.assertEqual(PriceConfirmation.objects.count(), 1)

        # Second user can confirm the same current price.
        self.client.force_authenticate(self.other)
        res2 = self.client.post(f"/api/prices/{current.pk}/confirm/")
        self.assertEqual(res2.status_code, 201)
        self.assertEqual(res2.data["confirmation_count"], 2)

        # Price and admin verification timestamp are completely unchanged.
        current.refresh_from_db()
        self.assertEqual(current.price_riel, 6000)
        self.assertEqual(current.verified_at, original_verified_at)

    def test_item_detail_returns_current_price_freshness_and_history_beyond_90_days(self):
        very_old = self.submit_and_approve(4000, days_ago=250)
        PriceSubmission.objects.filter(pk=very_old.pk).update(
            price_date=timezone.localdate() - timedelta(days=250)
        )
        current = self.submit_and_approve(5500, days_ago=120)
        PriceSubmission.objects.filter(pk=current.pk).update(
            price_date=timezone.localdate() - timedelta(days=120)
        )
        PriceConfirmation.objects.create(submission=current, user=self.other)

        self.client.force_authenticate(self.other)
        detail = self.client.get(f"/api/catalog/items/{self.item.pk}/").data

        # 90-day summary is empty, yet current price and full history remain preserved & visible!
        self.assertEqual(detail["summary"]["count"], 0)
        self.assertEqual(detail["current_price"]["id"], current.pk)
        self.assertEqual(detail["current_price"]["price_status"], "current")
        self.assertEqual(detail["current_price"]["freshness"]["status"], FRESHNESS_RECHECK)
        self.assertEqual(detail["current_price"]["confirmation_count"], 1)
        self.assertTrue(detail["current_price"]["confirmed_by_me"])
        self.assertEqual(detail["price_history_count"], 2)
        self.assertEqual(
            [r["price_status"] for r in detail["price_history_records"]],
            ["current", "outdated"],
        )
        # No usernames leaked in public payload.
        for forbidden in ("submitted_by", "verified_by", "user"):
            self.assertNotIn(forbidden, detail["current_price"])
            self.assertNotIn(forbidden, detail["price_history_records"][0])

    def test_admin_dashboard_freshness_history_confirmations_and_reverify(self):
        recent_item = self.item
        aging_item = Item.objects.create(category=self.category, unit=self.unit, name_en="Noodles")
        recheck_item = Item.objects.create(category=self.category, unit=self.unit, name_en="Coffee")
        outdated_item = Item.objects.create(category=self.category, unit=self.unit, name_en="Tea")

        def make_current(item, price, days):
            sub = create_submission(
                user=self.user,
                price_riel=price,
                price_date=timezone.localdate(),
                category=self.category,
                item=item,
                location=self.loc_a,
            )
            approved = review_submission(sub.pk, self.admin, PriceSubmission.Status.APPROVED)
            PriceSubmission.objects.filter(pk=approved.pk).update(
                verified_at=timezone.now() - timedelta(days=days)
            )
            return approved

        make_current(recent_item, 5000, 5)
        make_current(aging_item, 6000, 45)
        recheck_sub = make_current(recheck_item, 4000, 120)
        outdated_sub = make_current(outdated_item, 2500, 220)
        PriceConfirmation.objects.create(submission=recheck_sub, user=self.other)

        # Contributor cannot access admin history/confirmations or reverify.
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.get("/api/manage/price-history/").status_code, 403)
        self.assertEqual(self.client.get("/api/manage/confirmations/").status_code, 403)
        self.assertEqual(self.client.post(f"/api/prices/{recheck_sub.pk}/reverify/").status_code, 403)

        # Moderator sees exact freshness counts and lists.
        self.client.force_authenticate(self.admin)
        dash = self.client.get("/api/manage/dashboard/").data
        self.assertEqual(
            dash["freshness_counts"],
            {
                FRESHNESS_RECENT: 1,
                FRESHNESS_AGING: 1,
                FRESHNESS_RECHECK: 1,
                FRESHNESS_OUTDATED: 1,
            },
        )
        self.assertEqual([r["id"] for r in dash["needs_rechecking"]], [recheck_sub.pk])
        self.assertEqual([r["id"] for r in dash["possibly_outdated"]], [outdated_sub.pk])
        self.assertEqual(dash["confirmations_total"], 1)
        self.assertEqual(dash["confirmations_7d"], 1)
        self.assertEqual(dash["recent_confirmations"][0]["confirmed_by"], "dara")

        # Item price history filter returns full metadata.
        hist = self.client.get(f"/api/manage/price-history/?item={recheck_item.pk}").data
        self.assertEqual(hist["count"], 1)
        self.assertEqual(hist["results"][0]["submitted_by"], "sokha")
        self.assertEqual(hist["results"][0]["verified_by"], "boss")

        # Re-verify refreshes freshness without changing price amount.
        rev_res = self.client.post(f"/api/prices/{recheck_sub.pk}/reverify/")
        self.assertEqual(rev_res.status_code, 200)
        self.assertEqual(rev_res.data["price_riel"], 4000)
        self.assertEqual(rev_res.data["freshness"]["status"], FRESHNESS_RECENT)

        # Re-verify rejects non-current rows with 409.
        pending = create_submission(
            user=self.user,
            price_riel=4500,
            price_date=timezone.localdate(),
            category=self.category,
            item=recheck_item,
            location=self.loc_a,
        )
        self.assertEqual(self.client.post(f"/api/prices/{pending.pk}/reverify/").status_code, 409)

    def test_admin_blocks_deleting_approved_historical_prices_and_confirmations_readonly(self):
        approved = self.submit_and_approve(5000)
        pending = create_submission(
            user=self.other,
            price_riel=5500,
            price_date=timezone.localdate(),
            category=self.category,
            item=self.item,
            location=self.loc_a,
        )
        model_admin = PriceSubmissionAdmin(PriceSubmission, AdminSite())
        req = RequestFactory().post("/admin/prices/pricesubmission/")
        req.user = self.admin
        req.session = {}
        req._messages = FallbackStorage(req)

        self.assertFalse(model_admin.has_delete_permission(req, approved))
        self.assertTrue(model_admin.has_delete_permission(req, pending))

        model_admin.delete_queryset(req, PriceSubmission.objects.all())
        self.assertTrue(PriceSubmission.objects.filter(pk=approved.pk).exists())
        self.assertFalse(PriceSubmission.objects.filter(pk=pending.pk).exists())

        conf_admin = PriceConfirmationAdmin(PriceConfirmation, AdminSite())
        self.assertFalse(conf_admin.has_add_permission(req))
        self.assertFalse(conf_admin.has_change_permission(req))


class ConcurrentApprovalTests(TransactionTestCase):
    def test_concurrent_approvals_for_same_item_location_leave_exactly_one_current(self):
        user = User.objects.create_user("sokha", password=PASSWORD, phone_verified=True)
        admin = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="plate")
        item = Item.objects.create(category=category, unit=unit, name_en="Fried rice")
        area = Area.objects.create(name="City")
        location = Location.objects.create(area=area, name="Old Market", is_approved=True)

        subs = [
            PriceSubmission.objects.create(
                category=category,
                item=item,
                location=location,
                user=user,
                price_riel=5000 + i * 500,
                price_date=timezone.localdate(),
                status=PriceSubmission.Status.PENDING,
                price_status=PriceSubmission.PriceStatus.PENDING,
            )
            for i in range(4)
        ]

        barrier = Barrier(len(subs))

        def approve_worker(sub_id):
            try:
                barrier.wait(timeout=5)
                review_submission(sub_id, admin, PriceSubmission.Status.APPROVED, confirm_flagged=True)
                return "ok"
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=len(subs)) as pool:
            results = list(pool.map(approve_worker, [s.pk for s in subs]))

        self.assertEqual(results, ["ok"] * len(subs))
        current_count = PriceSubmission.objects.filter(
            item=item, location=location, price_status=PriceSubmission.PriceStatus.CURRENT
        ).count()
        outdated_count = PriceSubmission.objects.filter(
            item=item, location=location, price_status=PriceSubmission.PriceStatus.OUTDATED
        ).count()
        self.assertEqual(current_count, 1)
        self.assertEqual(outdated_count, len(subs) - 1)

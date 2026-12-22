from datetime import timedelta
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit

from .models import PriceSubmission
from .quality import evaluate_flags
from .services import Flagged, create_submission, review_submission
from .stats import approved_prices, summarize

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


class QualityBase:
    def build(self):
        self.boss = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        self.user = User.objects.create_user(
            "sokha", password=PASSWORD, phone="+85512000001", phone_verified=True
        )
        self.other = User.objects.create_user(
            "dara", password=PASSWORD, phone="+85512000002", phone_verified=True
        )
        self.category = Category.objects.create(name_en="Food")
        self.item = Item.objects.create(
            category=self.category, unit=Unit.objects.create(name_en="plate"), name_en="Fried rice"
        )
        self.location = Location.objects.create(
            area=Area.objects.create(name="Battambang City"), name="Old Market"
        )
        self.today = timezone.localdate()

    def approved(self, *prices):
        for price in prices:
            PriceSubmission.objects.create(
                item=self.item, location=self.location, user=self.boss, price_riel=price,
                price_date=self.today, status="approved", source="team",
            )

    def submit(self, price, user=None, days_ago=0, suggested=""):
        return create_submission(
            user=user or self.user,
            price_riel=price,
            price_date=self.today - timedelta(days=days_ago),
            category=self.category,
            item=None if suggested else self.item,
            suggested_name=suggested,
            location=self.location,
        )


class OutlierTests(QualityBase, TestCase):
    def setUp(self):
        self.build()

    def test_an_extra_zero_is_named(self):
        self.approved(4000, 5000, 6000)
        flagged = self.submit(50000)
        self.assertTrue(flagged.is_outlier)
        self.assertEqual(flagged.status, "pending")
        self.assertIn("extra zero", flagged.flag_note)

    def test_hundred_times_typo_is_explained_and_stays_pending(self):
        self.approved(4000, 5000, 6000)
        flagged = self.submit(500000)
        self.assertTrue(flagged.is_outlier)
        self.assertEqual(flagged.status, "pending")
        self.assertIn("100×", flagged.flag_note)

    def test_a_missing_zero_is_named(self):
        self.approved(4000, 5000, 6000)
        flagged = self.submit(500)
        self.assertTrue(flagged.is_outlier)
        self.assertIn("missing zero", flagged.flag_note)

    def test_far_but_not_a_typo(self):
        self.approved(4000, 5000, 6000)
        flagged = self.submit(20000)
        self.assertTrue(flagged.is_outlier)
        self.assertIn("Far above", flagged.flag_note)

    def test_ordinary_prices_pass(self):
        self.approved(4000, 5000, 6000)
        for price in (3500, 9000):
            self.assertFalse(self.submit(price).is_outlier, price)

    def test_too_few_reports_means_no_judgement(self):
        self.approved(4000, 5000)
        self.assertFalse(self.submit(50000).is_outlier)

    def test_the_spread_rule_applies_with_five_reports(self):
        self.approved(5000, 5000, 5000, 5000, 5000)
        self.assertTrue(self.submit(8000).is_outlier)
        self.assertFalse(self.submit(7000).is_outlier)

    def test_suggestions_without_an_item_are_not_checked_for_outliers(self):
        self.approved(4000, 5000, 6000)
        self.assertFalse(self.submit(50000, suggested="Fried noodles").is_outlier)

    def test_decided_prices_are_not_checked_again(self):
        self.approved(4000, 5000, 6000)
        submission = self.submit(50000)
        submission.is_outlier = False
        submission.status = "approved"
        submission.save()
        evaluate_flags(submission)
        submission.refresh_from_db()
        self.assertFalse(submission.is_outlier)


class DuplicateTests(QualityBase, TestCase):
    def setUp(self):
        self.build()

    def test_same_person_item_place_price_and_day(self):
        first = self.submit(5000)
        second = self.submit(5000)
        first.refresh_from_db()
        self.assertFalse(first.is_duplicate)
        self.assertTrue(second.is_duplicate)
        self.assertIn(f"#{first.pk}", second.flag_note)

    def test_a_day_apart_still_counts(self):
        self.submit(5000)
        self.assertTrue(self.submit(5000, days_ago=1).is_duplicate)

    def test_two_days_apart_is_a_new_report(self):
        self.submit(5000)
        self.assertFalse(self.submit(5000, days_ago=2).is_duplicate)

    def test_other_people_and_other_prices_are_not_duplicates(self):
        self.submit(5000)
        self.assertFalse(self.submit(5000, user=self.other).is_duplicate)
        self.assertFalse(self.submit(5100).is_duplicate)

    def test_a_rejected_earlier_report_does_not_count(self):
        first = self.submit(5000)
        first.status = "rejected"
        first.save()
        self.assertFalse(self.submit(5000).is_duplicate)

    def test_typed_names_are_compared_ignoring_case(self):
        self.submit(5000, suggested="Fried noodles")
        self.assertTrue(self.submit(5000, suggested="fried noodles").is_duplicate)

    def test_rejecting_first_report_clears_sibling_duplicate_flag(self):
        first = self.submit(5000)
        second = self.submit(5000)
        self.assertTrue(second.is_duplicate)
        review_submission(first.pk, self.boss, "rejected", "Unclear photo")
        second.refresh_from_db()
        self.assertFalse(second.is_duplicate)
        self.assertEqual(second.flag_note, "")

    def test_pending_report_edited_to_match_later_approved_report_is_flagged(self):
        pending = self.submit(6000)
        later = self.submit(5000)
        review_submission(later.pk, self.boss, "approved")
        pending.price_riel = 5000
        pending.save(update_fields=["price_riel"])
        evaluate_flags(pending)
        pending.refresh_from_db()
        self.assertTrue(pending.is_duplicate)
        self.assertIn(f"#{later.pk}", pending.flag_note)


class ConfirmationTests(QualityBase, TestCase):
    def setUp(self):
        self.build()
        self.approved(4000, 5000, 6000)
        self.flagged = self.submit(50000)

    def test_a_flagged_price_cannot_be_approved_without_confirmation(self):
        with self.assertRaises(Flagged) as caught:
            review_submission(self.flagged.pk, self.boss, "approved")
        self.assertIn("extra zero", caught.exception.note)
        self.flagged.refresh_from_db()
        self.assertEqual(self.flagged.status, "pending")

    def test_confirming_clears_the_flag_and_records_it(self):
        review_submission(self.flagged.pk, self.boss, "approved", confirm_flagged=True)
        self.flagged.refresh_from_db()
        self.assertEqual(self.flagged.status, "approved")
        self.assertEqual((self.flagged.is_outlier, self.flagged.flag_note), (False, ""))
        self.assertIn("confirmed", self.flagged.reviews.get().reason)
        self.assertEqual(summarize(approved_prices(self.item.id))["count"], 4)

    def test_a_flagged_price_can_be_rejected_without_confirmation(self):
        review_submission(self.flagged.pk, self.boss, "rejected", "Typo")
        self.flagged.refresh_from_db()
        self.assertEqual(self.flagged.status, "rejected")

    def test_flagged_prices_never_count_even_if_they_are_approved(self):
        PriceSubmission.objects.create(
            item=self.item, location=self.location, user=self.user, price_riel=99999,
            price_date=self.today, status="approved", is_outlier=True,
        )
        self.assertEqual(summarize(approved_prices(self.item.id))["count"], 3)


class QualityApiTests(QualityBase, APITestCase):
    def setUp(self):
        cache.clear()
        self.build()
        self.approved(4000, 5000, 6000)
        self.client.force_authenticate(self.user)

    def send(self, price):
        return self.client.post("/api/prices/submit/", {
            "item": self.item.id, "location": self.location.id,
            "price": str(price), "price_date": self.today.isoformat(),
        }, format="json")

    def test_moderators_see_flags_but_contributors_do_not(self):
        response = self.send(50000)
        self.assertEqual(response.status_code, 201)
        self.assertNotIn("flag_note", response.data)
        self.assertNotIn("is_outlier", self.client.get("/api/prices/my/").data["results"][0])
        self.client.force_authenticate(self.boss)
        row = self.client.get("/api/prices/queue/").data["results"][0]
        self.assertTrue(row["is_outlier"])
        self.assertIn("extra zero", row["flag_note"])

    def test_approving_a_flagged_price_needs_confirmation(self):
        pk = self.send(50000).data["id"]
        self.client.force_authenticate(self.boss)
        refused = self.client.post(f"/api/prices/{pk}/approve/")
        self.assertEqual(refused.status_code, 409)
        self.assertIn("flagged", refused.data["detail"])
        allowed = self.client.post(
            f"/api/prices/{pk}/approve/",
            {"confirm_flagged": True, "reason": "Receipt photo verified"},
            format="json",
        )
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed.data["reviewed_by"], "boss")
        self.assertEqual(allowed.data["review_reason"], "Receipt photo verified")
        self.assertIsNotNone(allowed.data["reviewed_at"])
        summary = self.client.get(f"/api/prices/summary/?item={self.item.id}").data
        self.assertEqual(summary["count"], 4)

    def test_queue_separates_outlier_and_duplicate_filters(self):
        outlier_id = self.send(50000).data["id"]
        first_id = self.send(5000).data["id"]
        dup_id = self.send(5000).data["id"]
        self.assertNotEqual(first_id, dup_id)

        self.client.force_authenticate(self.boss)
        outliers = self.client.get("/api/prices/queue/?filter=outlier").data["results"]
        duplicates = self.client.get("/api/prices/queue/?filter=duplicate").data["results"]
        self.assertEqual([r["id"] for r in outliers], [outlier_id])
        self.assertEqual([r["id"] for r in duplicates], [dup_id])

        dash = self.client.get("/api/manage/dashboard/").data["queue_counts"]
        self.assertEqual(dash["outlier"], 1)
        self.assertEqual(dash["duplicate"], 1)

    def test_fixing_the_typo_clears_the_flag(self):
        pk = self.send(50000).data["id"]
        self.client.force_authenticate(self.boss)
        self.client.patch(f"/api/prices/{pk}/edit/", {"price_riel": 5000}, format="json")
        self.assertFalse(PriceSubmission.objects.get(pk=pk).is_outlier)
        self.assertEqual(self.client.post(f"/api/prices/{pk}/approve/").status_code, 200)


class QualityAdminTests(QualityBase, TestCase):
    def setUp(self):
        self.build()
        self.approved(4000, 5000, 6000)
        self.flagged = self.submit(50000)
        self.client.force_login(self.boss)

    def url(self):
        return reverse("admin:prices_pricesubmission_change", args=[self.flagged.pk])

    def decide(self, **extra):
        data = {
            "item": self.item.id, "location": self.location.id,
            "price_riel": 50000, "price_date": self.today.isoformat(),
            "decision": "approve", "reason": "", "_save": "Save",
        }
        data.update(extra)
        return self.client.post(self.url(), data, follow=True)

    def test_the_queue_shows_the_flag_and_can_filter_by_it(self):
        self.submit(5100)
        base = reverse("admin:prices_pricesubmission_changelist")
        page = self.client.get(base + "?needs=flagged")
        self.assertContains(page, "50,000")
        self.assertContains(page, "Outlier")
        self.assertNotContains(page, "5,100")

    def test_the_review_page_explains_the_flag(self):
        page = self.client.get(self.url())
        self.assertContains(page, "Automatic checks")
        self.assertContains(page, "Possible extra zero")

    def test_approving_without_confirmation_is_refused(self):
        response = self.decide()
        self.assertContains(response, "Not approved yet")
        self.flagged.refresh_from_db()
        self.assertEqual(self.flagged.status, "pending")

    def test_approving_with_confirmation_works(self):
        self.decide(confirm_flagged="on")
        self.flagged.refresh_from_db()
        self.assertEqual(self.flagged.status, "approved")
        self.assertFalse(self.flagged.is_outlier)

    def test_fixing_the_typo_needs_no_confirmation(self):
        self.decide(price_riel=5000)
        self.flagged.refresh_from_db()
        self.assertEqual((self.flagged.price_riel, self.flagged.status), (5000, "approved"))

    def test_bulk_approve_skips_flagged_prices(self):
        response = self.client.post(reverse("admin:prices_pricesubmission_changelist"), {
            "action": "approve_selected", "_selected_action": [self.flagged.pk], "index": "0",
        }, follow=True)
        self.assertContains(response, "flagged them")
        self.flagged.refresh_from_db()
        self.assertEqual(self.flagged.status, "pending")


class RecheckCommandTests(QualityBase, TestCase):
    def test_pending_prices_are_checked_again(self):
        self.build()
        self.approved(4000, 5000, 6000)
        raw = PriceSubmission.objects.create(
            item=self.item, location=self.location, user=self.user,
            price_riel=50000, price_date=self.today,
        )
        call_command("recheck_flags", stdout=StringIO())
        raw.refresh_from_db()
        self.assertTrue(raw.is_outlier)

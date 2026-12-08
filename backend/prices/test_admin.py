from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from catalog.models import Area, Category, Item, Location, Unit

from .models import ModerationReview, PriceSubmission

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


class AdminReviewTests(TestCase):
    def setUp(self):
        self.boss = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        self.user = User.objects.create_user("sokha", password=PASSWORD, phone_verified=True)
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="plate")
        self.item = Item.objects.create(category=category, unit=unit, name_en="Fried rice")
        self.location = Location.objects.create(
            area=Area.objects.create(name="Battambang City"), name="Old Market"
        )
        self.client.force_login(self.boss)
        self.today = timezone.localdate().isoformat()

    def make(self, price=6000, status="pending"):
        return PriceSubmission.objects.create(
            item=self.item, location=self.location, user=self.user,
            price_riel=price, price_date=timezone.localdate(), status=status,
        )

    def changelist(self, query=""):
        return self.client.get(reverse("admin:prices_pricesubmission_changelist") + query)

    def change_url(self, submission):
        return reverse("admin:prices_pricesubmission_change", args=[submission.pk])

    def run_action(self, action, submissions, query="", **extra):
        data = {"action": action, "_selected_action": [s.pk for s in submissions], "index": "0"}
        data.update(extra)
        url = reverse("admin:prices_pricesubmission_changelist") + query
        return self.client.post(url, data, follow=True)

    def test_queue_opens_on_pending_and_can_show_the_rest(self):
        self.make(5111, "pending")
        self.make(6222, "approved")
        page = self.changelist()
        self.assertContains(page, "5,111")
        self.assertNotContains(page, "6,222")
        self.assertContains(self.changelist("?status=approved"), "6,222")
        everything = self.changelist("?status=all")
        self.assertContains(everything, "5,111")
        self.assertContains(everything, "6,222")

    def test_only_staff_can_open_the_admin(self):
        self.client.force_login(self.user)
        self.assertEqual(self.changelist().status_code, 302)

    def test_bulk_approve_records_the_reviewer(self):
        a, b = self.make(5000), self.make(5200)
        self.run_action("approve_selected", [a, b])
        for submission in (a, b):
            submission.refresh_from_db()
            self.assertEqual(submission.status, "approved")
            review = submission.reviews.get()
            self.assertEqual((review.reviewer, review.decision), (self.boss, "approved"))

    def test_bulk_approve_skips_prices_that_were_already_decided(self):
        pending = self.make(5000)
        done = self.make(5200, "approved")
        response = self.run_action("approve_selected", [pending, done], query="?status=all")
        self.assertContains(response, "1 price(s) approved.")
        self.assertContains(response, "skipped because they were already reviewed")
        self.assertEqual(done.reviews.count(), 0)

    def test_bulk_reject_asks_for_a_reason_first(self):
        submission = self.make()
        page = self.run_action("reject_selected", [submission])
        self.assertContains(page, "Reason")
        submission.refresh_from_db()
        self.assertEqual(submission.status, "pending")

        page = self.run_action("reject_selected", [submission], apply="1", reason="")
        self.assertContains(page, "Write a reason")
        submission.refresh_from_db()
        self.assertEqual(submission.status, "pending")

        self.run_action("reject_selected", [submission], apply="1", reason="Price looks too high")
        submission.refresh_from_db()
        self.assertEqual(submission.status, "rejected")
        self.assertEqual(submission.reviews.get().reason, "Price looks too high")

    def test_change_page_fixes_a_typo_and_approves(self):
        submission = self.make(50000)
        response = self.client.post(self.change_url(submission), {
            "item": self.item.id, "location": self.location.id,
            "price_riel": 5000, "price_date": self.today,
            "decision": "approve", "reason": "", "_save": "Save",
        })
        self.assertEqual(response.status_code, 302)
        submission.refresh_from_db()
        self.assertEqual((submission.price_riel, submission.status), (5000, "approved"))
        self.assertEqual(submission.reviews.get().reviewer, self.boss)

    def test_rejecting_on_the_change_page_needs_a_reason(self):
        submission = self.make()
        response = self.client.post(self.change_url(submission), {
            "item": self.item.id, "location": self.location.id,
            "price_riel": 6000, "price_date": self.today,
            "decision": "reject", "reason": "", "_save": "Save",
        })
        self.assertEqual(response.status_code, 200)
        submission.refresh_from_db()
        self.assertEqual(submission.status, "pending")

    def test_decided_prices_are_read_only(self):
        submission = self.make(6000, "approved")
        page = self.client.get(self.change_url(submission))
        self.assertEqual(page.status_code, 200)
        self.assertNotContains(page, 'name="decision"')
        self.client.post(self.change_url(submission), {"price_riel": 1, "_save": "Save"})
        submission.refresh_from_db()
        self.assertEqual(submission.price_riel, 6000)

    def test_change_page_compares_the_price_with_approved_ones(self):
        for price in (4000, 5000, 6000):
            self.make(price, "approved")
        pending = self.make(9000)
        page = self.client.get(self.change_url(pending))
        self.assertContains(page, "Average")
        self.assertContains(page, "Above the usual range")

    def test_team_price_can_be_added_and_approved_in_one_step(self):
        response = self.client.post(reverse("admin:prices_pricesubmission_add"), {
            "item": self.item.id, "location": self.location.id,
            "price_riel": 5500, "price_date": self.today,
            "decision": "approve", "reason": "",
            "photos-TOTAL_FORMS": 0, "photos-INITIAL_FORMS": 0,
            "photos-MIN_NUM_FORMS": 0, "photos-MAX_NUM_FORMS": 1000,
            "_save": "Save",
        })
        self.assertEqual(response.status_code, 302)
        submission = PriceSubmission.objects.get()
        self.assertEqual((submission.source, submission.status, submission.user), ("team", "approved", self.boss))
        self.assertEqual(submission.reviews.get().reason, "Entered by the team.")

    def test_review_history_cannot_be_forged(self):
        self.assertEqual(self.client.get(reverse("admin:prices_moderationreview_add")).status_code, 403)
        self.assertEqual(ModerationReview.objects.count(), 0)
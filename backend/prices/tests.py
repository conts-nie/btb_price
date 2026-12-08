import io
import tempfile
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit

from .models import PriceSubmission

User = get_user_model()
URL = "/api/prices/submit/"


def make_image_file(name="receipt.png"):
    buffer = io.BytesIO()
    Image.new("RGB", (10, 10), "white").save(buffer, "PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


class SubmitPriceTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("sokha", "sokha@example.com", "Str0ng-pass-123", phone_verified=True)
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="plate")
        self.item = Item.objects.create(category=category, unit=unit, name_en="Fried rice")
        area = Area.objects.create(name="Battambang City")
        self.location = Location.objects.create(area=area, name="Old Market")
        self.client.force_authenticate(self.user)

    def payload(self, **extra):
        data = {
            "item": self.item.id,
            "location": self.location.id,
            "price": "6000",
            "price_date": timezone.localdate().isoformat(),
        }
        data.update(extra)
        return data

    def test_login_required(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post(URL, self.payload()).status_code, 401)

    def test_valid_submission_is_pending_and_from_user(self):
        response = self.client.post(URL, self.payload(), format="json")
        self.assertEqual(response.status_code, 201)
        submission = PriceSubmission.objects.get()
        self.assertEqual(submission.price_riel, 6000)
        self.assertEqual(submission.status, "pending")
        self.assertEqual(submission.source, "user")
        self.assertEqual(submission.user, self.user)

    def test_dollar_price_is_converted_to_riel(self):
        response = self.client.post(URL, self.payload(price="1.5", currency="USD"), format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(PriceSubmission.objects.get().price_riel, 6000)

    def test_client_cannot_choose_status_or_source(self):
        self.client.post(
            URL, self.payload(status="approved", source="team", is_outlier=True), format="json"
        )
        submission = PriceSubmission.objects.get()
        self.assertEqual(submission.status, "pending")
        self.assertEqual(submission.source, "user")
        self.assertFalse(submission.is_outlier)

    def test_team_member_submission_is_marked_team_but_still_pending(self):
        boss = User.objects.create_superuser("boss", "boss@example.com", "Str0ng-pass-123")
        self.client.force_authenticate(boss)
        self.client.post(URL, self.payload(), format="json")
        submission = PriceSubmission.objects.get()
        self.assertEqual(submission.source, "team")
        self.assertEqual(submission.status, "pending")

    def test_zero_or_negative_price_rejected(self):
        for bad in ("0", "-500"):
            response = self.client.post(URL, self.payload(price=bad), format="json")
            self.assertEqual(response.status_code, 400)

    def test_unrealistic_price_rejected(self):
        response = self.client.post(URL, self.payload(price="99999999"), format="json")
        self.assertEqual(response.status_code, 400)

    def test_future_and_old_dates_rejected(self):
        today = timezone.localdate()
        for bad in (today + timedelta(days=1), today - timedelta(days=61)):
            response = self.client.post(
                URL, self.payload(price_date=bad.isoformat()), format="json"
            )
            self.assertEqual(response.status_code, 400)

    def test_inactive_item_and_unapproved_location_rejected(self):
        self.item.is_active = False
        self.item.save()
        self.assertEqual(self.client.post(URL, self.payload(), format="json").status_code, 400)
        self.item.is_active = True
        self.item.save()
        self.location.is_approved = False
        self.location.save()
        self.assertEqual(self.client.post(URL, self.payload(), format="json").status_code, 400)

    def test_non_image_upload_rejected(self):
        fake = SimpleUploadedFile("note.txt", b"hello", content_type="text/plain")
        response = self.client.post(URL, self.payload(photo=fake), format="multipart")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(PriceSubmission.objects.count(), 0)

    @override_settings(MEDIA_ROOT=tempfile.mkdtemp())
    def test_photo_is_saved_with_submission(self):
        response = self.client.post(
            URL, self.payload(photo=make_image_file()), format="multipart"
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(PriceSubmission.objects.get().photos.count(), 1)

    def test_my_submissions_shows_only_own(self):
        self.client.post(URL, self.payload(), format="json")
        other = User.objects.create_user("dara", "dara@example.com", "Str0ng-pass-123")
        self.client.force_authenticate(other)
        response = self.client.get("/api/prices/my/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["results"] if "results" in response.data else response.data), 0)
class ReviewTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.contributor = User.objects.create_user("sokha", "sokha@example.com", "Str0ng-pass-123")
        self.admin = User.objects.create_superuser("boss", "boss@example.com", "Str0ng-pass-123")
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="plate")
        item = Item.objects.create(category=category, unit=unit, name_en="Fried rice")
        area = Area.objects.create(name="Battambang City")
        location = Location.objects.create(area=area, name="Old Market")
        self.submission = PriceSubmission.objects.create(
            item=item, location=location, user=self.contributor,
            price_riel=6000, price_date=timezone.localdate(),
        )
        self.pk = self.submission.pk

    def approve(self):
        return self.client.post(f"/api/prices/{self.pk}/approve/")

    def test_anonymous_cannot_approve(self):
        self.assertEqual(self.approve().status_code, 401)

    def test_contributor_cannot_approve_reject_or_see_queue(self):
        self.client.force_authenticate(self.contributor)
        self.assertEqual(self.approve().status_code, 403)
        self.assertEqual(
            self.client.post(f"/api/prices/{self.pk}/reject/", {"reason": "x"}).status_code, 403
        )
        self.assertEqual(self.client.get("/api/prices/queue/").status_code, 403)
        self.submission.refresh_from_db()
        self.assertEqual(self.submission.status, "pending")

    def test_admin_can_approve_and_review_is_recorded(self):
        self.client.force_authenticate(self.admin)
        response = self.approve()
        self.assertEqual(response.status_code, 200)
        self.submission.refresh_from_db()
        self.assertEqual(self.submission.status, "approved")
        review = self.submission.reviews.get()
        self.assertEqual(review.reviewer, self.admin)
        self.assertEqual(review.decision, "approved")

    def test_reject_requires_a_reason(self):
        self.client.force_authenticate(self.admin)
        response = self.client.post(f"/api/prices/{self.pk}/reject/", {}, format="json")
        self.assertEqual(response.status_code, 400)
        self.submission.refresh_from_db()
        self.assertEqual(self.submission.status, "pending")

    def test_rejected_reason_is_visible_to_the_contributor(self):
        self.client.force_authenticate(self.admin)
        self.client.post(
            f"/api/prices/{self.pk}/reject/", {"reason": "Price looks too high"}, format="json"
        )
        self.client.force_authenticate(self.contributor)
        response = self.client.get("/api/prices/my/")
        row = response.data["results"][0]
        self.assertEqual(row["status"], "rejected")
        self.assertEqual(row["review_reason"], "Price looks too high")

    def test_cannot_review_the_same_price_twice(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.approve().status_code, 200)
        self.assertEqual(self.approve().status_code, 409)
        self.assertEqual(self.submission.reviews.count(), 1)

    def test_queue_lists_only_pending(self):
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get("/api/prices/queue/").data["count"], 1)
        self.approve()
        self.assertEqual(self.client.get("/api/prices/queue/").data["count"], 0)
        self.assertEqual(self.client.get("/api/prices/queue/?status=approved").data["count"], 1)

    def test_admin_can_fix_a_pending_price_but_not_an_approved_one(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(
            f"/api/prices/{self.pk}/edit/", {"price_riel": 5000}, format="json"
        )
        self.assertEqual(response.status_code, 200)
        self.submission.refresh_from_db()
        self.assertEqual(self.submission.price_riel, 5000)
        self.approve()
        response = self.client.patch(
            f"/api/prices/{self.pk}/edit/", {"price_riel": 1}, format="json"
        )
        self.assertEqual(response.status_code, 409)
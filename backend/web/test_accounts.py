import io
import tempfile
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image

from catalog.models import Area, Category, Item, Location, Unit
from prices.models import ModerationReview, PriceSubmission, SubmissionPhoto
from prices.services import HOURLY_SUBMISSION_LIMIT

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


def image_file(name="receipt.png"):
    buffer = io.BytesIO()
    Image.new("RGB", (10, 10), "white").save(buffer, "PNG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


@override_settings(LANGUAGE_CODE="en")
class SiteTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sokha", "sokha@example.com", PASSWORD, phone_verified=True)
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="plate")
        self.item = Item.objects.create(category=category, unit=unit, name_en="Fried rice")
        self.location = Location.objects.create(
            area=Area.objects.create(name="Battambang City"), name="Old Market"
        )

    def form_data(self, **extra):
        data = {
            "category": self.item.category.id,
            "item": self.item.id,
            "location": self.location.id,
            "price": "6000",
            "currency": "KHR",
            "price_date": timezone.localdate().isoformat(),
            "photo_type": "receipt",
        }
        data.update(extra)
        return data

    def make_submission(self, user=None, price=6000, status="pending"):
        return PriceSubmission.objects.create(
            item=self.item, location=self.location, user=user or self.user,
            price_riel=price, price_date=timezone.localdate(), status=status,
        )


class RegisterAndLoginTests(SiteTestCase):
    def register_data(self, **extra):
        data = {
            "username": "dara", "phone": "012 999 888", "email": "",
            "password1": PASSWORD, "password2": PASSWORD,
        }
        data.update(extra)
        return data

    def test_register_creates_a_contributor_and_goes_to_phone_verification(self):
        response = self.client.post(
            "/register/", self.register_data(role="admin", is_staff="on", phone_verified="on")
        )
        self.assertRedirects(response, "/verify-phone/", fetch_redirect_response=False)
        user = User.objects.get(username="dara")
        self.assertEqual((user.role, user.is_staff, user.phone_verified), ("contributor", False, False))
        self.assertEqual((user.phone, user.email), ("+85512999888", ""))
        self.assertIn("_auth_user_id", self.client.session)

    def test_register_requires_a_valid_phone_and_a_strong_password(self):
        bad_inputs = [
            {"phone": ""},
            {"phone": "abc"},
            {"phone": "12"},
            {"password1": "12345678", "password2": "12345678"},
        ]
        for extra in bad_inputs:
            response = self.client.post("/register/", self.register_data(**extra))
            self.assertEqual(response.status_code, 200, extra)
        self.assertFalse(User.objects.filter(username="dara").exists())

    def test_register_rejects_a_phone_already_verified_by_someone_else(self):
        User.objects.filter(pk=self.user.pk).update(phone="+85512999888", phone_verified=True)
        response = self.client.post("/register/", self.register_data())
        self.assertContains(response, "already linked")
        self.assertFalse(User.objects.filter(username="dara").exists())

    def test_email_is_optional_but_must_be_unique_when_given(self):
        response = self.client.post("/register/", self.register_data(email="SOKHA@example.com"))
        self.assertContains(response, "already registered")
        response = self.client.post("/register/", self.register_data(email="dara@example.com"))
        self.assertEqual(response.status_code, 302)    


    def test_login_works_and_wrong_password_fails(self):
        bad = self.client.post("/login/", {"username": "sokha", "password": "wrong"})
        self.assertEqual(bad.status_code, 200)
        self.assertNotIn("_auth_user_id", self.client.session)
        good = self.client.post("/login/", {"username": "sokha", "password": PASSWORD})
        self.assertRedirects(good, "/", fetch_redirect_response=False)
        self.assertIn("_auth_user_id", self.client.session)

    def test_banned_user_cannot_log_in(self):
        self.user.is_active = False
        self.user.save()
        response = self.client.post("/login/", {"username": "sokha", "password": PASSWORD})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("_auth_user_id", self.client.session)

    def test_login_returns_to_the_page_you_wanted_but_never_to_another_site(self):
        creds = {"username": "sokha", "password": PASSWORD}
        response = self.client.post("/login/?next=/my-prices/", creds)
        self.assertRedirects(response, "/my-prices/", fetch_redirect_response=False)
        self.client.post("/logout/")
        response = self.client.post("/login/?next=https://evil.example/", creds)
        self.assertRedirects(response, "/", fetch_redirect_response=False)

    def test_logout_needs_post(self):
        self.client.force_login(self.user)
        self.assertEqual(self.client.get("/logout/").status_code, 405)
        self.client.post("/logout/")
        self.assertNotIn("_auth_user_id", self.client.session)

    def test_navbar_changes_with_login_state(self):
        self.assertContains(self.client.get("/"), "/login/")
        self.client.force_login(self.user)
        response = self.client.get("/")
        self.assertContains(response, "Log out")
        self.assertContains(response, "sokha")


class SubmitPageTests(SiteTestCase):
    def test_login_is_required(self):
        response = self.client.get("/submit/")
        self.assertRedirects(response, "/login/?next=/submit/", fetch_redirect_response=False)
        self.assertEqual(self.client.post("/submit/", self.form_data()).status_code, 302)
        self.assertEqual(PriceSubmission.objects.count(), 0)

    def test_valid_submission_is_pending_and_confirmed(self):
        self.client.force_login(self.user)
        response = self.client.post("/submit/", self.form_data(), follow=True)
        self.assertRedirects(response, "/my-prices/")
        self.assertContains(response, "Thanks! Your price is waiting for review.")
        submission = PriceSubmission.objects.get()
        self.assertEqual((submission.status, submission.source), ("pending", "user"))
        self.assertEqual((submission.price_riel, submission.user), (6000, self.user))

    def test_dollar_price_is_converted(self):
        self.client.force_login(self.user)
        self.client.post("/submit/", self.form_data(price="1.5", currency="USD"))
        self.assertEqual(PriceSubmission.objects.get().price_riel, 6000)

    def test_team_member_is_marked_as_team_but_still_pending(self):
        boss = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        self.client.force_login(boss)
        self.client.post("/submit/", self.form_data())
        submission = PriceSubmission.objects.get()
        self.assertEqual((submission.source, submission.status), ("team", "pending"))

    def test_bad_input_is_rejected(self):
        self.client.force_login(self.user)
        today = timezone.localdate()
        bad_values = [
            {"price": "0"},
            {"price": "-5"},
            {"price": "abc"},
            {"price": "99999999"},
            {"price_date": (today + timedelta(days=1)).isoformat()},
            {"price_date": (today - timedelta(days=61)).isoformat()},
            {"currency": "EUR"},
            {"item": "9999"},
        ]
        for extra in bad_values:
            response = self.client.post("/submit/", self.form_data(**extra))
            self.assertEqual(response.status_code, 200, extra)
        self.assertEqual(PriceSubmission.objects.count(), 0)

    def test_inactive_item_and_unapproved_place_are_refused(self):
        self.client.force_login(self.user)
        self.item.is_active = False
        self.item.save()
        self.assertEqual(self.client.post("/submit/", self.form_data()).status_code, 200)
        self.item.is_active = True
        self.item.save()
        self.location.is_approved = False
        self.location.save()
        self.assertEqual(self.client.post("/submit/", self.form_data()).status_code, 200)
        self.assertEqual(PriceSubmission.objects.count(), 0)

    def test_non_image_upload_is_refused(self):
        self.client.force_login(self.user)
        fake = SimpleUploadedFile("note.txt", b"hello", content_type="text/plain")
        response = self.client.post("/submit/", self.form_data(photo=fake))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(PriceSubmission.objects.count(), 0)

    @override_settings(MEDIA_ROOT=tempfile.mkdtemp())
    def test_photo_is_saved_with_the_submission(self):
        self.client.force_login(self.user)
        self.client.post("/submit/", self.form_data(photo=image_file()))
        self.assertEqual(SubmissionPhoto.objects.count(), 1)

    def test_item_can_be_preselected_from_the_item_page(self):
        self.client.force_login(self.user)
        response = self.client.get(f"/submit/?item={self.item.id}")
        self.assertContains(response, f'value="{self.item.id}" selected')

    def test_hourly_limit(self):
        self.client.force_login(self.user)
        for _ in range(HOURLY_SUBMISSION_LIMIT):
            self.make_submission()
        response = self.client.post("/submit/", self.form_data())
        self.assertContains(response, "a lot of prices")
        self.assertEqual(PriceSubmission.objects.count(), HOURLY_SUBMISSION_LIMIT)


class MySubmissionsTests(SiteTestCase):
    def test_login_is_required(self):
        response = self.client.get("/my-prices/")
        self.assertRedirects(response, "/login/?next=/my-prices/", fetch_redirect_response=False)

    def test_shows_only_my_prices_with_status_and_rejection_reason(self):
        boss = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        other = User.objects.create_user("dara", "dara@example.com", PASSWORD)
        rejected = self.make_submission(price=6000, status="rejected")
        ModerationReview.objects.create(
            submission=rejected, reviewer=boss, decision="rejected", reason="Price looks too high"
        )
        self.make_submission(user=other, price=7777)
        self.client.force_login(self.user)
        response = self.client.get("/my-prices/")
        self.assertContains(response, "6,000")
        self.assertContains(response, "Rejected")
        self.assertContains(response, "Price looks too high")
        self.assertNotContains(response, "7,777")

    def test_status_filter(self):
        self.make_submission(price=6000, status="approved")
        self.make_submission(price=5000, status="pending")
        self.client.force_login(self.user)
        response = self.client.get("/my-prices/?status=pending")
        self.assertContains(response, "5,000")
        self.assertNotContains(response, "6,000")
        self.assertEqual(self.client.get("/my-prices/?status=nonsense").status_code, 200)

    def test_empty_state(self):
        self.client.force_login(self.user)
        self.assertContains(self.client.get("/my-prices/"), "haven't sent any prices yet")
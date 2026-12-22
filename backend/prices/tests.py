import io
import tempfile
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit

from .models import PriceSubmission
from .services import clean_place, clean_target, create_submission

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

    def test_queue_orders_pending_oldest_first_and_reviewed_latest_first(self):
        self.client.force_authenticate(self.admin)
        item = self.submission.item
        location = self.submission.location
        today = timezone.localdate()

        sub2 = PriceSubmission.objects.create(
            item=item, location=location, user=self.contributor, price_riel=6500, price_date=today
        )
        sub3 = PriceSubmission.objects.create(
            item=item, location=location, user=self.contributor, price_riel=7000, price_date=today
        )
        sub4 = PriceSubmission.objects.create(
            item=item, location=location, user=self.contributor, price_riel=7500, price_date=today
        )

        # Pending tab remains FIFO (oldest first).
        pending_ids = [r["id"] for r in self.client.get("/api/prices/queue/?status=pending").data["results"]]
        self.assertEqual(pending_ids, [self.pk, sub2.pk, sub3.pk, sub4.pk])

        # Approve sub2 first, then self.pk later -> approved tab shows latest reviewed first.
        self.assertEqual(self.client.post(f"/api/prices/{sub2.pk}/approve/").status_code, 200)
        self.assertEqual(self.client.post(f"/api/prices/{self.pk}/approve/").status_code, 200)
        approved_ids = [r["id"] for r in self.client.get("/api/prices/queue/?status=approved").data["results"]]
        self.assertEqual(approved_ids, [self.pk, sub2.pk])

        # Reject sub3 first, then sub4 later -> rejected tab shows latest reviewed first.
        self.assertEqual(
            self.client.post(f"/api/prices/{sub3.pk}/reject/", {"reason": "Old"}, format="json").status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/api/prices/{sub4.pk}/reject/", {"reason": "Latest"}, format="json").status_code,
            200,
        )
        rejected_ids = [r["id"] for r in self.client.get("/api/prices/queue/?status=rejected").data["results"]]
        self.assertEqual(rejected_ids, [sub4.pk, sub3.pk])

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


class SubmissionHelpersAndSuggestionsTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.food = Category.objects.create(name_en="Food")
        self.transport = Category.objects.create(name_en="Transport")
        self.plate = Unit.objects.create(name_en="plate")
        self.rice = Item.objects.create(category=self.food, unit=self.plate, name_en="Fried rice")
        self.area = Area.objects.create(name="Battambang City")
        self.market = Location.objects.create(area=self.area, name="Old Market")
        self.boss = User.objects.create_superuser("boss", "boss@example.com", "Str0ng-pass-123")
        self.user = User.objects.create_user("sokha", password="Str0ng-pass-123", phone_verified=True)
        self.client.force_authenticate(self.user)
        self.today = timezone.localdate().isoformat()

    def submit(self, **extra):
        data = {"price": "5000", "price_date": self.today}
        data.update(extra)
        return self.client.post("/api/prices/submit/", data, format="json")

    def test_clean_target_and_clean_place_helpers(self):
        self.assertEqual(clean_target(None, self.rice, "ignored"), (self.food, self.rice, "", {}))
        self.assertIn("item", clean_target(self.transport, self.rice, "")[3])
        self.assertEqual(set(clean_target(None, None, "x")[3]), {"category", "suggested_name"})
        self.assertEqual(
            clean_target(self.food, None, "  Fried   noodles ")[2:],
            ("Fried noodles", {}),
        )
        self.assertEqual(set(clean_place(None, None, "")[3]), {"new_place_name", "new_place_area"})
        self.assertEqual(
            clean_place(None, self.area, " New  Stall "),
            (None, self.area, "New Stall", {}),
        )

    def test_new_place_pin_is_saved_and_backfilled_on_existing_place(self):
        place = Location.objects.create(area=self.area, name="Pin Cafe", is_approved=False)
        create_submission(
            user=self.user,
            price_riel=6000,
            price_date=timezone.localdate(),
            category=self.food,
            item=self.rice,
            new_place_area=self.area,
            new_place_name="Pin Cafe",
            new_place_latitude=Decimal("13.095500"),
            new_place_longitude=Decimal("103.202200"),
            new_place_address="Riverside, Battambang",
        )
        place.refresh_from_db()
        self.assertEqual(place.latitude, Decimal("13.095500"))
        self.assertEqual(place.longitude, Decimal("103.202200"))
        self.assertEqual(place.address, "Riverside, Battambang")
        self.assertIn("destination=13.0955", place.directions_url)

    def test_item_and_place_suggestions_workflow(self):
        # Case-insensitive reuse of suggested new places (with required map coordinates)
        for name in ("Mom's Stall", "  mom's   stall "):
            res = self.submit(
                item=self.rice.id,
                new_place_area=self.area.id,
                new_place_name=name,
                new_place_latitude="11.556400",
                new_place_longitude="104.928200",
            )
            self.assertEqual(res.status_code, 201)
        places = Location.objects.filter(name__iexact="Mom's Stall")
        self.assertEqual(places.count(), 1)
        self.assertFalse(places.get().is_approved)

        # Unapproved places are hidden from public catalog
        names = [row["name"] for row in self.client.get("/api/catalog/locations/").data]
        self.assertIn("Old Market", names)
        self.assertNotIn("Mom's Stall", names)

        # Invalid combinations rejected
        self.assertEqual(
            self.submit(category=self.transport.id, item=self.rice.id, location=self.market.id).status_code,
            400,
        )
        self.assertEqual(self.submit(location=self.market.id).status_code, 400)
        self.assertEqual(self.submit(item=self.rice.id).status_code, 400)

        # Suggested item + new place cannot be approved until linked, then both approve cleanly
        suggested = self.submit(
            category=self.food.id,
            suggested_name="  Fried   noodles ",
            new_place_area=self.area.id,
            new_place_name="Corner Stall",
            new_place_latitude="11.556400",
            new_place_longitude="104.928200",
        )
        self.assertEqual(suggested.status_code, 201)
        sub_id = suggested.data["id"]
        self.assertEqual(suggested.data["item_name"], "Fried noodles")

        self.client.force_authenticate(self.boss)
        self.assertEqual(self.client.post(f"/api/prices/{sub_id}/approve/").status_code, 409)
        self.assertEqual(
            self.client.patch(f"/api/prices/{sub_id}/edit/", {"item": self.rice.id}, format="json").status_code,
            200,
        )
        self.assertEqual(self.client.post(f"/api/prices/{sub_id}/approve/").status_code, 200)
        sub = PriceSubmission.objects.get(pk=sub_id)
        self.assertEqual(sub.status, "approved")
        self.assertTrue(sub.location.is_approved)
        self.assertEqual(self.client.get(f"/api/prices/summary/?item={self.rice.id}").data["count"], 1)

        # A suggestion can be rejected without linking an item first
        self.client.force_authenticate(self.user)
        unlinked = self.submit(
            category=self.food.id, suggested_name="Mystery Dish", location=self.market.id
        )
        self.client.force_authenticate(self.boss)
        self.assertEqual(
            self.client.post(
                f"/api/prices/{unlinked.data['id']}/reject/",
                {"reason": "Not clear what this is"},
                format="json",
            ).status_code,
            200,
        )
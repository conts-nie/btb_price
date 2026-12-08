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

from accounts.models import PhoneVerification
from accounts.verification import issue_code
from catalog.models import Area, Category, Item, Location, Unit
from prices.models import PriceComment, PriceSubmission
from web.models import Banner

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


def make_test_image(name="banner.png"):
    buf = io.BytesIO()
    Image.new("RGB", (20, 20), "orange").save(buf, "PNG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")


class Phase3ApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            "sokha", "sokha@example.com", PASSWORD, phone="+85512345678", phone_verified=True
        )
        self.unverified = User.objects.create_user(
            "dara", "dara@example.com", PASSWORD, phone="+85598765432", phone_verified=False
        )
        self.moderator = User.objects.create_user(
            "mod1", "mod@example.com", PASSWORD, role=User.Role.ADMIN
        )
        self.superuser = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)

        self.food = Category.objects.create(name_en="Food", name_km="ម្ហូប")
        self.transport = Category.objects.create(name_en="Transport", name_km="ដឹកជញ្ជូន")
        self.plate = Unit.objects.create(name_en="plate", name_km="ចាន")
        self.ride = Unit.objects.create(name_en="ride", name_km="ជើង")
        self.rice = Item.objects.create(
            category=self.food, unit=self.plate, name_en="Fried rice", name_km="បាយឆា"
        )
        self.tuk = Item.objects.create(
            category=self.transport, unit=self.ride, name_en="Tuk-tuk", name_km="តុកតុក"
        )
        self.area = Area.objects.create(name="Psar Nath area")
        self.location = Location.objects.create(area=self.area, name="Psar Nath")

        today = timezone.localdate()
        self.sub1 = PriceSubmission.objects.create(
            item=self.rice, location=self.location, user=self.user,
            price_riel=5000, price_date=today - timedelta(days=2), status="approved",
        )
        self.sub2 = PriceSubmission.objects.create(
            item=self.rice, location=self.location, user=self.user,
            price_riel=6000, price_date=today - timedelta(days=1), status="approved",
        )
        self.sub3 = PriceSubmission.objects.create(
            item=self.rice, location=self.location, user=self.user,
            price_riel=7000, price_date=today, status="approved",
        )

    def test_cors_headers_allow_vite_origin(self):
        response = self.client.get(
            "/api/catalog/categories/", HTTP_ORIGIN="http://localhost:5173"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Access-Control-Allow-Origin"], "http://localhost:5173")

        blocked = self.client.get(
            "/api/catalog/categories/", HTTP_ORIGIN="https://evil.example.com"
        )
        self.assertNotIn("Access-Control-Allow-Origin", blocked)

    def test_me_exposes_roles_and_validates_language(self):
        self.client.force_authenticate(self.moderator)
        res = self.client.get("/api/auth/me/")
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["is_moderator"])
        self.assertTrue(res.data["can_submit_prices"])

        ok = self.client.patch("/api/auth/me/", {"language": "km"}, format="json")
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.data["language"], "km")

        bad = self.client.patch("/api/auth/me/", {"language": "fr"}, format="json")
        self.assertEqual(bad.status_code, 400)

    @override_settings(
        TELEGRAM_BOT_TOKEN="123:test", TELEGRAM_BOT_USERNAME="test_bot",
        DEBUG=True, TELEGRAM_DEV_MODE=True,
    )
    def test_phone_verification_api_flow(self):
        self.client.force_authenticate(self.unverified)
        status_res = self.client.get("/api/auth/verify-phone/")
        self.assertEqual(status_res.status_code, 200)
        self.assertFalse(status_res.data["phone_verified"])
        self.assertTrue(status_res.data["bot_ready"])

        start_res = self.client.post(
            "/api/auth/verify-phone/start/", {"phone": "098 765 432"}, format="json"
        )
        self.assertEqual(start_res.status_code, 201)
        self.assertIn("https://t.me/test_bot?start=", start_res.data["bot_link"])

        verification = PhoneVerification.objects.get(user=self.unverified)
        code = issue_code(verification)

        wrong = self.client.post(
            "/api/auth/verify-phone/confirm/", {"code": "000000"}, format="json"
        )
        self.assertEqual(wrong.status_code, 400)

        confirm = self.client.post(
            "/api/auth/verify-phone/confirm/", {"code": code}, format="json"
        )
        self.assertEqual(confirm.status_code, 200)
        self.assertTrue(confirm.data["user"]["phone_verified"])

    def test_catalog_units_khmer_fields_sorts_and_price_history(self):
        units = self.client.get("/api/catalog/units/")
        self.assertEqual(units.status_code, 200)
        self.assertEqual(len(units.data), 2)

        cats = self.client.get("/api/catalog/categories/").data
        food_cat = next(c for c in cats if c["name_en"] == "Food")
        self.assertEqual(food_cat["item_count"], 1)

        popular = self.client.get("/api/catalog/items/?sort=popular").data["results"]
        self.assertEqual(popular[0]["name_en"], "Fried rice")
        self.assertEqual(popular[0]["category_name_km"], "ម្ហូប")
        self.assertEqual(popular[0]["unit_name_km"], "ចាន")

        detail = self.client.get(f"/api/catalog/items/{self.rice.id}/").data
        self.assertEqual(detail["unit_name_km"], "ចាន")
        self.assertEqual(len(detail["price_history"]), 3)
        self.assertEqual(detail["price_history"][0]["average_price"], 5000)
        self.assertEqual(detail["price_history"][-1]["average_price"], 7000)
        self.assertNotIn("user", detail["recent_prices"][0])
        self.assertNotIn("username", detail["recent_prices"][0])

    def test_latest_prices_likes_comments_and_delete_permissions(self):
        latest = self.client.get("/api/prices/latest/?limit=5")
        self.assertEqual(latest.status_code, 200)
        self.assertEqual(len(latest.data), 3)
        self.assertEqual(latest.data[0]["item_name"], "Fried rice")

        detail = self.client.get(f"/api/prices/{self.sub1.pk}/")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["price_riel"], 5000)

        # Like requires auth
        self.assertEqual(self.client.post(f"/api/prices/{self.sub1.pk}/like/").status_code, 401)
        self.client.force_authenticate(self.user)
        like_on = self.client.post(f"/api/prices/{self.sub1.pk}/like/")
        self.assertEqual(like_on.status_code, 200)
        self.assertEqual(like_on.data, {"liked": True, "like_count": 1})
        like_off = self.client.post(f"/api/prices/{self.sub1.pk}/like/")
        self.assertEqual(like_off.data, {"liked": False, "like_count": 0})

        # Comments
        created = self.client.post(
            f"/api/prices/{self.sub1.pk}/comments/", {"text": "Fair price!"}, format="json"
        )
        self.assertEqual(created.status_code, 201)
        comment_id = created.data["id"]

        listed = self.client.get(f"/api/prices/{self.sub1.pk}/comments/")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(len(listed.data), 1)
        self.assertEqual(listed.data[0]["author_name"], "sokha")

        # Another contributor cannot delete sokha's comment
        self.client.force_authenticate(self.unverified)
        self.assertEqual(
            self.client.delete(f"/api/prices/{self.sub1.pk}/comments/{comment_id}/").status_code,
            403,
        )

        # Moderator can delete it
        self.client.force_authenticate(self.moderator)
        self.assertEqual(
            self.client.delete(f"/api/prices/{self.sub1.pk}/comments/{comment_id}/").status_code,
            204,
        )
        self.assertEqual(PriceComment.objects.count(), 0)

    @override_settings(MEDIA_ROOT=tempfile.mkdtemp())
    def test_submit_with_map_pin_and_moderator_inline_item_creation(self):
        self.client.force_authenticate(self.user)

        # Adding a new place without selecting a map location is rejected
        missing_pin = self.client.post(
            "/api/prices/submit/",
            {
                "category": self.food.id,
                "suggested_name": "Kuy teav",
                "new_place_area": self.area.id,
                "new_place_name": "No Pin Shop",
                "price": "8000",
                "currency": "KHR",
                "price_date": timezone.localdate().isoformat(),
            },
            format="json",
        )
        self.assertEqual(missing_pin.status_code, 400)
        self.assertIn("new_place_latitude", missing_pin.data)

        # Submitting with map pin, address, and photo (without photo_type) succeeds
        res = self.client.post(
            "/api/prices/submit/",
            {
                "category": self.food.id,
                "suggested_name": "Kuy teav",
                "new_place_area": self.area.id,
                "new_place_name": "Corner Noodle Shop",
                "new_place_address": "Street 1, Phnom Penh, Cambodia",
                "new_place_latitude": "11.556400",
                "new_place_longitude": "104.928200",
                "price": "8000",
                "currency": "KHR",
                "price_date": timezone.localdate().isoformat(),
                "photo": make_test_image("proof.png"),
            },
            format="multipart",
        )
        self.assertEqual(res.status_code, 201)
        sub_id = res.data["id"]
        sub = PriceSubmission.objects.get(pk=sub_id)
        self.assertEqual(sub.photos.count(), 1)
        self.assertEqual(sub.photos.first().photo_type, "receipt")

        loc = Location.objects.get(name="Corner Noodle Shop")
        self.assertEqual(loc.latitude, Decimal("11.556400"))
        self.assertEqual(loc.longitude, Decimal("104.928200"))
        self.assertEqual(loc.address, "Street 1, Phnom Penh, Cambodia")
        self.assertFalse(loc.is_approved)

        # Moderator sees it in item and place queue filters with coordinates, creates item inline, approves
        self.client.force_authenticate(self.moderator)
        self.assertEqual(self.client.get("/api/prices/queue/?filter=item").data["count"], 1)
        place_queue = self.client.get("/api/prices/queue/?filter=place").data
        self.assertEqual(place_queue["count"], 1)
        self.assertEqual(place_queue["results"][0]["location_latitude"], "11.556400")
        self.assertEqual(place_queue["results"][0]["location_longitude"], "104.928200")
        self.assertEqual(place_queue["results"][0]["location_address"], "Street 1, Phnom Penh, Cambodia")
        self.assertEqual(place_queue["results"][0]["location_area_name"], self.area.name)
        self.assertIn("11.556400,104.928200", place_queue["results"][0]["directions_url"])

        patched = self.client.patch(
            f"/api/prices/{sub_id}/edit/",
            {
                "new_item_name_en": "Kuy teav",
                "new_item_name_km": "គុយទាវ",
                "new_item_unit": self.plate.id,
            },
            format="json",
        )
        self.assertEqual(patched.status_code, 200)
        self.assertIsNotNone(patched.data["item"])
        self.assertTrue(Item.objects.filter(name_en="Kuy teav").exists())

        approved = self.client.post(f"/api/prices/{sub_id}/approve/")
        self.assertEqual(approved.status_code, 200)
        loc.refresh_from_db()
        self.assertTrue(loc.is_approved)
        self.assertEqual(loc.latitude, Decimal("11.556400"))
        self.assertEqual(loc.longitude, Decimal("104.928200"))
        self.assertEqual(loc.address, "Street 1, Phnom Penh, Cambodia")

        # Coordinates remain available in public locations endpoint after approval
        self.client.force_authenticate(None)
        locs = self.client.get("/api/catalog/locations/").data
        approved_loc = next(l for l in locs if l["name"] == "Corner Noodle Shop")
        self.assertEqual(approved_loc["latitude"], "11.556400")
        self.assertEqual(approved_loc["longitude"], "104.928200")
        self.assertEqual(approved_loc["address"], "Street 1, Phnom Penh, Cambodia")

    @override_settings(MEDIA_ROOT=tempfile.mkdtemp())
    def test_home_banners_and_moderator_endpoints(self):
        Banner.objects.create(title="Welcome", image=make_test_image(), is_active=True)
        home = self.client.get("/api/home/")
        self.assertEqual(home.status_code, 200)
        self.assertEqual(home.data["stats"]["prices"], 3)
        self.assertEqual(len(home.data["banners"]), 1)
        self.assertEqual(len(home.data["latest_prices"]), 3)
        self.assertEqual(len(home.data["popular_items"]), 2)

        # Contributor blocked from /api/manage/*
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.get("/api/manage/dashboard/").status_code, 403)
        self.assertEqual(self.client.get("/api/manage/categories/").status_code, 403)

        # Moderator accesses dashboard & catalog CRUD
        self.client.force_authenticate(self.moderator)
        dash = self.client.get("/api/manage/dashboard/")
        self.assertEqual(dash.status_code, 200)
        self.assertEqual(dash.data["approved_total"], 3)
        self.assertEqual(len(dash.data["chart"]), 14)

        # Protected delete returns 409 instead of 500
        del_protected = self.client.delete(f"/api/manage/categories/{self.food.id}/")
        self.assertEqual(del_protected.status_code, 409)

        # Create & delete unused category works
        created_cat = self.client.post(
            "/api/manage/categories/", {"name_en": "Drinks", "name_km": "ភេសជ្ជៈ"}, format="json"
        )
        self.assertEqual(created_cat.status_code, 201)
        self.assertEqual(
            self.client.delete(f"/api/manage/categories/{created_cat.data['id']}/").status_code,
            204,
        )

        # User toggle active protections
        self.assertEqual(
            self.client.post(f"/api/manage/users/{self.moderator.id}/toggle-active/").status_code,
            400,
        )
        self.assertEqual(
            self.client.post(f"/api/manage/users/{self.superuser.id}/toggle-active/").status_code,
            403,
        )
        toggled = self.client.post(f"/api/manage/users/{self.unverified.id}/toggle-active/")
        self.assertEqual(toggled.status_code, 200)
        self.assertFalse(toggled.data["is_active"])

    def test_submission_lists_avoid_n_plus_one_queries(self):
        # /api/prices/my/ with 3 submissions should execute only 4 queries:
        # count, submissions+joins, photos prefetch, reviews prefetch.
        self.client.force_authenticate(self.user)
        with self.assertNumQueries(4):
            my_res = self.client.get("/api/prices/my/")
        self.assertEqual(my_res.status_code, 200)
        self.assertEqual(my_res.data["count"], 3)

        # /api/prices/queue/?status=approved with 3 submissions should also execute 4 queries.
        self.client.force_authenticate(self.moderator)
        with self.assertNumQueries(4):
            q_res = self.client.get("/api/prices/queue/?status=approved")
        self.assertEqual(q_res.status_code, 200)
        self.assertEqual(q_res.data["count"], 3)


import io
import os
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import time, timedelta
from threading import Barrier

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.db import connections
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient, APITestCase

from accounts.models import Notification, PhoneVerification
from accounts.testing import simulate_telegram_verification
from catalog.models import Area

from .models import Booking, Destination, DriverBlockedSlot, DriverDestination, DriverProfile
from .services import SlotUnavailable, create_booking

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


def make_image(name="doc.png"):
    buf = io.BytesIO()
    Image.new("RGB", (20, 20), "blue").save(buf, "PNG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")


class MobileAuthTests(APITestCase):
    def setUp(self):
        cache.clear()

    @override_settings(
        TELEGRAM_BOT_TOKEN="123:test",
        TELEGRAM_BOT_USERNAME="btb_test_bot",
        DEBUG=False,
        TELEGRAM_DEV_MODE=False,
    )
    def test_mobile_register_login_token_auth_without_csrf_and_logout(self):
        csrf_client = APIClient(enforce_csrf_checks=True)

        # Step 1: start registration without cookies or CSRF header
        start = csrf_client.post(
            "/api/auth/mobile/register/start/",
            {
                "username": "driver_sok",
                "phone": "012445566",
                "password": PASSWORD,
                "language": "km",
            },
            format="json",
        )
        self.assertEqual(start.status_code, 201)
        reg_key = start.data["registration_key"]
        self.assertTrue(reg_key)
        self.assertEqual(User.objects.count(), 0)
        self.assertFalse(start.data["code_sent"])

        # Status before bot does not expose sensitive data
        st1 = csrf_client.get(f"/api/auth/mobile/register/status/?key={reg_key}")
        self.assertEqual(st1.status_code, 200)
        self.assertEqual(st1.data["step"], "verify")
        self.assertFalse(st1.data["code_sent"])
        for forbidden in ("password", "password_hash", "username", "email"):
            self.assertNotIn(forbidden, st1.data)

        # Simulate Telegram bot sending 6-digit code
        v = PhoneVerification.objects.get()
        code, _ = simulate_telegram_verification(v, telegram_user_id=919191, dev=False)
        st2 = csrf_client.get(f"/api/auth/mobile/register/status/?key={reg_key}")
        self.assertTrue(st2.data["code_sent"])

        # Step 2: confirm -> creates verified DRIVER and returns token
        confirm = csrf_client.post(
            "/api/auth/mobile/register/confirm/",
            {"registration_key": reg_key, "code": code},
            format="json",
        )
        self.assertEqual(confirm.status_code, 201)
        token = confirm.data["token"]
        self.assertTrue(token)
        self.assertEqual(confirm.data["user"]["role"], User.Role.DRIVER)
        self.assertTrue(confirm.data["user"]["phone_verified"])
        self.assertTrue(confirm.data["user"]["is_driver"])
        self.assertFalse(confirm.data["user"]["is_approved_driver"])

        # Token header authenticates unsafe PATCH without CSRF header
        patch_res = csrf_client.patch(
            "/api/auth/me/",
            {"language": "en"},
            format="json",
            HTTP_AUTHORIZATION=f"Token {token}",
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.data["language"], "en")

        # Logout revokes token
        logout_res = csrf_client.post(
            "/api/auth/mobile/logout/", HTTP_AUTHORIZATION=f"Token {token}"
        )
        self.assertEqual(logout_res.status_code, 204)
        self.assertFalse(Token.objects.filter(key=token).exists())
        self.assertEqual(
            csrf_client.get("/api/auth/me/", HTTP_AUTHORIZATION=f"Token {token}").status_code,
            401,
        )

        # Re-login issues a fresh token
        cache.clear()
        login_res = csrf_client.post(
            "/api/auth/mobile/login/",
            {"username": "012445566", "password": PASSWORD},
            format="json",
        )
        self.assertEqual(login_res.status_code, 200)
        self.assertTrue(login_res.data["token"])
        self.assertNotEqual(login_res.data["token"], token)


class DriverOnboardingAndBookingTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        self.visitor = User.objects.create_user(
            "visitor1", "v1@example.com", PASSWORD, phone="+85512111000", phone_verified=True
        )
        self.visitor2 = User.objects.create_user(
            "visitor2", "v2@example.com", PASSWORD, phone="+85512222000", phone_verified=True
        )
        self.unverified = User.objects.create_user(
            "unverified_u", "u@example.com", PASSWORD, phone="+85512333000", phone_verified=False
        )
        self.driver_user = User.objects.create_user(
            "dara_tuktuk", "d@example.com", PASSWORD, phone="+85512999000", phone_verified=True
        )
        self.area = Area.objects.create(name="Battambang City")
        self.dest = Destination.objects.create(
            name_en="Bamboo Train",
            name_km="ឡូរីឬស្សី",
            area=self.area,
            estimated_duration_minutes=120,
            suggested_fare_riel=40000,
        )
        self.other_dest = Destination.objects.create(
            name_en="Wat Banan",
            name_km="វត្តបាណន់",
            area=self.area,
            estimated_duration_minutes=180,
            suggested_fare_riel=70000,
        )
        self.tomorrow = timezone.localdate() + timedelta(days=1)

    def _create_approved_driver(self):
        profile = DriverProfile.objects.create(
            user=self.driver_user,
            display_name="Dara",
            vehicle_type=DriverProfile.VehicleType.TUK_TUK,
            vehicle_plate="BTB 1A-1234",
            max_passengers=4,
            national_id_number="090123456",
            license_number="DL-7788",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
            reviewed_by=self.admin,
            reviewed_at=timezone.now(),
        )
        DriverDestination.objects.create(
            driver=profile, destination=self.dest, default_fare_riel=45000
        )
        return profile

    def test_driver_application_approval_resubmission_and_document_privacy(self):
        tmp_media = tempfile.mkdtemp()
        tmp_private = tempfile.mkdtemp()
        with override_settings(MEDIA_ROOT=tmp_media, PRIVATE_MEDIA_ROOT=tmp_private):
            # Unverified user cannot apply
            self.client.force_authenticate(self.unverified)
            self.assertEqual(
                self.client.post(
                    "/api/bookings/driver/apply/",
                    {
                        "display_name": "Nope",
                        "vehicle_plate": "1A-0001",
                        "national_id_number": "111",
                    },
                ).status_code,
                403,
            )

            # Verified user applies with private ID doc
            self.client.force_authenticate(self.driver_user)
            apply_res = self.client.post(
                "/api/bookings/driver/apply/",
                {
                    "display_name": "Dara Tuk-Tuk",
                    "vehicle_plate": "BTB 1A-1234",
                    "max_passengers": 4,
                    "national_id_number": "090123456",
                    "license_number": "DL-7788",
                    "id_document_photo": make_image("id.png"),
                },
                format="multipart",
            )
            self.assertEqual(apply_res.status_code, 201)
            driver_id = apply_res.data["id"]
            self.assertEqual(apply_res.data["approval_status"], "pending")
            self.assertTrue(apply_res.data["has_id_document"])
            profile = DriverProfile.objects.get(pk=driver_id)
            self.assertTrue(profile.id_document_photo.path.startswith(os.path.abspath(tmp_private)))
            self.assertFalse(profile.id_document_photo.path.startswith(os.path.abspath(tmp_media)))

            # Duplicate apply while pending -> 409
            dup = self.client.post(
                "/api/bookings/driver/apply/",
                {"display_name": "Dara", "vehicle_plate": "X", "national_id_number": "1"},
            )
            self.assertEqual(dup.status_code, 409)

            # Moderator received notification
            self.assertTrue(
                Notification.objects.filter(
                    recipient=self.admin, kind=Notification.Kind.DRIVER_APPLICATION
                ).exists()
            )

            # Pending driver is hidden from public listing
            self.client.post("/api/auth/logout/")
            self.client.force_authenticate(None)
            self.assertEqual(
                self.client.get(f"/api/bookings/destinations/{self.dest.pk}/drivers/").data, []
            )
            self.assertEqual(
                self.client.get(f"/api/bookings/drivers/{driver_id}/document/").status_code, 401
            )

            # Another visitor cannot view driver's ID document or approve driver
            self.client.force_authenticate(self.visitor)
            self.assertEqual(
                self.client.get(f"/api/bookings/drivers/{driver_id}/document/").status_code, 403
            )
            self.assertEqual(
                self.client.post(f"/api/manage/drivers/{driver_id}/approve/").status_code, 403
            )

            # Owner and admin can stream the ID document
            for actor in (self.driver_user, self.admin):
                self.client.force_authenticate(actor)
                doc_res = self.client.get(f"/api/bookings/drivers/{driver_id}/document/")
                self.assertEqual(doc_res.status_code, 200)
                self.assertIn("no-store", doc_res["Cache-Control"])

            # Driver cannot self-approve via PATCH profile
            self.client.force_authenticate(self.driver_user)
            self.client.patch(
                "/api/bookings/driver/profile/", {"approval_status": "approved"}, format="json"
            )
            profile.refresh_from_db()
            self.assertEqual(profile.approval_status, "pending")

            # Admin rejects with reason -> driver notified and can resubmit
            self.client.force_authenticate(self.admin)
            self.assertEqual(
                self.client.post(f"/api/manage/drivers/{driver_id}/reject/", {}).status_code, 400
            )
            rej = self.client.post(
                f"/api/manage/drivers/{driver_id}/reject/",
                {"reason": "Blurry ID photo"},
                format="json",
            )
            self.assertEqual(rej.status_code, 200)
            self.assertEqual(rej.data["approval_status"], "rejected")

            self.client.force_authenticate(self.driver_user)
            resub = self.client.post(
                "/api/bookings/driver/apply/",
                {
                    "display_name": "Dara Tuk-Tuk",
                    "vehicle_plate": "BTB 1A-1234",
                    "max_passengers": 4,
                    "national_id_number": "090123456",
                    "id_document_photo": make_image("id2.png"),
                },
                format="multipart",
            )
            self.assertEqual(resub.status_code, 200)
            self.assertEqual(resub.data["approval_status"], "pending")

            # Driver sets destination & admin approves
            self.client.put(
                "/api/bookings/driver/destinations/",
                {"destinations": [{"destination": self.dest.pk, "default_fare_riel": 42000}]},
                format="json",
            )
            self.client.force_authenticate(self.admin)
            app = self.client.post(f"/api/manage/drivers/{driver_id}/approve/")
            self.assertEqual(app.status_code, 200)
            self.assertEqual(app.data["approval_status"], "approved")

            # Now visible publicly, with NO private fields exposed
            self.client.force_authenticate(None)
            pub = self.client.get(f"/api/bookings/destinations/{self.dest.pk}/drivers/").data
            self.assertEqual(len(pub), 1)
            self.assertEqual(pub[0]["default_fare_riel"], 42000)
            for forbidden in ("phone", "email", "national_id_number", "license_number", "id_document_url"):
                self.assertNotIn(forbidden, pub[0])

            # Suspend hides driver again
            self.client.force_authenticate(self.admin)
            self.assertEqual(
                self.client.post(
                    f"/api/manage/drivers/{driver_id}/suspend/",
                    {"reason": "Expired plate"},
                    format="json",
                ).status_code,
                200,
            )
            self.client.force_authenticate(None)
            self.assertEqual(
                self.client.get(f"/api/bookings/destinations/{self.dest.pk}/drivers/").data, []
            )

    def test_booking_lifecycle_phone_privacy_and_validation(self):
        driver = self._create_approved_driver()
        base_payload = {
            "driver": driver.pk,
            "destination": self.dest.pk,
            "pickup_location": "Classy Hotel lobby",
            "travel_date": self.tomorrow.isoformat(),
            "pickup_time": "09:00",
            "passenger_count": 2,
            "visitor_message": "Two backpacks",
        }

        # Anonymous & unverified rejected
        self.assertEqual(self.client.post("/api/bookings/", base_payload, format="json").status_code, 401)
        self.client.force_authenticate(self.unverified)
        self.assertEqual(self.client.post("/api/bookings/", base_payload, format="json").status_code, 403)

        # Validation failures
        self.client.force_authenticate(self.visitor)
        self.assertEqual(
            self.client.post(
                "/api/bookings/", {**base_payload, "passenger_count": 6}, format="json"
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                "/api/bookings/", {**base_payload, "destination": self.other_dest.pk}, format="json"
            ).status_code,
            400,
        )
        yesterday = (timezone.localdate() - timedelta(days=1)).isoformat()
        self.assertEqual(
            self.client.post(
                "/api/bookings/", {**base_payload, "travel_date": yesterday}, format="json"
            ).status_code,
            400,
        )

        # Self-booking blocked
        self.client.force_authenticate(self.driver_user)
        self.assertEqual(self.client.post("/api/bookings/", base_payload, format="json").status_code, 400)

        # Valid request -> pending, phones hidden, slot temporarily held (09:00-11:00)
        self.client.force_authenticate(self.visitor)
        res = self.client.post("/api/bookings/", base_payload, format="json")
        self.assertEqual(res.status_code, 201)
        booking_id = res.data["id"]
        self.assertEqual(res.data["status"], "pending")
        self.assertEqual(res.data["driver_phone"], "")
        self.assertEqual(res.data["visitor_phone"], "")
        self.assertIsNotNone(res.data["expires_at"])

        # Driver sees unread notification via /my-unread-count/
        self.client.force_authenticate(self.driver_user)
        unread = self.client.get("/api/notifications/my-unread-count/").data
        self.assertEqual(unread["unread_count"], 1)

        # Availability check at overlapping 10:00 -> busy; at 11:00 -> available
        overlap = self.client.get(
            f"/api/bookings/destinations/{self.dest.pk}/drivers/?date={self.tomorrow.isoformat()}&time=10:00"
        ).data[0]
        self.assertFalse(overlap["is_available"])
        self.assertEqual(overlap["busy_reason"], "booked")

        free = self.client.get(
            f"/api/bookings/destinations/{self.dest.pk}/drivers/?date={self.tomorrow.isoformat()}&time=11:00"
        ).data[0]
        self.assertTrue(free["is_available"])
        self.assertEqual(free["busy_reason"], "")

        # Visitor 2 cannot book overlapping slot -> 409
        self.client.force_authenticate(self.visitor2)
        self.assertEqual(
            self.client.post(
                "/api/bookings/", {**base_payload, "pickup_time": "10:00"}, format="json"
            ).status_code,
            409,
        )
        # Unrelated visitor cannot view booking detail -> 403
        self.assertEqual(self.client.get(f"/api/bookings/{booking_id}/").status_code, 403)

        # Driver accepts with fare -> accepted, phones STILL hidden
        self.client.force_authenticate(self.driver_user)
        acc = self.client.post(
            f"/api/bookings/{booking_id}/accept/",
            {"quoted_fare_riel": 48000, "driver_note": "See you at 9am"},
            format="json",
        )
        self.assertEqual(acc.status_code, 200)
        self.assertEqual(acc.data["status"], "accepted")
        self.assertEqual(acc.data["quoted_fare_riel"], 48000)
        self.assertEqual(acc.data["driver_phone"], "")
        self.assertEqual(acc.data["visitor_phone"], "")

        # Visitor confirms -> confirmed, agreed_fare locked, BOTH phones unlocked!
        self.client.force_authenticate(self.visitor)
        conf = self.client.post(f"/api/bookings/{booking_id}/confirm/")
        self.assertEqual(conf.status_code, 200)
        self.assertEqual(conf.data["status"], "confirmed")
        self.assertEqual(conf.data["agreed_fare_riel"], 48000)
        self.assertIsNone(conf.data["expires_at"])
        self.assertEqual(conf.data["driver_phone"], "+85512999000")
        self.assertEqual(conf.data["visitor_phone"], "+85512111000")

        # Driver marks completed -> completed, phones hidden again
        self.client.force_authenticate(self.driver_user)
        comp = self.client.post(f"/api/bookings/{booking_id}/complete/")
        self.assertEqual(comp.status_code, 200)
        self.assertEqual(comp.data["status"], "completed")
        self.assertEqual(comp.data["driver_phone"], "")
        self.assertEqual(comp.data["visitor_phone"], "")

    def test_blocked_slot_reject_cancel_auto_expiry_and_pending_limit(self):
        driver = self._create_approved_driver()
        tz = timezone.get_current_timezone()
        block_start = timezone.make_aware(
            timezone.datetime.combine(self.tomorrow, time(13, 0)), tz
        )
        block_end = block_start + timedelta(hours=2)

        self.client.force_authenticate(self.driver_user)
        blk = self.client.post(
            "/api/bookings/driver/blocked-slots/",
            {"start_at": block_start.isoformat(), "end_at": block_end.isoformat(), "reason": "Lunch"},
            format="json",
        )
        self.assertEqual(blk.status_code, 201)
        blk_id = blk.data["id"]

        avail = self.client.get(
            f"/api/bookings/destinations/{self.dest.pk}/drivers/?date={self.tomorrow.isoformat()}&time=14:00"
        ).data[0]
        self.assertFalse(avail["is_available"])
        self.assertEqual(avail["busy_reason"], "blocked")

        # Delete block -> free again
        self.assertEqual(
            self.client.delete(f"/api/bookings/driver/blocked-slots/{blk_id}/").status_code, 204
        )
        self.assertFalse(DriverBlockedSlot.objects.filter(pk=blk_id).exists())

        # Pending expiry frees slot automatically
        b = create_booking(
            visitor=self.visitor,
            driver_id=driver.pk,
            destination=self.dest,
            pickup_location="Hotel",
            travel_date=self.tomorrow,
            pickup_time=time(14, 0),
            passenger_count=1,
        )
        Booking.objects.filter(pk=b.pk).update(expires_at=timezone.now() - timedelta(minutes=1))
        avail_after = self.client.get(
            f"/api/bookings/destinations/{self.dest.pk}/drivers/?date={self.tomorrow.isoformat()}&time=14:00"
        ).data[0]
        self.assertTrue(avail_after["is_available"])
        b.refresh_from_db()
        self.assertEqual(b.status, Booking.Status.EXPIRED)

        # Accepted expiry prevents confirm and notifies both sides
        b2 = create_booking(
            visitor=self.visitor,
            driver_id=driver.pk,
            destination=self.dest,
            pickup_location="Hotel",
            travel_date=self.tomorrow,
            pickup_time=time(16, 0),
            passenger_count=1,
        )
        self.client.force_authenticate(self.driver_user)
        self.client.post(f"/api/bookings/{b2.pk}/accept/", {"quoted_fare_riel": 40000}, format="json")
        Booking.objects.filter(pk=b2.pk).update(expires_at=timezone.now() - timedelta(seconds=5))
        self.client.force_authenticate(self.visitor)
        self.assertEqual(self.client.post(f"/api/bookings/{b2.pk}/confirm/").status_code, 409)
        b2.refresh_from_db()
        self.assertEqual(b2.status, Booking.Status.EXPIRED)

        # Reject and cancel release slots
        b3 = create_booking(
            visitor=self.visitor,
            driver_id=driver.pk,
            destination=self.dest,
            pickup_location="Hotel",
            travel_date=self.tomorrow,
            pickup_time=time(8, 0),
            passenger_count=1,
        )
        self.client.force_authenticate(self.driver_user)
        self.assertEqual(
            self.client.post(f"/api/bookings/{b3.pk}/reject/", {"reason": "Busy"}, format="json").status_code,
            200,
        )
        b3.refresh_from_db()
        self.assertEqual(b3.status, Booking.Status.REJECTED)

        # Visitor max 3 simultaneous pending requests
        for hr in (8, 11, 14):
            create_booking(
                visitor=self.visitor,
                driver_id=driver.pk,
                destination=self.dest,
                pickup_location="Hotel",
                travel_date=self.tomorrow,
                pickup_time=time(hr, 0),
                passenger_count=1,
            )
        self.client.force_authenticate(self.visitor)
        fourth = self.client.post(
            "/api/bookings/",
            {
                "driver": driver.pk,
                "destination": self.dest.pk,
                "pickup_location": "Hotel",
                "travel_date": self.tomorrow.isoformat(),
                "pickup_time": "17:00",
                "passenger_count": 1,
            },
            format="json",
        )
        self.assertEqual(fourth.status_code, 400)

    def test_management_commands_seed_destinations_and_expire_bookings(self):
        out = io.StringIO()
        call_command("seed_destinations", stdout=out)
        first_total = Destination.objects.count()
        self.assertGreaterEqual(first_total, 6)
        call_command("seed_destinations", stdout=out)
        self.assertEqual(Destination.objects.count(), first_total)

        out2 = io.StringIO()
        call_command("expire_bookings", stdout=out2)
        self.assertIn("Expired 0 stale booking(s).", out2.getvalue())


class ConcurrentBookingTests(TransactionTestCase):
    def test_concurrent_booking_requests_allow_only_one_winner(self):
        area = Area.objects.create(name="City")
        dest = Destination.objects.create(
            name_en="Bamboo Train", area=area, estimated_duration_minutes=120
        )
        driver_user = User.objects.create_user(
            "drv", password=PASSWORD, phone="+85512000999", phone_verified=True
        )
        driver = DriverProfile.objects.create(
            user=driver_user,
            display_name="Dara",
            vehicle_plate="1A-9999",
            national_id_number="999",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
        )
        DriverDestination.objects.create(driver=driver, destination=dest)

        visitors = [
            User.objects.create_user(
                f"vis{i}", password=PASSWORD, phone=f"+8551200010{i}", phone_verified=True
            )
            for i in range(4)
        ]
        tomorrow = timezone.localdate() + timedelta(days=1)
        barrier = Barrier(len(visitors))

        def worker(visitor):
            try:
                barrier.wait(timeout=5)
                create_booking(
                    visitor=visitor,
                    driver_id=driver.pk,
                    destination=dest,
                    pickup_location="Hotel",
                    travel_date=tomorrow,
                    pickup_time=time(9, 0),
                    passenger_count=2,
                )
                return "ok"
            except SlotUnavailable:
                return "conflict"
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=len(visitors)) as pool:
            results = list(pool.map(worker, visitors))

        self.assertEqual(results.count("ok"), 1)
        self.assertEqual(results.count("conflict"), len(visitors) - 1)
        self.assertEqual(Booking.objects.count(), 1)

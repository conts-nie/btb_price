from decimal import Decimal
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
from django.db import IntegrityError, connections, transaction
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient, APITestCase

from accounts.models import Notification, PhoneVerification
from accounts.testing import simulate_telegram_verification
from catalog.models import Area, Location

from .models import (
    Booking,
    Destination,
    DestinationRequest,
    DriverBlockedSlot,
    DriverDestination,
    DriverProfile,
)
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


class DestinationManagementAndVersionedRoutesTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("mod_dest", "mod@example.com", PASSWORD)
        self.visitor = User.objects.create_user(
            "vis_dest", "vis@example.com", PASSWORD, phone="+85512777001", phone_verified=True
        )
        self.driver_user = User.objects.create_user(
            "drv_dest", "drv@example.com", PASSWORD, phone="+85512777002", phone_verified=True
        )
        self.area_city = Area.objects.create(name="Battambang City", type=Area.AreaType.CITY)
        self.area_banan = Area.objects.create(name="Banan", type=Area.AreaType.DISTRICT)
        self.loc_city = Location.objects.create(area=self.area_city, name="Psar Nath")
        self.dest1 = Destination.objects.create(
            name_en="Bamboo Train",
            name_km="ឡូរីឬស្សី",
            area=self.area_city,
            location=self.loc_city,
            estimated_duration_minutes=120,
            suggested_fare_riel=40000,
            is_active=True,
        )
        self.dest2 = Destination.objects.create(
            name_en="Wat Banan",
            name_km="វត្តបាណន់",
            area=self.area_banan,
            estimated_duration_minutes=180,
            suggested_fare_riel=70000,
            is_active=False,
        )
        self.driver = DriverProfile.objects.create(
            user=self.driver_user,
            display_name="Sokha",
            vehicle_plate="BTB 2B-4567",
            max_passengers=4,
            national_id_number="123456789",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
        )
        DriverDestination.objects.create(
            driver=self.driver, destination=self.dest1, default_fare_riel=45000
        )
        DriverDestination.objects.create(
            driver=self.driver, destination=self.dest2, default_fare_riel=65000
        )

    def test_manage_destinations_filters_counts_ci_uniqueness_and_clearing_fields(self):
        tmp_media = tempfile.mkdtemp()
        with override_settings(MEDIA_ROOT=tmp_media):
            # Non-moderator forbidden
            self.client.force_authenticate(self.visitor)
            self.assertEqual(self.client.get("/api/manage/destinations/").status_code, 403)

            # Create one booking on dest1 so booking_count == 1
            tomorrow = timezone.localdate() + timedelta(days=1)
            create_booking(
                visitor=self.visitor,
                driver_id=self.driver.pk,
                destination=self.dest1,
                pickup_location="Hotel",
                travel_date=tomorrow,
                pickup_time=time(9, 0),
                passenger_count=2,
            )

            self.client.force_authenticate(self.admin)

            # All destinations returned with counts & area/location names
            all_res = self.client.get("/api/manage/destinations/")
            self.assertEqual(all_res.status_code, 200)
            self.assertEqual(len(all_res.data), 2)
            by_id = {row["id"]: row for row in all_res.data}
            self.assertEqual(by_id[self.dest1.pk]["area_name"], "Battambang City")
            self.assertEqual(by_id[self.dest1.pk]["location_name"], "Psar Nath")
            self.assertEqual(by_id[self.dest1.pk]["driver_count"], 1)
            self.assertEqual(by_id[self.dest1.pk]["booking_count"], 1)
            self.assertEqual(by_id[self.dest2.pk]["driver_count"], 1)
            self.assertEqual(by_id[self.dest2.pk]["booking_count"], 0)

            # Filters: search, area, is_active
            self.assertEqual(
                len(self.client.get("/api/manage/destinations/?search=វត្ត").data), 1
            )
            self.assertEqual(
                len(self.client.get(f"/api/manage/destinations/?area={self.area_banan.pk}").data), 1
            )
            self.assertEqual(
                [r["id"] for r in self.client.get("/api/manage/destinations/?is_active=true").data],
                [self.dest1.pk],
            )
            self.assertEqual(
                [r["id"] for r in self.client.get("/api/manage/destinations/?is_active=false").data],
                [self.dest2.pk],
            )

            # Case-insensitive duplicate name_en blocked cleanly via serializer (400)
            dup_res = self.client.post(
                "/api/manage/destinations/",
                {"name_en": "  bamboo train  ", "area": self.area_city.pk},
                format="multipart",
            )
            self.assertEqual(dup_res.status_code, 400)
            self.assertIn("name_en", dup_res.data)

            # DB-level case-insensitive unique constraint also enforces uniqueness
            with self.assertRaises(IntegrityError):
                with transaction.atomic():
                    Destination.objects.create(name_en="BAMBOO TRAIN", area=self.area_city)

            # Upload photo then clear location, suggested_fare_riel, and photo via multipart PATCH
            up = self.client.patch(
                f"/api/manage/destinations/{self.dest1.pk}/",
                {"photo": make_image("cover.png")},
                format="multipart",
            )
            self.assertEqual(up.status_code, 200)
            self.assertIsNotNone(up.data["photo_url"])

            cleared = self.client.patch(
                f"/api/manage/destinations/{self.dest1.pk}/",
                {
                    "name_en": "Bamboo Train",
                    "location": "",
                    "suggested_fare_riel": "",
                    "clear_photo": "true",
                },
                format="multipart",
            )
            self.assertEqual(cleared.status_code, 200)
            self.assertIsNone(cleared.data["location"])
            self.assertIsNone(cleared.data["suggested_fare_riel"])
            self.assertIsNone(cleared.data["photo_url"])

            # Protected delete on destination with bookings -> 409; unused -> 204
            self.assertEqual(
                self.client.delete(f"/api/manage/destinations/{self.dest1.pk}/").status_code, 409
            )
            self.assertEqual(
                self.client.delete(f"/api/manage/destinations/{self.dest2.pk}/").status_code, 204
            )

    def test_driver_destinations_optimistic_versioning_and_inactive_preservation(self):
        dest3 = Destination.objects.create(
            name_en="Phnom Sampeau",
            area=self.area_banan,
            estimated_duration_minutes=180,
            is_active=True,
        )
        self.client.force_authenticate(self.driver_user)

        # Profile exposes destinations_version starting at 0
        prof = self.client.get("/api/bookings/driver/profile/")
        self.assertEqual(prof.status_code, 200)
        self.assertEqual(prof.data["destinations_version"], 0)

        # Save with matching expected_version=0 succeeds, increments version, sets header
        res1 = self.client.put(
            "/api/bookings/driver/destinations/",
            {
                "expected_version": 0,
                "destinations": [{"destination": dest3.pk, "default_fare_riel": 55000}],
            },
            format="json",
        )
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res1["X-Destinations-Version"], "1")
        self.assertEqual([r["destination"] for r in res1.data], [dest3.pk])

        # Link to inactive dest2 was NOT silently deleted!
        self.assertTrue(
            DriverDestination.objects.filter(driver=self.driver, destination=self.dest2).exists()
        )
        self.driver.refresh_from_db()
        self.assertEqual(self.driver.destinations_version, 1)

        # Stale expected_version=0 -> 409 Conflict with fresh server version & routes
        stale = self.client.put(
            "/api/bookings/driver/destinations/",
            {
                "expected_version": 0,
                "destinations": [{"destination": self.dest1.pk, "default_fare_riel": 40000}],
            },
            format="json",
        )
        self.assertEqual(stale.status_code, 409)
        self.assertEqual(stale.data["destinations_version"], 1)
        self.assertEqual([r["destination"] for r in stale.data["destinations"]], [dest3.pk])
        # Server state untouched
        self.assertTrue(
            DriverDestination.objects.filter(driver=self.driver, destination=dest3).exists()
        )
        self.assertFalse(
            DriverDestination.objects.filter(driver=self.driver, destination=self.dest1).exists()
        )

        # Invalid expected_version rejected with 400
        bad = self.client.put(
            "/api/bookings/driver/destinations/",
            {"expected_version": True, "destinations": []},
            format="json",
        )
        self.assertEqual(bad.status_code, 400)

        # Backward compatibility: omitting expected_version still succeeds and increments version
        legacy = self.client.put(
            "/api/bookings/driver/destinations/",
            {"destinations": [{"destination": self.dest1.pk}]},
            format="json",
        )
        self.assertEqual(legacy.status_code, 200)
        self.assertEqual(legacy["X-Destinations-Version"], "2")


class Phase2DatabaseSchemaTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser("schema_mod", "smod@example.com", PASSWORD)
        self.driver1_user = User.objects.create_user(
            "schema_drv1", "sd1@example.com", PASSWORD, phone="+85512666001", phone_verified=True
        )
        self.driver2_user = User.objects.create_user(
            "schema_drv2", "sd2@example.com", PASSWORD, phone="+85512666002", phone_verified=True
        )
        self.area = Area.objects.create(name="Ek Phnom", type=Area.AreaType.DISTRICT)
        self.driver1 = DriverProfile.objects.create(
            user=self.driver1_user,
            display_name="Driver One",
            vehicle_plate="BTB 3A-0001",
            national_id_number="1001",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
        )
        self.driver2 = DriverProfile.objects.create(
            user=self.driver2_user,
            display_name="Driver Two",
            vehicle_plate="BTB 3A-0002",
            national_id_number="1002",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
        )

    def test_destination_coordinates_and_khmer_name_constraints(self):
        dest = Destination.objects.create(
            name_en="Wat Kor Village",
            name_km="ភូមិវត្តគរ",
            address="Wat Kor Commune, Battambang",
            area=self.area,
            latitude=Decimal("13.077123"),
            longitude=Decimal("103.195456"),
        )
        self.assertEqual(dest.latitude, Decimal("13.077123"))
        self.assertIsNotNone(dest.updated_at)

        # Multiple blank Khmer names are allowed
        Destination.objects.create(name_en="Place A", name_km="", area=self.area)
        Destination.objects.create(name_en="Place B", name_km="", area=self.area)

        # Duplicate non-blank Khmer name is blocked at DB level
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Destination.objects.create(
                    name_en="Wat Kor Ancient Houses", name_km="ភូមិវត្តគរ", area=self.area
                )

        # Half-coordinates (lat without lng) blocked at DB level
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Destination.objects.create(
                    name_en="Half Coord", area=self.area, latitude=Decimal("13.100000")
                )

        # Out-of-range latitude blocked at DB level
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Destination.objects.create(
                    name_en="Bad Lat",
                    area=self.area,
                    latitude=Decimal("95.000000"),
                    longitude=Decimal("103.200000"),
                )

    def test_driver_destination_independent_fare_and_duration(self):
        dest = Destination.objects.create(
            name_en="Kamping Puoy Lake", area=self.area, estimated_duration_minutes=180
        )
        dd1 = DriverDestination.objects.create(
            driver=self.driver1,
            destination=dest,
            default_fare_riel=60000,
            estimated_duration_minutes=150,
        )
        dd2 = DriverDestination.objects.create(
            driver=self.driver2,
            destination=dest,
            default_fare_riel=75000,
            estimated_duration_minutes=210,
        )
        self.assertEqual((dd1.default_fare_riel, dd1.estimated_duration_minutes), (60000, 150))
        self.assertEqual((dd2.default_fare_riel, dd2.estimated_duration_minutes), (75000, 210))

        # Duration outside 15..720 blocked at DB level
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                DriverDestination.objects.filter(pk=dd1.pk).update(estimated_duration_minutes=5)

    def test_destination_request_constraints_and_relationships(self):
        req1 = DestinationRequest.objects.create(
            driver=self.driver1,
            name_en="Banan Vineyard",
            name_km="ចំការទំពាំងបាយជូរបាណន់",
            description_en="Local winery near Banan.",
            area=self.area,
            address="Banan Road",
            latitude=Decimal("12.990000"),
            longitude=Decimal("103.160000"),
            estimated_fare_riel=55000,
            estimated_duration_minutes=150,
            driver_note="Popular afternoon stop",
        )
        self.assertEqual(req1.status, DestinationRequest.Status.PENDING)

        # Same driver cannot submit a duplicate pending request (case-insensitive)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                DestinationRequest.objects.create(
                    driver=self.driver1, name_en="banan vineyard", area=self.area
                )

        # Another driver CAN submit a pending request with the same name
        req2 = DestinationRequest.objects.create(
            driver=self.driver2, name_en="Banan Vineyard", area=self.area
        )
        self.assertEqual(req2.status, DestinationRequest.Status.PENDING)

        # Once rejected, driver1 can submit again
        req1.status = DestinationRequest.Status.REJECTED
        req1.reviewed_by = self.admin
        req1.reviewed_at = timezone.now()
        req1.review_note = "Please add more details."
        req1.save()

        req1_resub = DestinationRequest.objects.create(
            driver=self.driver1, name_en="Banan Vineyard", area=self.area
        )
        self.assertEqual(req1_resub.status, DestinationRequest.Status.PENDING)

        # Link to a created destination and verify SET_NULL preserves request history on delete
        dest = Destination.objects.create(name_en="Banan Vineyard", area=self.area)
        req1_resub.status = DestinationRequest.Status.APPROVED
        req1_resub.resolution_type = DestinationRequest.ResolutionType.CREATED_NEW
        req1_resub.resolved_destination = dest
        req1_resub.approved_overrides = {"name_en": {"from": "Banan Vineyard", "to": "Banan Vineyard"}}
        req1_resub.save()

        dest.delete()
        req1_resub.refresh_from_db()
        self.assertIsNone(req1_resub.resolved_destination)
        self.assertEqual(req1_resub.status, DestinationRequest.Status.APPROVED)

        # Half-coordinates on DestinationRequest blocked at DB level
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                DestinationRequest.objects.create(
                    driver=self.driver1,
                    name_en="Half Pin Place",
                    area=self.area,
                    longitude=Decimal("103.200000"),
                )

        # New Notification kinds persist cleanly
        notif = Notification.objects.create(
            recipient=self.admin,
            kind=Notification.Kind.DESTINATION_REQUESTED,
            title="New destination request",
            message="Driver One suggested Banan Vineyard",
        )
        self.assertEqual(notif.kind, "destination_requested")


class DriverDestinationRequestTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("req_admin", "ra@example.com", PASSWORD)
        self.visitor = User.objects.create_user(
            "req_visitor", "rv@example.com", PASSWORD, phone="+85512555001", phone_verified=True
        )
        self.driver1_user = User.objects.create_user(
            "req_drv1", "rd1@example.com", PASSWORD, phone="+85512555002", phone_verified=True
        )
        self.driver2_user = User.objects.create_user(
            "req_drv2", "rd2@example.com", PASSWORD, phone="+85512555003", phone_verified=True
        )
        self.pending_drv_user = User.objects.create_user(
            "req_pend", "rp@example.com", PASSWORD, phone="+85512555004", phone_verified=True
        )
        self.rejected_drv_user = User.objects.create_user(
            "req_rej", "rr@example.com", PASSWORD, phone="+85512555005", phone_verified=True
        )
        self.area = Area.objects.create(name="Banan", type=Area.AreaType.DISTRICT)
        self.existing_dest = Destination.objects.create(
            name_en="Wat Banan Temple",
            name_km="ប្រាសាទវត្តបាណន់",
            area=self.area,
            estimated_duration_minutes=180,
            suggested_fare_riel=70000,
            is_active=True,
        )
        self.driver1 = DriverProfile.objects.create(
            user=self.driver1_user,
            display_name="Driver Sokha",
            vehicle_plate="BTB 1C-1001",
            national_id_number="555001",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
        )
        self.driver2 = DriverProfile.objects.create(
            user=self.driver2_user,
            display_name="Driver Dara",
            vehicle_plate="BTB 1C-1002",
            national_id_number="555002",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
        )
        DriverProfile.objects.create(
            user=self.pending_drv_user,
            display_name="Pending Driver",
            vehicle_plate="BTB 1C-1003",
            national_id_number="555003",
            approval_status=DriverProfile.ApprovalStatus.PENDING,
        )
        DriverProfile.objects.create(
            user=self.rejected_drv_user,
            display_name="Rejected Driver",
            vehicle_plate="BTB 1C-1004",
            national_id_number="555004",
            approval_status=DriverProfile.ApprovalStatus.REJECTED,
        )

    def _valid_payload(self, **overrides):
        base = {
            "name_en": "Banan Vineyard",
            "name_km": "ចំការទំពាំងបាយជូរបាណន់",
            "area": self.area.pk,
            "address": "Banan Road, near Wat Banan",
            "latitude": "12.990123",
            "longitude": "103.160456",
            "estimated_duration_minutes": 150,
            "estimated_price_usd": "12.50",
            "description_en": "Local grape farm and wine tasting stop.",
            "driver_note": "Best visited in the afternoon.",
        }
        base.update(overrides)
        return base

    def test_permissions_enforce_only_authenticated_approved_drivers(self):
        url = "/api/bookings/driver/destination-requests/"
        payload = self._valid_payload()

        # Anonymous -> 401
        self.assertEqual(self.client.get(url).status_code, 401)
        self.assertEqual(self.client.post(url, payload, format="json").status_code, 401)

        # Visitor, pending driver, rejected driver, and admin without driver profile -> 403
        for forbidden_user in (
            self.visitor,
            self.pending_drv_user,
            self.rejected_drv_user,
            self.admin,
        ):
            self.client.force_authenticate(forbidden_user)
            self.assertEqual(self.client.get(url).status_code, 403)
            self.assertEqual(self.client.post(url, payload, format="json").status_code, 403)

    def test_approved_driver_submit_cannot_self_approve_and_notifies_moderator(self):
        url = "/api/bookings/driver/destination-requests/"
        self.client.force_authenticate(self.driver1_user)

        # Attempt to inject status="approved", review_note, and manual coordinates -> server forces Pending & ignores driver GPS
        res = self.client.post(
            url,
            self._valid_payload(status="approved", review_note="Self approved"),
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["status"], "pending")
        self.assertEqual(res.data["review_note"], "")
        self.assertEqual(res.data["estimated_price_usd"], "12.50")
        self.assertEqual(res.data["estimated_fare_riel"], 50000)
        self.assertIsNone(res.data["latitude"])
        self.assertIsNone(res.data["longitude"])

        req_obj = DestinationRequest.objects.get(pk=res.data["id"])
        self.assertEqual(req_obj.status, DestinationRequest.Status.PENDING)
        self.assertIsNone(req_obj.reviewed_by)

        # Active moderator notified
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.admin, kind=Notification.Kind.DESTINATION_REQUESTED
            ).exists()
        )

        # PATCH/PUT on detail not allowed (drivers cannot edit or self-approve)
        detail_url = f"{url}{req_obj.pk}/"
        self.assertEqual(
            self.client.patch(detail_url, {"status": "approved"}, format="json").status_code, 405
        )
        self.assertEqual(
            self.client.put(detail_url, {"status": "approved"}, format="json").status_code, 405
        )

    def test_driver_isolation_status_visibility_and_withdraw_rules(self):
        url = "/api/bookings/driver/destination-requests/"
        r_pending = DestinationRequest.objects.create(
            driver=self.driver1,
            name_en="Wat Kor Village",
            area=self.area,
            address="Wat Kor",
            estimated_fare_riel=40000,
            estimated_duration_minutes=90,
            status=DestinationRequest.Status.PENDING,
        )
        r_approved = DestinationRequest.objects.create(
            driver=self.driver1,
            name_en="Phnom Banan Cave",
            area=self.area,
            address="Banan Hill",
            estimated_fare_riel=60000,
            estimated_duration_minutes=150,
            status=DestinationRequest.Status.APPROVED,
            resolution_type=DestinationRequest.ResolutionType.LINKED_EXISTING,
            resolved_destination=self.existing_dest,
            reviewed_by=self.admin,
            reviewed_at=timezone.now(),
        )
        r_rejected = DestinationRequest.objects.create(
            driver=self.driver1,
            name_en="Random Place",
            area=self.area,
            address="Unknown",
            estimated_fare_riel=20000,
            estimated_duration_minutes=60,
            status=DestinationRequest.Status.REJECTED,
            reviewed_by=self.admin,
            reviewed_at=timezone.now(),
            review_note="Not an attraction.",
        )

        # Driver 1 sees all 3 statuses and can filter by status
        self.client.force_authenticate(self.driver1_user)
        all_rows = self.client.get(url).data
        self.assertEqual(len(all_rows), 3)
        self.assertEqual(len(self.client.get(f"{url}?status=pending").data), 1)
        self.assertEqual(len(self.client.get(f"{url}?status=approved").data), 1)
        rej_rows = self.client.get(f"{url}?status=rejected").data
        self.assertEqual(len(rej_rows), 1)
        self.assertEqual(rej_rows[0]["review_note"], "Not an attraction.")

        # Driver 2 cannot see Driver 1's requests in list, detail, or delete
        self.client.force_authenticate(self.driver2_user)
        self.assertEqual(self.client.get(url).data, [])
        self.assertEqual(self.client.get(f"{url}{r_pending.pk}/").status_code, 403)
        self.assertEqual(self.client.delete(f"{url}{r_pending.pk}/").status_code, 403)

        # Driver 1 cannot withdraw already approved/rejected requests (409), CAN withdraw pending (204)
        self.client.force_authenticate(self.driver1_user)
        self.assertEqual(self.client.delete(f"{url}{r_approved.pk}/").status_code, 409)
        self.assertEqual(self.client.delete(f"{url}{r_rejected.pk}/").status_code, 409)
        self.assertEqual(self.client.delete(f"{url}{r_pending.pk}/").status_code, 204)
        self.assertFalse(DestinationRequest.objects.filter(pk=r_pending.pk).exists())

    def test_backend_validation_duplicates_and_pending_cap(self):
        url = "/api/bookings/driver/destination-requests/"
        self.client.force_authenticate(self.driver1_user)

        # Missing required fields -> 400
        missing = self.client.post(url, {}, format="json")
        self.assertEqual(missing.status_code, 400)
        for field in (
            "name_en",
            "area",
            "address",
            "estimated_duration_minutes",
            "estimated_price_usd",
        ):
            self.assertIn(field, missing.data)

        # Invalid duration and USD price -> 400
        self.assertEqual(
            self.client.post(
                url, self._valid_payload(estimated_duration_minutes=5), format="json"
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                url, self._valid_payload(estimated_price_usd="0.00"), format="json"
            ).status_code,
            400,
        )

        # Exact duplicate of existing active destination (EN or KM) -> 400
        self.assertEqual(
            self.client.post(
                url, self._valid_payload(name_en="wat banan temple"), format="json"
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                url,
                self._valid_payload(name_en="New Alias", name_km="ប្រាសាទវត្តបាណន់"),
                format="json",
            ).status_code,
            400,
        )

        # Duplicate open pending request by same driver -> 400
        cache.clear()
        self.assertEqual(
            self.client.post(url, self._valid_payload(name_en="Place One"), format="json").status_code,
            201,
        )
        self.assertEqual(
            self.client.post(url, self._valid_payload(name_en="place one"), format="json").status_code,
            400,
        )

        # Pending cap (5 max) -> 6th blocked with 400
        cache.clear()
        for idx in range(2, 6):
            self.assertEqual(
                self.client.post(
                    url, self._valid_payload(name_en=f"Place {idx}"), format="json"
                ).status_code,
                201,
            )
        sixth = self.client.post(url, self._valid_payload(name_en="Place 6"), format="json")
        self.assertEqual(sixth.status_code, 400)


class ManageDestinationRequestTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("mod_req_admin", "mra@example.com", PASSWORD)
        self.moderator = User.objects.create_user(
            "mod_req_staff",
            "mrs@example.com",
            PASSWORD,
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.visitor = User.objects.create_user(
            "mod_req_visitor", "mrv@example.com", PASSWORD, phone="+85512666001", phone_verified=True
        )
        self.driver_user = User.objects.create_user(
            "mod_req_drv", "mrd@example.com", PASSWORD, phone="+85512666002", phone_verified=True
        )
        self.area = Area.objects.create(name="Banan", type=Area.AreaType.DISTRICT)
        self.area_city = Area.objects.create(name="Battambang City", type=Area.AreaType.CITY)
        self.existing_dest = Destination.objects.create(
            name_en="Wat Banan Temple",
            name_km="ប្រាសាទវត្តបាណន់",
            description_en="Original official description",
            area=self.area,
            address="Banan Hilltop",
            latitude=Decimal("12.952000"),
            longitude=Decimal("103.140000"),
            estimated_duration_minutes=180,
            suggested_fare_riel=70000,
            is_active=True,
        )
        self.inactive_dest = Destination.objects.create(
            name_en="Old Closed Attraction",
            area=self.area,
            estimated_duration_minutes=90,
            is_active=False,
        )
        self.driver = DriverProfile.objects.create(
            user=self.driver_user,
            display_name="Driver Vanna",
            vehicle_type=DriverProfile.VehicleType.TUK_TUK,
            vehicle_plate="BTB 2D-8888",
            national_id_number="666002",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
        )

    def _create_pending_request(self, **overrides):
        defaults = {
            "driver": self.driver,
            "name_en": "Banan Grape Farm",
            "name_km": "ចំការទំពាំងបាយជូរ",
            "description_en": "Driver submitted description of the vineyard.",
            "area": self.area,
            "address": "Banan Road km 14",
            "latitude": Decimal("12.990123"),
            "longitude": Decimal("103.160456"),
            "estimated_fare_riel": 50000,
            "estimated_duration_minutes": 150,
            "driver_note": "Great stop before sunset.",
            "status": DestinationRequest.Status.PENDING,
        }
        defaults.update(overrides)
        return DestinationRequest.objects.create(**defaults)

    def test_only_moderators_can_access_manage_destination_request_endpoints(self):
        req = self._create_pending_request()
        list_url = "/api/manage/destination-requests/"
        detail_url = f"{list_url}{req.pk}/"
        approve_url = f"{list_url}{req.pk}/approve/"
        reject_url = f"{list_url}{req.pk}/reject/"

        # Anonymous -> 401
        for method, url in (
            ("get", list_url),
            ("get", detail_url),
            ("post", approve_url),
            ("post", reject_url),
        ):
            self.assertEqual(getattr(self.client, method)(url).status_code, 401)

        # Non-moderator visitor AND submitting approved driver -> 403
        for non_mod in (self.visitor, self.driver_user):
            self.client.force_authenticate(non_mod)
            self.assertEqual(self.client.get(list_url).status_code, 403)
            self.assertEqual(self.client.get(detail_url).status_code, 403)
            self.assertEqual(self.client.post(approve_url, {}, format="json").status_code, 403)
            self.assertEqual(self.client.post(reject_url, {}, format="json").status_code, 403)

        # Moderator -> 200
        self.client.force_authenticate(self.moderator)
        res = self.client.get(f"{list_url}?status=pending")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["counts"]["pending"], 1)
        self.assertEqual(len(res.data["results"]), 1)
        row = res.data["results"][0]
        self.assertEqual(row["driver_name"], "Driver Vanna")
        self.assertEqual(row["driver_username"], "mod_req_drv")
        self.assertEqual(row["driver_phone"], "+85512666002")
        self.assertEqual(row["driver_vehicle_plate"], "BTB 2D-8888")
        self.assertEqual(row["estimated_price_usd"], "12.50")
        self.assertEqual(row["estimated_duration_minutes"], 150)

    def test_pending_and_rejected_requests_stay_private_and_driver_sees_rejection_reason(self):
        req1 = self._create_pending_request(name_en="Unapproved Hill")
        req2 = self._create_pending_request(name_en="Another Unapproved Place")

        # Pending suggestions must NOT appear on public visitor destination endpoint
        public_names = [d["name_en"] for d in self.client.get("/api/bookings/destinations/").data]
        self.assertNotIn("Unapproved Hill", public_names)
        self.assertFalse(Destination.objects.filter(name_en="Unapproved Hill").exists())

        # Moderator rejects req1 WITH optional reason
        self.client.force_authenticate(self.moderator)
        res = self.client.post(
            f"/api/manage/destination-requests/{req1.pk}/reject/",
            {"review_note": "Outside Battambang province boundaries."},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["status"], "rejected")
        self.assertEqual(res.data["review_note"], "Outside Battambang province boundaries.")
        self.assertEqual(res.data["reviewed_by_username"], "mod_req_staff")

        # Moderator rejects req2 WITHOUT reason (reason is optional)
        res2 = self.client.post(
            f"/api/manage/destination-requests/{req2.pk}/reject/",
            {},
            format="json",
        )
        self.assertEqual(res2.status_code, 200)
        self.assertEqual(res2.data["status"], "rejected")
        self.assertEqual(res2.data["review_note"], "")

        # Still never published publicly and no DriverDestination created
        public_names = [d["name_en"] for d in self.client.get("/api/bookings/destinations/").data]
        self.assertNotIn("Unapproved Hill", public_names)
        self.assertFalse(Destination.objects.filter(name_en="Unapproved Hill").exists())
        self.assertFalse(DriverDestination.objects.filter(driver=self.driver).exists())

        # Cannot approve or re-reject an already rejected request -> 409
        self.assertEqual(
            self.client.post(
                f"/api/manage/destination-requests/{req1.pk}/approve/", {}, format="json"
            ).status_code,
            409,
        )
        self.assertEqual(
            self.client.post(
                f"/api/manage/destination-requests/{req1.pk}/reject/", {}, format="json"
            ).status_code,
            409,
        )

        # Driver sees rejection reason on their requests endpoint AND via notification
        self.client.force_authenticate(self.driver_user)
        drv_res = self.client.get(f"/api/bookings/driver/destination-requests/{req1.pk}/")
        self.assertEqual(drv_res.status_code, 200)
        self.assertEqual(drv_res.data["status"], "rejected")
        self.assertEqual(drv_res.data["review_note"], "Outside Battambang province boundaries.")

        notif = Notification.objects.filter(
            recipient=self.driver_user,
            kind=Notification.Kind.DESTINATION_REQUEST_REVIEWED,
            metadata__destination_request_id=req1.pk,
        ).first()
        self.assertIsNotNone(notif)
        self.assertIn("Outside Battambang province boundaries.", notif.message)

    def test_moderator_edits_and_approves_preserving_original_snapshot_and_version_safety(self):
        # Submit via driver API (drivers supply recognizable address, not GPS coordinates)
        self.client.force_authenticate(self.driver_user)
        sub = self.client.post(
            "/api/bookings/driver/destination-requests/",
            {
                "name_en": "Banan Grape Farm",
                "name_km": "ចំការទំពាំងបាយជូរ",
                "area": self.area.pk,
                "address": "Banan Road km 14",
                "estimated_duration_minutes": 150,
                "estimated_price_usd": "12.50",
                "description_en": "Original driver description.",
                "driver_note": "Popular stop",
            },
            format="json",
        )
        self.assertEqual(sub.status_code, 201)
        req_id = sub.data["id"]

        # Dashboard reflects pending count = 1
        self.client.force_authenticate(self.moderator)
        dash = self.client.get("/api/manage/dashboard/")
        self.assertEqual(dash.status_code, 200)
        self.assertEqual(dash.data["pending_destination_requests"], 1)

        # Moderator pins coordinates via map picker and approves WITH edits before publishing
        approve_res = self.client.post(
            f"/api/manage/destination-requests/{req_id}/approve/",
            {
                "mode": "create_new",
                "name_en": "Battambang Vineyard (Banan)",
                "description_en": "Polished official description for visitors.",
                "address": "Banan Road, Kilometer 14, Banan District",
                "latitude": "12.990123",
                "longitude": "103.160456",
                "suggested_fare_riel": 60000,
                "estimated_duration_minutes": 165,
                "review_note": "Standardized title and guide fare.",
            },
            format="json",
        )
        self.assertEqual(approve_res.status_code, 200)
        self.assertEqual(approve_res.data["status"], "approved")
        self.assertEqual(approve_res.data["resolution_type"], "created_new")
        self.assertEqual(
            approve_res.data["resolved_destination_name_en"], "Battambang Vineyard (Banan)"
        )
        self.assertEqual(approve_res.data["review_note"], "Standardized title and guide fare.")

        # Driver's original submitted values remain immutable on DestinationRequest!
        req_obj = DestinationRequest.objects.get(pk=req_id)
        self.assertEqual(req_obj.name_en, "Banan Grape Farm")
        self.assertEqual(req_obj.description_en, "Original driver description.")
        self.assertEqual(req_obj.address, "Banan Road km 14")
        self.assertEqual(req_obj.estimated_fare_riel, 50000)
        self.assertEqual(req_obj.estimated_duration_minutes, 150)
        self.assertEqual(req_obj.approved_overrides["name_en"], "Battambang Vineyard (Banan)")
        self.assertEqual(req_obj.approved_overrides["suggested_fare_riel"], 60000)

        # New official destination has moderator's edited values and appears publicly with coords
        dest = Destination.objects.get(pk=req_obj.resolved_destination_id)
        self.assertEqual(dest.name_en, "Battambang Vineyard (Banan)")
        self.assertEqual(dest.description_en, "Polished official description for visitors.")
        self.assertEqual(dest.suggested_fare_riel, 60000)
        self.assertEqual(dest.estimated_duration_minutes, 165)
        self.assertEqual(dest.latitude, Decimal("12.990123"))

        public_res = self.client.get("/api/bookings/destinations/")
        published = next(
            (d for d in public_res.data if d["id"] == dest.pk), None
        )
        self.assertIsNotNone(published)
        self.assertEqual(published["latitude"], "12.990123")
        self.assertIn("12.990123,103.160456", published["directions_url"])

        # Driver auto-linked with their own submitted fare & duration, and destinations_version bumped
        link = DriverDestination.objects.get(driver=self.driver, destination=dest)
        self.assertEqual(link.default_fare_riel, 50000)
        self.assertEqual(link.estimated_duration_minutes, 150)
        self.driver.refresh_from_db()
        self.assertEqual(self.driver.destinations_version, 1)

        # Stale route PUT with expected_version=0 is blocked (409) so new destination isn't wiped!
        self.client.force_authenticate(self.driver_user)
        stale_put = self.client.put(
            "/api/bookings/driver/destinations/",
            {"expected_version": 0, "destinations": []},
            format="json",
        )
        self.assertEqual(stale_put.status_code, 409)
        self.assertTrue(
            DriverDestination.objects.filter(driver=self.driver, destination=dest).exists()
        )

        # Moderator pending notification marked read & driver notified
        self.assertFalse(
            Notification.objects.filter(
                recipient=self.moderator,
                kind=Notification.Kind.DESTINATION_REQUESTED,
                is_read=False,
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.driver_user,
                kind=Notification.Kind.DESTINATION_REQUEST_REVIEWED,
                metadata__destination_request_id=req_id,
            ).exists()
        )

        # Cannot approve twice -> 409
        self.client.force_authenticate(self.moderator)
        self.assertEqual(
            self.client.post(
                f"/api/manage/destination-requests/{req_id}/approve/", {}, format="json"
            ).status_code,
            409,
        )

    def test_duplicate_detection_never_overwrites_existing_and_supports_link_existing(self):
        req = self._create_pending_request(
            name_en="Wat Banan",
            name_km="វត្តបាណន់",
            description_en="Driver custom note",
            latitude=Decimal("12.952200"),
            longitude=Decimal("103.140100"),
            estimated_fare_riel=65000,
            estimated_duration_minutes=160,
        )

        self.client.force_authenticate(self.moderator)
        detail = self.client.get(f"/api/manage/destination-requests/{req.pk}/")
        self.assertEqual(detail.status_code, 200)
        dups = detail.data["potential_duplicates"]
        self.assertTrue(len(dups) >= 1)
        self.assertEqual(dups[0]["id"], self.existing_dest.pk)
        self.assertIn("similar_name", dups[0]["match_reasons"])
        self.assertIn("nearby_coords", dups[0]["match_reasons"])

        # Attempting create_new with an existing official name -> 400, existing record untouched
        dup_attempt = self.client.post(
            f"/api/manage/destination-requests/{req.pk}/approve/",
            {
                "mode": "create_new",
                "name_en": "wat banan temple",
                "description_en": "Should NOT overwrite!",
            },
            format="json",
        )
        self.assertEqual(dup_attempt.status_code, 400)
        self.existing_dest.refresh_from_db()
        self.assertEqual(self.existing_dest.description_en, "Original official description")

        # Linking to an inactive destination is blocked (400)
        inactive_attempt = self.client.post(
            f"/api/manage/destination-requests/{req.pk}/approve/",
            {
                "mode": "link_existing",
                "existing_destination": self.inactive_dest.pk,
            },
            format="json",
        )
        self.assertEqual(inactive_attempt.status_code, 400)

        # Moderator approves by linking to existing active destination
        dest_count_before = Destination.objects.count()
        link_res = self.client.post(
            f"/api/manage/destination-requests/{req.pk}/approve/",
            {
                "mode": "link_existing",
                "existing_destination": self.existing_dest.pk,
                "review_note": "Linked to existing official Wat Banan Temple.",
            },
            format="json",
        )
        self.assertEqual(link_res.status_code, 200)
        self.assertEqual(link_res.data["status"], "approved")
        self.assertEqual(link_res.data["resolution_type"], "linked_existing")
        self.assertEqual(link_res.data["resolved_destination"], self.existing_dest.pk)

        # No new Destination row created and existing Destination completely unchanged
        self.assertEqual(Destination.objects.count(), dest_count_before)
        self.existing_dest.refresh_from_db()
        self.assertEqual(self.existing_dest.name_en, "Wat Banan Temple")
        self.assertEqual(self.existing_dest.description_en, "Original official description")
        self.assertEqual(self.existing_dest.suggested_fare_riel, 70000)

        # Driver is linked with their own estimated fare & duration
        link = DriverDestination.objects.get(driver=self.driver, destination=self.existing_dest)
        self.assertEqual(link.default_fare_riel, 65000)
        self.assertEqual(link.estimated_duration_minutes, 160)
        self.driver.refresh_from_db()
        self.assertEqual(self.driver.destinations_version, 1)


class ApprovedDestinationIntegrationTests(APITestCase):
    """End-to-end integration tests for Phase 5 (Explore + independent multi-driver routes)."""

    def setUp(self):
        cache.clear()
        self.moderator = User.objects.create_user(
            "int_mod",
            "im@example.com",
            PASSWORD,
            role=User.Role.ADMIN,
            is_staff=True,
        )
        self.visitor = User.objects.create_user(
            "int_visitor", "iv@example.com", PASSWORD, phone="+85512777001", phone_verified=True
        )
        self.driver1_user = User.objects.create_user(
            "int_drv1", "id1@example.com", PASSWORD, phone="+85512777002", phone_verified=True
        )
        self.driver2_user = User.objects.create_user(
            "int_drv2", "id2@example.com", PASSWORD, phone="+85512777003", phone_verified=True
        )
        self.area = Area.objects.create(name="Banan", type=Area.AreaType.DISTRICT)
        self.existing_dest = Destination.objects.create(
            name_en="Bamboo Train",
            name_km="ឡូរីឬស្សី",
            description_en="Original official Bamboo Train listing.",
            area=self.area,
            estimated_duration_minutes=120,
            suggested_fare_riel=40000,
            is_active=True,
        )
        self.driver1 = DriverProfile.objects.create(
            user=self.driver1_user,
            display_name="Driver Chan",
            vehicle_type=DriverProfile.VehicleType.TUK_TUK,
            vehicle_plate="BTB 3A-1001",
            national_id_number="777001",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
        )
        self.driver2 = DriverProfile.objects.create(
            user=self.driver2_user,
            display_name="Driver Borey",
            vehicle_type=DriverProfile.VehicleType.PASSAPP,
            vehicle_plate="BTB 3B-2002",
            national_id_number="777002",
            approval_status=DriverProfile.ApprovalStatus.APPROVED,
        )

    def test_end_to_end_approval_explore_and_independent_driver_estimates(self):
        # 1. Driver 1 submits three destination requests: one to approve, one left pending, one to reject
        self.client.force_authenticate(self.driver1_user)
        sub_approve = self.client.post(
            "/api/bookings/driver/destination-requests/",
            {
                "name_en": "Banan Vineyard",
                "name_km": "ចំការទំពាំងបាយជូរបាណន់",
                "area": self.area.pk,
                "address": "Banan Road km 14",
                "estimated_duration_minutes": 150,
                "estimated_price_usd": "12.50",
                "description_en": "Local grape farm.",
            },
            format="json",
        )
        self.assertEqual(sub_approve.status_code, 201)
        req_approve_id = sub_approve.data["id"]

        sub_pending = self.client.post(
            "/api/bookings/driver/destination-requests/",
            {
                "name_en": "Pending Secret Cave",
                "area": self.area.pk,
                "address": "Hillside path",
                "estimated_duration_minutes": 90,
                "estimated_price_usd": "10.00",
            },
            format="json",
        )
        self.assertEqual(sub_pending.status_code, 201)

        sub_reject = self.client.post(
            "/api/bookings/driver/destination-requests/",
            {
                "name_en": "Rejected Roadside Stall",
                "area": self.area.pk,
                "address": "Main highway",
                "estimated_duration_minutes": 60,
                "estimated_price_usd": "5.00",
            },
            format="json",
        )
        self.assertEqual(sub_reject.status_code, 201)
        req_reject_id = sub_reject.data["id"]

        # Reject one request and approve the other with moderator map coordinates & guide values
        self.client.force_authenticate(self.moderator)
        self.assertEqual(
            self.client.post(
                f"/api/manage/destination-requests/{req_reject_id}/reject/",
                {"review_note": "Not an attraction."},
                format="json",
            ).status_code,
            200,
        )
        approve_res = self.client.post(
            f"/api/manage/destination-requests/{req_approve_id}/approve/",
            {
                "mode": "create_new",
                "latitude": "12.990123",
                "longitude": "103.160456",
                "suggested_fare_riel": 60000,
                "estimated_duration_minutes": 140,
            },
            format="json",
        )
        self.assertEqual(approve_res.status_code, 200)
        new_dest_id = approve_res.data["resolved_destination"]

        # 2. Public Explore shows official Bamboo Train + approved Banan Vineyard ONLY
        self.client.force_authenticate(None)
        explore_res = self.client.get("/api/bookings/destinations/")
        self.assertEqual(explore_res.status_code, 200)
        explore_names = {d["name_en"] for d in explore_res.data}
        self.assertEqual(explore_names, {"Bamboo Train", "Banan Vineyard"})
        self.assertNotIn("Pending Secret Cave", explore_names)
        self.assertNotIn("Rejected Roadside Stall", explore_names)

        # Detail endpoint shows address, coordinates, directions URL, and 1 driver initially
        detail_res = self.client.get(f"/api/bookings/destinations/{new_dest_id}/")
        self.assertEqual(detail_res.status_code, 200)
        self.assertEqual(detail_res.data["address"], "Banan Road km 14")
        self.assertEqual(detail_res.data["latitude"], "12.990123")
        self.assertIn("12.990123,103.160456", detail_res.data["directions_url"])
        self.assertEqual(detail_res.data["driver_count"], 1)

        # 3. Original driver's estimate (50,000៛ / 150 min) remains intact even after adding Bamboo Train
        self.client.force_authenticate(self.driver1_user)
        profile1 = self.client.get("/api/bookings/driver/profile/").data
        self.assertEqual(profile1["destinations_version"], 1)
        put1 = self.client.put(
            "/api/bookings/driver/destinations/",
            {
                "expected_version": 1,
                "destinations": [
                    {"destination": new_dest_id, "default_fare_riel": 50000},
                    {"destination": self.existing_dest.pk, "default_fare_riel": 42000},
                ],
            },
            format="json",
        )
        self.assertEqual(put1.status_code, 200)
        vineyard_route1 = next(d for d in put1.data if d["destination"] == new_dest_id)
        self.assertEqual(vineyard_route1["default_fare_riel"], 50000)
        self.assertEqual(vineyard_route1["estimated_duration_minutes"], 150)
        self.assertEqual(vineyard_route1["custom_duration_minutes"], 150)

        # 4. Another approved driver (Driver 2) selects the newly approved destination with independent price & duration
        self.client.force_authenticate(self.driver2_user)
        put2 = self.client.put(
            "/api/bookings/driver/destinations/",
            {
                "expected_version": 0,
                "destinations": [
                    {
                        "destination": new_dest_id,
                        "default_fare_riel": 72000,
                        "estimated_duration_minutes": 180,
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(put2.status_code, 200)
        self.assertEqual(put2.data[0]["default_fare_riel"], 72000)
        self.assertEqual(put2.data[0]["estimated_duration_minutes"], 180)
        self.assertEqual(put2.data[0]["custom_duration_minutes"], 180)

        # 5. Public Explore driver listing shows BOTH drivers with independent prices & durations
        self.client.force_authenticate(None)
        drivers_res = self.client.get(f"/api/bookings/destinations/{new_dest_id}/drivers/")
        self.assertEqual(drivers_res.status_code, 200)
        self.assertEqual(len(drivers_res.data), 2)
        by_name = {d["display_name"]: d for d in drivers_res.data}
        self.assertEqual(by_name["Driver Chan"]["default_fare_riel"], 50000)
        self.assertEqual(by_name["Driver Chan"]["estimated_duration_minutes"], 150)
        self.assertEqual(by_name["Driver Borey"]["default_fare_riel"], 72000)
        self.assertEqual(by_name["Driver Borey"]["estimated_duration_minutes"], 180)

        # Official destination record retains moderator guide values and untouched existing Bamboo Train
        new_dest = Destination.objects.get(pk=new_dest_id)
        self.assertEqual(new_dest.suggested_fare_riel, 60000)
        self.assertEqual(new_dest.estimated_duration_minutes, 140)
        self.existing_dest.refresh_from_db()
        self.assertEqual(self.existing_dest.description_en, "Original official Bamboo Train listing.")

        # 6. Visitor booking Driver 2 without explicit duration_minutes defaults to Driver 2's 180 min
        self.client.force_authenticate(self.visitor)
        tomorrow = (timezone.localdate() + timedelta(days=1)).isoformat()
        booking_res = self.client.post(
            "/api/bookings/",
            {
                "driver": self.driver2.pk,
                "destination": new_dest_id,
                "pickup_location": "Classy Hotel",
                "travel_date": tomorrow,
                "pickup_time": "09:00",
                "passenger_count": 2,
            },
            format="json",
        )
        self.assertEqual(booking_res.status_code, 201)
        self.assertEqual(booking_res.data["duration_minutes"], 180)

    def test_drivers_cannot_directly_modify_official_destination_records(self):
        self.client.force_authenticate(self.driver1_user)

        # Manage endpoints strictly forbidden (403)
        self.assertEqual(
            self.client.post(
                "/api/manage/destinations/",
                {"name_en": "Unauthorized Place", "area": self.area.pk},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/manage/destinations/{self.existing_dest.pk}/",
                {"name_en": "Hacked Name"},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.delete(
                f"/api/manage/destinations/{self.existing_dest.pk}/"
            ).status_code,
            403,
        )

        # Public destination endpoint is strictly read-only (405)
        self.assertEqual(
            self.client.patch(
                f"/api/bookings/destinations/{self.existing_dest.pk}/",
                {"name_en": "Hacked Name"},
                format="json",
            ).status_code,
            405,
        )
        self.assertEqual(
            self.client.put(
                f"/api/bookings/destinations/{self.existing_dest.pk}/",
                {"name_en": "Hacked Name"},
                format="json",
            ).status_code,
            405,
        )
        self.existing_dest.refresh_from_db()
        self.assertEqual(self.existing_dest.name_en, "Bamboo Train")

    def test_manage_destination_duplicate_khmer_returns_400_and_patch_preserves_address_coords(self):
        self.client.force_authenticate(self.moderator)

        # Duplicate non-blank Khmer name must return 400 (never 500 IntegrityError)
        dup_km = self.client.post(
            "/api/manage/destinations/",
            {
                "name_en": "Another Train",
                "name_km": "ឡូរីឬស្សី",
                "area": self.area.pk,
                "estimated_duration_minutes": 90,
            },
            format="json",
        )
        self.assertEqual(dup_km.status_code, 400)
        self.assertIn("name_km", dup_km.data)

        # PATCH without address/lat/lng preserves existing address and coordinates
        dest_with_coords = Destination.objects.create(
            name_en="Pinned Sanctuary",
            area=self.area,
            address="Sanctuary Road",
            latitude=Decimal("13.050000"),
            longitude=Decimal("103.190000"),
            estimated_duration_minutes=120,
        )
        patch_res = self.client.patch(
            f"/api/manage/destinations/{dest_with_coords.pk}/",
            {"suggested_fare_riel": 55000},
            format="json",
        )
        self.assertEqual(patch_res.status_code, 200)
        dest_with_coords.refresh_from_db()
        self.assertEqual(dest_with_coords.address, "Sanctuary Road")
        self.assertEqual(dest_with_coords.latitude, Decimal("13.050000"))
        self.assertEqual(dest_with_coords.longitude, Decimal("103.190000"))
        self.assertEqual(dest_with_coords.suggested_fare_riel, 55000)
        self.assertIn("13.050000,103.190000", patch_res.data["directions_url"])

        # Updating coordinates via admin map picker automatically updates directions_url
        move_pin = self.client.patch(
            f"/api/manage/destinations/{dest_with_coords.pk}/",
            {"latitude": "13.095700", "longitude": "103.202200", "address": "Psar Nath"},
            format="json",
        )
        self.assertEqual(move_pin.status_code, 200)
        self.assertIn("13.095700,103.202200", move_pin.data["directions_url"])
        self.assertEqual(move_pin.data["address"], "Psar Nath")

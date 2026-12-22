from datetime import date
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.test import override_settings
from rest_framework.test import APIClient, APITestCase

from catalog.models import Area, Category, Item, Location, Unit
from prices.models import PriceSubmission
from prices.services import create_submission, review_submission

from .models import Notification, PhoneVerification
from .testing import register_verified
from .verification import issue_code

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


class AuthTests(APITestCase):
    def setUp(self):
        cache.clear()

    def register(self, **extra):
        data = {"username": "sokha", "email": "sokha@example.com", "password": PASSWORD, "phone": "012345678"}
        data.update(extra)
        return register_verified(self.client, **data)

    def login(self, username="sokha", password=PASSWORD):
        return self.client.post(
            "/api/auth/login/", {"username": username, "password": password}, format="json"
        )

    def test_register_creates_contributor_even_if_role_is_sent(self):
        response = self.register(role="admin")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(User.objects.get(username="sokha").role, "contributor")

    def test_login_sets_httponly_session_cookie_and_no_bearer_token(self):
        self.register()
        self.client.cookies.clear()
        response = self.login()
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("token", response.data)
        self.assertIn("csrfToken", response.data)
        self.assertIsNotNone(response.data["user"]["last_login"])
        session_cookie = response.cookies.get("sessionid")
        self.assertIsNotNone(session_cookie)
        self.assertTrue(session_cookie["httponly"])
        self.assertEqual(session_cookie["samesite"], "Lax")
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 200)

    def test_me_requires_login(self):
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 401)

    def test_banned_user_cannot_login(self):
        self.register()
        self.client.cookies.clear()
        User.objects.filter(username="sokha").update(is_active=False)
        self.assertEqual(self.login().status_code, 400)

    def test_superuser_is_moderator(self):
        boss = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        self.assertTrue(boss.is_moderator)
        self.assertEqual(boss.role, "admin")

    def test_me_update_personal_info_and_block_protected_fields(self):
        self.register()
        user = User.objects.get(username="sokha")
        self.client.force_authenticate(user)

        res = self.client.patch(
            "/api/auth/me/",
            {
                "full_name": "Sokha Chan",
                "username": "sokha_chan",
                "email": "sokha.chan@example.com",
                "language": "km",
                # Unauthorized protected fields must be ignored
                "role": "admin",
                "is_active": False,
                "is_superuser": True,
                "phone_verified": False,
                "phone": "+85599888777",
                "points": 9999,
            },
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        user.refresh_from_db()
        self.assertEqual(user.first_name, "Sokha")
        self.assertEqual(user.last_name, "Chan")
        self.assertEqual(res.data["full_name"], "Sokha Chan")
        self.assertEqual(user.username, "sokha_chan")
        self.assertEqual(user.email, "sokha.chan@example.com")
        self.assertEqual(user.language, "km")
        # Protected fields unchanged
        self.assertEqual(user.role, User.Role.CONTRIBUTOR)
        self.assertTrue(user.is_active)
        self.assertFalse(user.is_superuser)
        self.assertTrue(user.phone_verified)
        self.assertEqual(user.phone, "+85512345678")
        self.assertEqual(user.points, 0)

        # Legacy unverified user also cannot self-verify through /api/auth/me/
        legacy = User.objects.create_user("legacy_unverified", password=PASSWORD, phone="+85512999888")
        legacy_client = APIClient()
        legacy_client.force_authenticate(legacy)
        legacy_res = legacy_client.patch("/api/auth/me/", {"phone_verified": True}, format="json")
        self.assertEqual(legacy_res.status_code, 200)
        legacy.refresh_from_db()
        self.assertFalse(legacy.phone_verified)

    def test_change_password_validation_and_session_invalidation(self):
        self.register()

        # Simulate a second browser session for the same user.
        other_client = APIClient()
        other_login = other_client.post(
            "/api/auth/login/", {"username": "sokha", "password": PASSWORD}, format="json"
        )
        self.assertEqual(other_login.status_code, 200)
        self.assertEqual(other_client.get("/api/auth/me/").status_code, 200)

        # Wrong current password
        bad_cur = self.client.post(
            "/api/auth/change-password/",
            {"current_password": "WrongPassword99!", "new_password": "New-Str0ng-Password!", "confirm_password": "New-Str0ng-Password!"},
            format="json",
        )
        self.assertEqual(bad_cur.status_code, 400)
        self.assertIn("current_password", bad_cur.data)

        # Mismatched confirmation
        mismatch = self.client.post(
            "/api/auth/change-password/",
            {"current_password": PASSWORD, "new_password": "New-Str0ng-Password!", "confirm_password": "Different-Password1!"},
            format="json",
        )
        self.assertEqual(mismatch.status_code, 400)
        self.assertIn("confirm_password", mismatch.data)

        # Too weak
        weak = self.client.post(
            "/api/auth/change-password/",
            {"current_password": PASSWORD, "new_password": "123", "confirm_password": "123"},
            format="json",
        )
        self.assertEqual(weak.status_code, 400)
        self.assertIn("new_password", weak.data)

        # Valid change keeps current session valid and invalidates other sessions
        ok = self.client.post(
            "/api/auth/change-password/",
            {"current_password": PASSWORD, "new_password": "Brand-New-Str0ng-Pass!", "confirm_password": "Brand-New-Str0ng-Pass!"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200)
        self.assertNotIn("token", ok.data)
        self.assertNotIn("password", ok.data)

        # Current session remains authenticated; other session is rejected
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 200)
        self.assertEqual(other_client.get("/api/auth/me/").status_code, 401)

        # Logout clears current session and new password logs back in
        self.assertEqual(self.client.post("/api/auth/logout/").status_code, 204)
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 401)
        self.assertEqual(self.login(password="Brand-New-Str0ng-Pass!").status_code, 200)

    def test_cookie_auth_enforces_csrf_on_unsafe_requests(self):
        csrf_client = APIClient(enforce_csrf_checks=True)
        User.objects.create_user("csrf_user", "csrf@example.com", PASSWORD, phone="+85512345600")

        # Login without CSRF header is blocked with 403
        blocked_login = csrf_client.post(
            "/api/auth/login/", {"username": "csrf_user", "password": PASSWORD}, format="json"
        )
        self.assertEqual(blocked_login.status_code, 403)

        # Fetch CSRF cookie via /api/auth/csrf/, then login with X-CSRFToken succeeds
        csrf_res = csrf_client.get("/api/auth/csrf/")
        self.assertEqual(csrf_res.status_code, 200)
        token = csrf_res.cookies["csrftoken"].value
        self.assertTrue(token)

        ok_login = csrf_client.post(
            "/api/auth/login/",
            {"username": "csrf_user", "password": PASSWORD},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(ok_login.status_code, 200)
        self.assertTrue(ok_login.cookies["sessionid"]["httponly"])
        rotated_csrf = ok_login.cookies["csrftoken"].value

        # Authenticated unsafe request without X-CSRFToken is blocked with 403
        blocked_patch = csrf_client.patch("/api/auth/me/", {"language": "km"}, format="json")
        self.assertEqual(blocked_patch.status_code, 403)

        # Authenticated unsafe request with valid X-CSRFToken succeeds
        ok_patch = csrf_client.patch(
            "/api/auth/me/", {"language": "km"}, format="json", HTTP_X_CSRFTOKEN=rotated_csrf
        )
        self.assertEqual(ok_patch.status_code, 200)
        self.assertEqual(ok_patch.data["language"], "km")

        # Logout with valid X-CSRFToken invalidates the session
        ok_logout = csrf_client.post("/api/auth/logout/", HTTP_X_CSRFTOKEN=rotated_csrf)
        self.assertEqual(ok_logout.status_code, 204)
        self.assertEqual(csrf_client.get("/api/auth/me/").status_code, 401)

    def test_phone_login_formats_khmer_digits_and_username_rules(self):
        user = User.objects.create_user(
            username="Muri Fredd", password=PASSWORD, phone="+85512345678", phone_verified=True
        )
        for typed in ("012345678", "012 345 678", "+85512345678", "០១២ ៣៤៥ ៦៧៨", "Muri Fredd"):
            with self.subTest(typed=typed):
                c = APIClient()
                res = c.post("/api/auth/login/", {"username": typed, "password": PASSWORD}, format="json")
                self.assertEqual(res.status_code, 200)
                self.assertEqual(res.data["user"]["id"], user.pk)

        # Two unverified accounts sharing one number each authenticate with their own password
        other_pw = "Another-Str0ng-456!"
        first = User.objects.create_user(username="share_one", password=PASSWORD, phone="+85598765432")
        second = User.objects.create_user(username="share_two", password=other_pw, phone="+85598765432")
        r2 = APIClient().post("/api/auth/login/", {"username": "098765432", "password": other_pw}, format="json")
        self.assertEqual(r2.data["user"]["id"], second.pk)
        r1 = APIClient().post("/api/auth/login/", {"username": "098765432", "password": PASSWORD}, format="json")
        self.assertEqual(r1.data["user"]["id"], first.pk)

        # Username registration rules: extra spaces tidied, digits-only/symbols/duplicate case rejected
        cache.clear()
        spaced = self.register(username="  sokha   chan ", phone="011223344", email="")
        self.assertEqual(spaced.status_code, 201)
        self.assertEqual(spaced.data["user"]["username"], "sokha chan")
        self.assertEqual(self.register(username="12345678", phone="011223345", email="").status_code, 400)
        self.assertEqual(self.register(username="bad/name", phone="011223346", email="").status_code, 400)
        self.assertEqual(self.register(username="SOKHA CHAN", phone="011223347", email="").status_code, 400)

    @override_settings(
        TELEGRAM_BOT_TOKEN="123:test",
        TELEGRAM_BOT_USERNAME="test_bot",
        DEBUG=True,
        TELEGRAM_DEV_MODE=True,
    )
    def test_verified_user_can_change_phone_via_telegram_code(self):
        user = User.objects.create_user(
            "verified_u", "vu@example.com", PASSWORD, phone="+85512345678", phone_verified=True
        )
        self.client.force_authenticate(user)

        # Same phone rejected as already verified
        same = self.client.post("/api/auth/verify-phone/start/", {"phone": "012345678"}, format="json")
        self.assertEqual(same.status_code, 400)

        # New phone starts verification without changing current verified phone yet
        start = self.client.post("/api/auth/verify-phone/start/", {"phone": "098765432"}, format="json")
        self.assertEqual(start.status_code, 201)
        self.assertEqual(start.data["pending_phone"], "+85598765432")
        user.refresh_from_db()
        self.assertEqual(user.phone, "+85512345678")
        self.assertTrue(user.phone_verified)

        # Confirming 6-digit code atomically updates verified phone
        verification = PhoneVerification.objects.get(user=user, phone="+85598765432")
        code = issue_code(verification)
        confirm = self.client.post("/api/auth/verify-phone/confirm/", {"code": code}, format="json")
        self.assertEqual(confirm.status_code, 200)
        user.refresh_from_db()
        self.assertEqual(user.phone, "+85598765432")
        self.assertTrue(user.phone_verified)


class NotificationTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.mod = User.objects.create_superuser("mod1", "mod1@example.com", PASSWORD)
        self.user = User.objects.create_user(
            "dara", "dara@example.com", PASSWORD, phone="+85512345001", phone_verified=True
        )
        self.other = User.objects.create_user(
            "nita", "nita@example.com", PASSWORD, phone="+85512345002", phone_verified=True
        )
        self.category = Category.objects.create(name_en="Drinks", name_km="ភេសជ្ជៈ")
        self.unit = Unit.objects.create(name_en="cup", name_km="កែវ")
        self.item = Item.objects.create(
            category=self.category, unit=self.unit, name_en="Iced Coffee", name_km="កាហ្វេទឹកកក"
        )
        self.area = Area.objects.create(name="Central", type=Area.AreaType.CITY)
        self.location = Location.objects.create(area=self.area, name="Phsar Nat", is_approved=True)

    def test_notifications_require_authentication(self):
        self.assertEqual(self.client.get("/api/notifications/").status_code, 401)
        self.assertEqual(self.client.post("/api/notifications/read-all/").status_code, 401)

    def test_fresh_user_has_empty_notifications_with_zero_unread(self):
        self.client.force_authenticate(self.mod)
        res = self.client.get("/api/notifications/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["unread_count"], 0)
        self.assertEqual(res.data["results"], [])

    def test_submission_review_comment_and_read_workflow(self):
        # 1. Contributor submits a price -> moderator receives unread notification
        sub = create_submission(
            user=self.user,
            price_riel=5000,
            price_date=date.today(),
            category=self.category,
            item=self.item,
            location=self.location,
        )
        self.client.force_authenticate(self.mod)
        res1 = self.client.get("/api/notifications/")
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res1.data["unread_count"], 1)
        self.assertEqual(len(res1.data["results"]), 1)
        notif = res1.data["results"][0]
        self.assertEqual(notif["kind"], Notification.Kind.SUBMISSION_PENDING)
        self.assertFalse(notif["is_read"])
        self.assertEqual(notif["link_url"], "/manage/review")

        # Opening/fetching the dropdown does NOT mark notifications as read
        res2 = self.client.get("/api/notifications/")
        self.assertEqual(res2.data["unread_count"], 1)

        # Other user cannot mark moderator's notification as read
        self.client.force_authenticate(self.other)
        forbidden = self.client.post(f"/api/notifications/{notif['id']}/read/")
        self.assertEqual(forbidden.status_code, 404)

        # 2. Moderator approves submission -> contributor gets approved notification
        review_submission(sub.pk, self.mod, "approved")
        self.client.force_authenticate(self.user)
        user_res = self.client.get("/api/notifications/")
        self.assertEqual(user_res.data["unread_count"], 1)
        self.assertEqual(user_res.data["results"][0]["kind"], Notification.Kind.SUBMISSION_APPROVED)

        # 3. Another user comments on approved price -> both moderator and owner get notified
        self.client.force_authenticate(self.other)
        comment_res = self.client.post(
            f"/api/prices/{sub.pk}/comments/",
            {"text": "Good coffee price!"},
            format="json",
        )
        self.assertEqual(comment_res.status_code, 201)

        # Moderator's pending notification was marked read on approval; comment adds 1 unread.
        self.client.force_authenticate(self.mod)
        mod_list = self.client.get("/api/notifications/")
        self.assertEqual(mod_list.data["unread_count"], 1)

        # Mark the remaining notification as read -> unread_count drops to 0
        first_id = mod_list.data["results"][0]["id"]
        mark_one = self.client.post(f"/api/notifications/{first_id}/read/")
        self.assertEqual(mark_one.status_code, 200)
        self.assertTrue(mark_one.data["notification"]["is_read"])
        self.assertEqual(mark_one.data["unread_count"], 0)

        # Mark all as read when already 0 -> marked_count is 0
        mark_all = self.client.post("/api/notifications/read-all/")
        self.assertEqual(mark_all.status_code, 200)
        self.assertEqual(mark_all.data["marked_count"], 0)
        self.assertEqual(mark_all.data["unread_count"], 0)

        final_list = self.client.get("/api/notifications/")
        self.assertEqual(final_list.data["unread_count"], 0)
        self.assertTrue(all(item["is_read"] for item in final_list.data["results"]))

    def test_new_submission_notifies_staff_only_and_badge_count_matches(self):
        staff = User.objects.create_user(
            "staff_u", "staff@example.com", PASSWORD, is_staff=True
        )
        create_submission(
            user=self.user,
            price_riel=6000,
            price_date=date.today(),
            category=self.category,
            item=self.item,
            location=self.location,
        )

        # Only staff/moderators receive the "New price submission" notification.
        recipients = set(
            Notification.objects.filter(title="New price submission").values_list(
                "recipient_id", flat=True
            )
        )
        self.assertEqual(recipients, {self.mod.pk, staff.pk})
        self.assertNotIn(self.user.pk, recipients)
        self.assertNotIn(self.other.pk, recipients)

        # Unread-count endpoint uses one .count() query for staff and 0 queries for normal users.
        self.client.force_authenticate(staff)
        with self.assertNumQueries(1):
            staff_res = self.client.get("/api/notifications/unread-count/")
        self.assertEqual(staff_res.status_code, 200)
        self.assertEqual(staff_res.data["unread_count"], 1)

        self.client.force_authenticate(self.user)
        with self.assertNumQueries(0):
            normal_res = self.client.get("/api/notifications/unread-count/")
        self.assertEqual(normal_res.status_code, 200)
        self.assertEqual(normal_res.data["unread_count"], 0)

    def test_backfill_pending_notifications_is_idempotent(self):
        staff = User.objects.create_user(
            "staff_backfill", "sb@example.com", PASSWORD, is_staff=True
        )
        # Create pre-existing pending and approved rows directly (bypassing create_submission).
        PriceSubmission.objects.create(
            category=self.category,
            item=self.item,
            location=self.location,
            user=self.user,
            price_riel=5500,
            price_date=date.today(),
            status=PriceSubmission.Status.PENDING,
        )
        PriceSubmission.objects.create(
            category=self.category,
            item=self.item,
            location=self.location,
            user=self.user,
            price_riel=5000,
            price_date=date.today(),
            status=PriceSubmission.Status.APPROVED,
        )

        out1 = StringIO()
        call_command("backfill_pending_notifications", stdout=out1)
        self.assertEqual(Notification.objects.filter(recipient=self.mod).count(), 1)
        self.assertEqual(Notification.objects.filter(recipient=staff).count(), 1)
        self.assertEqual(Notification.objects.filter(recipient=self.user).count(), 0)

        # Running the backfill a second time creates zero duplicates.
        out2 = StringIO()
        call_command("backfill_pending_notifications", stdout=out2)
        self.assertEqual(Notification.objects.filter(recipient=self.mod).count(), 1)
        self.assertEqual(Notification.objects.filter(recipient=staff).count(), 1)
        self.assertIn("created 0 notification(s)", out2.getvalue())

    def test_approve_and_reject_reduce_badge_and_mark_all_staff_read(self):
        other_staff = User.objects.create_user(
            "staff_two", "s2@example.com", PASSWORD, is_staff=True
        )
        sub_a = create_submission(
            user=self.user,
            price_riel=5000,
            price_date=date.today(),
            category=self.category,
            item=self.item,
            location=self.location,
        )
        sub_b = create_submission(
            user=self.other,
            price_riel=5500,
            price_date=date.today(),
            category=self.category,
            item=self.item,
            location=self.location,
        )

        # Both staff members have 2 unread pending notifications and badge "2".
        self.client.force_authenticate(other_staff)
        res_start = self.client.get("/api/notifications/unread-count/")
        self.assertEqual(res_start.data, {"unread_count": 2, "badge": "2"})
        self.assertEqual(Notification.objects.filter(recipient=other_staff, is_read=False).count(), 2)

        # Approving sub_a marks its notification read for ALL staff and reduces badge to "1".
        review_submission(sub_a.pk, self.mod, PriceSubmission.Status.APPROVED)
        self.assertEqual(
            Notification.objects.filter(
                metadata__submission_id=sub_a.pk,
                kind__in=(Notification.Kind.SUBMISSION_PENDING, Notification.Kind.SUBMISSION_FLAGGED),
                is_read=False,
            ).count(),
            0,
        )
        self.assertEqual(Notification.objects.filter(recipient=other_staff, is_read=False).count(), 1)
        res_after_approve = self.client.get("/api/notifications/unread-count/")
        self.assertEqual(res_after_approve.data, {"unread_count": 1, "badge": "1"})

        # Rejecting sub_b marks its notification read for ALL staff and hides badge at 0.
        review_submission(sub_b.pk, self.mod, PriceSubmission.Status.REJECTED, reason="Duplicate")
        self.assertEqual(Notification.objects.filter(recipient=other_staff, is_read=False).count(), 0)
        res_after_reject = self.client.get("/api/notifications/unread-count/")
        self.assertEqual(res_after_reject.data, {"unread_count": 0, "badge": ""})

    def test_badge_caps_at_9_plus_for_10_or_more_pending(self):
        today = date.today()
        PriceSubmission.objects.bulk_create([
            PriceSubmission(
                category=self.category,
                item=self.item,
                location=self.location,
                user=self.user,
                price_riel=4000 + i * 100,
                price_date=today,
                status=PriceSubmission.Status.PENDING,
            )
            for i in range(10)
        ])

        self.client.force_authenticate(self.mod)
        with self.assertNumQueries(1):
            res = self.client.get("/api/notifications/unread-count/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["unread_count"], 10)
        self.assertEqual(res.data["badge"], "9+")

    def test_cleanup_stale_notifications_marks_reviewed_and_is_idempotent(self):
        pending_sub = PriceSubmission.objects.create(
            category=self.category,
            item=self.item,
            location=self.location,
            user=self.user,
            price_riel=5000,
            price_date=date.today(),
            status=PriceSubmission.Status.PENDING,
        )
        approved_sub = PriceSubmission.objects.create(
            category=self.category,
            item=self.item,
            location=self.location,
            user=self.user,
            price_riel=6000,
            price_date=date.today(),
            status=PriceSubmission.Status.APPROVED,
        )
        Notification.objects.create(
            recipient=self.mod,
            kind=Notification.Kind.SUBMISSION_PENDING,
            title="New price submission",
            metadata={"submission_id": pending_sub.pk},
            is_read=False,
        )
        stale = Notification.objects.create(
            recipient=self.mod,
            kind=Notification.Kind.SUBMISSION_PENDING,
            title="New price submission",
            metadata={"submission_id": approved_sub.pk},
            is_read=False,
        )

        out1 = StringIO()
        call_command("cleanup_stale_notifications", stdout=out1)
        stale.refresh_from_db()
        self.assertTrue(stale.is_read)
        self.assertEqual(Notification.objects.filter(recipient=self.mod, is_read=False).count(), 1)
        self.assertIn("marked 1 stale notification(s)", out1.getvalue())

        # Safe to run twice.
        out2 = StringIO()
        call_command("cleanup_stale_notifications", stdout=out2)
        self.assertIn("marked 0 stale notification(s)", out2.getvalue())


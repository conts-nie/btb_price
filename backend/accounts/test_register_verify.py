from datetime import timedelta
from io import StringIO

from django.contrib.admin.sites import AdminSite
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password
from django.core.cache import cache
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.test import RequestFactory, override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from .admin import PhoneVerificationAdmin
from .models import PhoneVerification
from .testing import register_verified, simulate_telegram_verification

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


@override_settings(
    TELEGRAM_BOT_TOKEN="123:test",
    TELEGRAM_BOT_USERNAME="btb_test_bot",
    DEBUG=False,
    TELEGRAM_DEV_MODE=False,
)
class RegisterVerificationTests(APITestCase):
    def setUp(self):
        cache.clear()

    def start(self, client=None, **extra):
        target = client or self.client
        payload = {
            "username": "sokha",
            "phone": "012 345 678",
            "email": "sokha@example.com",
            "language": "km",
            "password": PASSWORD,
        }
        payload.update(extra)
        return target.post("/api/auth/register/start/", payload, format="json")

    def test_start_creates_no_user_and_hashes_password_in_session(self):
        res = self.start()
        self.assertEqual(res.status_code, 201)
        self.assertEqual(User.objects.count(), 0)

        verifications = PhoneVerification.objects.all()
        self.assertEqual(verifications.count(), 1)
        v = verifications.first()
        self.assertIsNone(v.user)
        self.assertEqual(v.purpose, PhoneVerification.Purpose.REGISTER)
        self.assertEqual(v.phone, "+85512345678")

        self.assertEqual(res.data["step"], "verify")
        self.assertEqual(res.data["pending_phone"], "+85512345678")
        self.assertTrue(res.data["bot_ready"])
        self.assertEqual(res.data["bot_link"], f"https://t.me/btb_test_bot?start={v.token}")
        self.assertFalse(res.data["code_sent"])
        self.assertIsNotNone(res.data["expires_at"])

        pending = self.client.session.get("pending_registration")
        self.assertIsNotNone(pending)
        self.assertNotIn("password", pending)
        self.assertNotEqual(pending["password_hash"], PASSWORD)
        self.assertTrue(check_password(PASSWORD, pending["password_hash"]))

    def test_start_validation_errors_create_no_user_or_verification(self):
        User.objects.create_user(
            "existing_user",
            email="taken@example.com",
            password=PASSWORD,
            phone="+85512999888",
            phone_verified=True,
        )

        cases = [
            {"username": "bad/name"},
            {"username": "EXISTING_USER"},
            {"username": "12345678"},
            {"phone": "abc"},
            {"phone": ""},
            {"phone": "012999888"},
            {"email": "TAKEN@example.com"},
            {"password": "123"},
            {"language": "fr"},
        ]
        for overrides in cases:
            cache.clear()
            with self.subTest(overrides=overrides):
                res = self.start(**overrides)
                self.assertEqual(res.status_code, 400)

        self.assertEqual(User.objects.count(), 1)
        self.assertEqual(PhoneVerification.objects.count(), 0)

    def test_wrong_code_increments_attempts_and_locks_after_five(self):
        res = self.start()
        self.assertEqual(res.status_code, 201)
        v = PhoneVerification.objects.get()
        code, _ = simulate_telegram_verification(v, telegram_user_id=501, dev=False)
        wrong = "000000" if code != "000000" else "111111"

        for expected_attempts in range(1, 6):
            cache.clear()
            bad = self.client.post("/api/auth/register/confirm/", {"code": wrong}, format="json")
            self.assertEqual(bad.status_code, 400)
            v.refresh_from_db()
            self.assertEqual(v.attempts, expected_attempts)
            self.assertEqual(User.objects.count(), 0)

        # Even with the right code, attempt 6 is rejected with 429.
        cache.clear()
        locked = self.client.post("/api/auth/register/confirm/", {"code": code}, format="json")
        self.assertEqual(locked.status_code, 429)
        self.assertEqual(User.objects.count(), 0)

    def test_expired_code_is_rejected_and_creates_no_user(self):
        res = self.start()
        self.assertEqual(res.status_code, 201)
        v = PhoneVerification.objects.get()
        code, _ = simulate_telegram_verification(v, telegram_user_id=502, dev=False)

        v.expires_at = timezone.now() - timedelta(seconds=5)
        v.save(update_fields=["expires_at"])

        expired = self.client.post("/api/auth/register/confirm/", {"code": code}, format="json")
        self.assertEqual(expired.status_code, 400)
        self.assertEqual(User.objects.count(), 0)

        # Status also reports details after expiry.
        status_res = self.client.get("/api/auth/register/status/")
        self.assertEqual(status_res.status_code, 200)
        self.assertEqual(status_res.data, {"step": "details"})

    def test_different_session_cannot_confirm_another_sessions_verification(self):
        res = self.start()
        self.assertEqual(res.status_code, 201)
        v = PhoneVerification.objects.get()
        code, _ = simulate_telegram_verification(v, telegram_user_id=503, dev=False)

        other_client = APIClient()
        other_res = other_client.post("/api/auth/register/confirm/", {"code": code}, format="json")
        self.assertEqual(other_res.status_code, 400)
        self.assertEqual(User.objects.count(), 0)

        # Even if client B starts their own registration, client A's code fails for client B.
        b_start = self.start(client=other_client, username="dara", phone="011223344", email="")
        self.assertEqual(b_start.status_code, 201)
        v_b = PhoneVerification.objects.exclude(pk=v.pk).get()
        simulate_telegram_verification(v_b, telegram_user_id=504, dev=False)
        cross_res = other_client.post("/api/auth/register/confirm/", {"code": code}, format="json")
        self.assertEqual(cross_res.status_code, 400)
        self.assertEqual(User.objects.count(), 0)

    def test_successful_confirm_creates_verified_contributor_and_logs_in(self):
        res = self.start(role="admin", is_superuser=True, language="km")
        self.assertEqual(res.status_code, 201)
        v = PhoneVerification.objects.get()
        code, _ = simulate_telegram_verification(v, telegram_user_id=55501, dev=False)

        confirm = self.client.post("/api/auth/register/confirm/", {"code": code}, format="json")
        self.assertEqual(confirm.status_code, 201)
        self.assertIn("csrfToken", confirm.data)
        self.assertEqual(User.objects.count(), 1)

        user = User.objects.get(username="sokha")
        self.assertTrue(user.phone_verified)
        self.assertEqual(user.phone, "+85512345678")
        self.assertEqual(user.telegram_user_id, 55501)
        self.assertEqual(user.role, User.Role.CONTRIBUTOR)
        self.assertFalse(user.is_superuser)
        self.assertEqual(user.language, "km")

        # Verification row is linked and consumed; session pending key is cleared.
        v.refresh_from_db()
        self.assertEqual(v.user_id, user.pk)
        self.assertIsNotNone(v.used_at)
        self.assertNotIn("pending_registration", self.client.session)

        # Authenticated session works immediately.
        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.data["username"], "sokha")
        self.assertTrue(me.data["phone_verified"])

        # Password works for subsequent login.
        self.client.cookies.clear()
        login = self.client.post(
            "/api/auth/login/", {"username": "012345678", "password": PASSWORD}, format="json"
        )
        self.assertEqual(login.status_code, 200)
        self.assertEqual(login.data["user"]["id"], user.pk)

    def test_race_username_or_phone_taken_between_start_and_confirm(self):
        # Case 1: username taken before confirm.
        self.assertEqual(self.start(username="racer", phone="012111222", email="").status_code, 201)
        v1 = PhoneVerification.objects.get()
        code1, _ = simulate_telegram_verification(v1, telegram_user_id=601, dev=False)
        User.objects.create_user("RACER", password=PASSWORD, phone="+85512999111", phone_verified=True)

        confirm1 = self.client.post("/api/auth/register/confirm/", {"code": code1}, format="json")
        self.assertEqual(confirm1.status_code, 400)
        self.assertIn("username", confirm1.data["detail"].lower())
        self.assertEqual(User.objects.count(), 1)

        # Case 2: phone verified by another user before confirm.
        cache.clear()
        client2 = APIClient()
        self.assertEqual(
            self.start(client=client2, username="racer2", phone="012333444", email="").status_code, 201
        )
        v2 = PhoneVerification.objects.filter(phone="+85512333444").get()
        code2, _ = simulate_telegram_verification(v2, telegram_user_id=602, dev=False)
        User.objects.create_user("other_owner", password=PASSWORD, phone="+85512333444", phone_verified=True)

        confirm2 = client2.post("/api/auth/register/confirm/", {"code": code2}, format="json")
        self.assertEqual(confirm2.status_code, 400)
        self.assertIn("already linked", confirm2.data["detail"].lower())
        self.assertEqual(User.objects.filter(username="racer2").count(), 0)

    def test_telegram_account_already_linked_to_verified_user_is_rejected_outside_dev_mode(self):
        User.objects.create_user(
            "dara",
            password=PASSWORD,
            phone="+85512999000",
            phone_verified=True,
            telegram_user_id=77701,
        )
        self.assertEqual(self.start(username="sokha", phone="012345678", email="").status_code, 201)
        v = PhoneVerification.objects.get()
        code, _ = simulate_telegram_verification(v, telegram_user_id=77701, dev=False)

        confirm = self.client.post("/api/auth/register/confirm/", {"code": code}, format="json")
        self.assertEqual(confirm.status_code, 400)
        self.assertIn("already linked", confirm.data["detail"].lower())
        self.assertEqual(User.objects.filter(username="sokha").count(), 0)

        # In dev mode, the same Telegram test account can verify multiple registrations.
        cache.clear()
        dev_res = register_verified(
            APIClient(),
            username="dev_tester",
            phone="012777888",
            email="",
            password=PASSWORD,
            telegram_user_id=77701,
            dev=True,
        )
        self.assertEqual(dev_res.status_code, 201)
        dev_user = User.objects.get(username="dev_tester")
        self.assertTrue(dev_user.phone_verified)
        self.assertIsNone(dev_user.telegram_user_id)

    def test_rate_limits_per_phone_and_per_ip_return_429(self):
        # 5 starts per phone within 1 hour succeed; 6th returns 429.
        for i in range(5):
            cache.clear()
            res = self.start(username=f"user{i}", phone="012555666", email="")
            self.assertEqual(res.status_code, 201)
        cache.clear()
        sixth = self.start(username="user5", phone="012555666", email="")
        self.assertEqual(sixth.status_code, 429)

        # 10 starts per IP within 1 hour (using distinct phones from a fresh IP); 11th returns 429.
        ip_client = APIClient()
        for i in range(10):
            cache.clear()
            res = ip_client.post(
                "/api/auth/register/start/",
                {
                    "username": f"ipuser{i}",
                    "phone": f"01280000{i}",
                    "password": PASSWORD,
                },
                format="json",
                REMOTE_ADDR="198.51.100.42",
            )
            self.assertEqual(res.status_code, 201)
        cache.clear()
        eleventh = ip_client.post(
            "/api/auth/register/start/",
            {"username": "ipuser10", "phone": "012800010", "password": PASSWORD},
            format="json",
            REMOTE_ADDR="198.51.100.42",
        )
        self.assertEqual(eleventh.status_code, 429)

    def test_old_register_endpoint_creates_no_user(self):
        res = self.client.post(
            "/api/auth/register/",
            {"username": "sokha", "phone": "012345678", "password": PASSWORD},
            format="json",
        )
        self.assertEqual(res.status_code, 410)
        self.assertIn("/api/auth/register/start/", res.data["detail"])
        self.assertEqual(User.objects.count(), 0)

    def test_register_status_and_cancel_flow(self):
        # No session yet -> step details.
        empty = self.client.get("/api/auth/register/status/")
        self.assertEqual(empty.status_code, 200)
        self.assertEqual(empty.data, {"step": "details"})

        # After start -> step verify, code_sent=False, no sensitive session fields leaked.
        self.assertEqual(self.start().status_code, 201)
        before_bot = self.client.get("/api/auth/register/status/")
        self.assertEqual(before_bot.status_code, 200)
        self.assertEqual(before_bot.data["step"], "verify")
        self.assertFalse(before_bot.data["code_sent"])
        self.assertEqual(before_bot.data["pending_phone"], "+85512345678")
        for forbidden in ("password", "password_hash", "username", "email"):
            self.assertNotIn(forbidden, before_bot.data)

        # After bot issues code -> code_sent=True.
        v = PhoneVerification.objects.get()
        simulate_telegram_verification(v, telegram_user_id=808, dev=False)
        after_bot = self.client.get("/api/auth/register/status/")
        self.assertEqual(after_bot.status_code, 200)
        self.assertEqual(after_bot.data["step"], "verify")
        self.assertTrue(after_bot.data["code_sent"])

        # Cancel expires verification and clears session.
        cancel = self.client.post("/api/auth/register/cancel/")
        self.assertEqual(cancel.status_code, 204)
        self.assertNotIn("pending_registration", self.client.session)
        v.refresh_from_db()
        self.assertLessEqual(v.expires_at, timezone.now())

        after_cancel = self.client.get("/api/auth/register/status/")
        self.assertEqual(after_cancel.data, {"step": "details"})

    def test_restarting_replaces_previous_pending_registration(self):
        self.assertEqual(self.start(phone="012100100").status_code, 201)
        first = PhoneVerification.objects.get()
        self.assertEqual(self.start(phone="012200200").status_code, 201)
        first.refresh_from_db()
        self.assertLessEqual(first.expires_at, timezone.now())
        status_res = self.client.get("/api/auth/register/status/")
        self.assertEqual(status_res.data["pending_phone"], "+85512200200")

    def test_csrf_is_enforced_on_registration_posts(self):
        csrf_client = APIClient(enforce_csrf_checks=True)
        blocked = csrf_client.post(
            "/api/auth/register/start/",
            {"username": "sokha", "phone": "012345678", "password": PASSWORD},
            format="json",
        )
        self.assertEqual(blocked.status_code, 403)

        csrf_res = csrf_client.get("/api/auth/csrf/")
        token = csrf_res.cookies["csrftoken"].value
        ok_start = csrf_client.post(
            "/api/auth/register/start/",
            {"username": "sokha", "phone": "012345678", "password": PASSWORD},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(ok_start.status_code, 201)
        self.assertEqual(csrf_client.post("/api/auth/register/cancel/").status_code, 403)
        self.assertEqual(
            csrf_client.post("/api/auth/register/cancel/", HTTP_X_CSRFTOKEN=token).status_code, 204
        )

    def test_check_constraint_requires_user_for_change_purpose(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                PhoneVerification.objects.create(
                    user=None,
                    purpose=PhoneVerification.Purpose.CHANGE,
                    phone="+85512345678",
                    expires_at=timezone.now() + timedelta(minutes=10),
                )

    def test_phone_verification_admin_is_readonly_and_hides_code_hash(self):
        model_admin = PhoneVerificationAdmin(PhoneVerification, AdminSite())
        req = RequestFactory().get("/admin/accounts/phoneverification/")
        req.user = User.objects.create_superuser("admin_boss", "boss@example.com", PASSWORD)
        self.assertFalse(model_admin.has_add_permission(req))
        self.assertFalse(model_admin.has_change_permission(req))
        self.assertNotIn("code_hash", model_admin.get_fields(req))

    def test_cleanup_phone_verifications_command_deletes_only_old_expired_registers(self):
        now = timezone.now()
        old_expired = PhoneVerification.objects.create(
            user=None,
            purpose=PhoneVerification.Purpose.REGISTER,
            phone="+85512100001",
            expires_at=now - timedelta(days=8),
        )
        PhoneVerification.objects.filter(pk=old_expired.pk).update(created_at=now - timedelta(days=8))

        recent_expired = PhoneVerification.objects.create(
            user=None,
            purpose=PhoneVerification.Purpose.REGISTER,
            phone="+85512100002",
            expires_at=now - timedelta(days=2),
        )
        PhoneVerification.objects.filter(pk=recent_expired.pk).update(created_at=now - timedelta(days=2))

        active_reg = PhoneVerification.objects.create(
            user=None,
            purpose=PhoneVerification.Purpose.REGISTER,
            phone="+85512100003",
            expires_at=now + timedelta(minutes=10),
        )

        owner = User.objects.create_user("owner", password=PASSWORD, phone="+85512100004", phone_verified=True)
        old_attached = PhoneVerification.objects.create(
            user=owner,
            purpose=PhoneVerification.Purpose.REGISTER,
            phone="+85512100004",
            expires_at=now - timedelta(days=10),
            used_at=now - timedelta(days=10),
        )
        PhoneVerification.objects.filter(pk=old_attached.pk).update(created_at=now - timedelta(days=10))

        out = StringIO()
        call_command("cleanup_phone_verifications", stdout=out)

        self.assertFalse(PhoneVerification.objects.filter(pk=old_expired.pk).exists())
        self.assertTrue(PhoneVerification.objects.filter(pk=recent_expired.pk).exists())
        self.assertTrue(PhoneVerification.objects.filter(pk=active_reg.pk).exists())
        self.assertTrue(PhoneVerification.objects.filter(pk=old_attached.pk).exists())

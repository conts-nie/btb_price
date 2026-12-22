import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connections
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit
from .models import PhoneVerification
from .telegram_bot import handle_update
from .testing import register_verified
from .verification import (
    MAX_STARTS_PER_HOUR,
    confirm_code,
    issue_code,
    normalize_phone,
    start_verification,
)

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


class NormalizePhoneTests(TestCase):
    def test_common_cambodian_formats(self):
        for raw in ("012 345 678", "+855 12 345 678", "0085512345678", "85512345678", "(012) 345-678"):
            self.assertEqual(normalize_phone(raw), "+85512345678", raw)

    def test_other_countries_keep_their_prefix(self):
        self.assertEqual(normalize_phone("+1 415 555 2671"), "+14155552671")

    def test_bad_numbers_are_refused(self):
        for raw in ("", "abc", "12", "+855 1", "012 3", "0" * 12, "+0123456789"):
            with self.assertRaises(ValueError, msg=raw):
                normalize_phone(raw)


class BotFlowTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sokha", password=PASSWORD, phone="+85512345678")
        self.verification = start_verification(self.user)
        self.sent = []

    def send(self, chat_id, text, reply_markup=None):
        self.sent.append({"chat_id": chat_id, "text": text, "markup": reply_markup})

    def message(self, sender=111, chat_type="private", **fields):
        return {
            "update_id": 1,
            "message": {"chat": {"id": sender, "type": chat_type}, "from": {"id": sender}, **fields},
        }

    def start(self, sender=111, token=None):
        token = self.verification.token if token is None else token
        handle_update(self.message(sender, text=f"/start {token}"), send=self.send)

    def share(self, sender=111, phone="85512345678", contact_user=None):
        contact = {"phone_number": phone, "user_id": sender if contact_user is None else contact_user}
        handle_update(self.message(sender, contact=contact), send=self.send)

    def code_sent(self):
        match = re.search(r"\b(\d{6})\b", self.sent[-1]["text"])
        return match.group(1) if match else None

    def test_start_asks_for_the_phone_number(self):
        self.start()
        self.assertTrue(self.sent[-1]["markup"]["keyboard"][0][0]["request_contact"])
        self.verification.refresh_from_db()
        self.assertEqual(self.verification.telegram_user_id, 111)

    def test_invalid_or_expired_link(self):
        self.start(token="nope")
        self.assertIn("not valid", self.sent[-1]["text"])
        self.verification.expires_at = timezone.now() - timedelta(minutes=1)
        self.verification.save()
        self.start()
        self.assertIn("not valid", self.sent[-1]["text"])

    def test_matching_contact_gets_a_code(self):
        self.start()
        self.share()
        self.assertEqual(len(self.code_sent()), 6)
        self.verification.refresh_from_db()
        self.assertTrue(self.verification.code_hash)

    def test_someone_elses_contact_is_refused(self):
        self.start()
        self.share(contact_user=222)
        self.assertIsNone(self.code_sent())
        self.verification.refresh_from_db()
        self.assertEqual(self.verification.code_hash, "")

    def test_a_different_number_is_refused(self):
        self.start()
        self.share(phone="85598765432")
        self.assertIsNone(self.code_sent())
        self.assertIn("678", self.sent[-1]["text"])

    def test_link_cannot_be_taken_over_by_another_telegram_account(self):
        self.start(sender=111)
        self.start(sender=222)
        self.assertIn("another Telegram account", self.sent[-1]["text"])
        self.verification.refresh_from_db()
        self.assertEqual(self.verification.telegram_user_id, 111)

    def test_group_chats_are_ignored(self):
        handle_update(self.message(111, chat_type="group", text="/start x"), send=self.send)
        self.assertEqual(self.sent, [])

    def test_contact_without_a_pending_verification(self):
        self.share(sender=333)
        self.assertIn("pending verification", self.sent[-1]["text"])


class ConfirmCodeTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sokha", password=PASSWORD, phone="+85512345678")
        self.verification = start_verification(self.user)
        self.verification.telegram_user_id = 111
        self.verification.save()
        self.code = issue_code(self.verification)
        self.wrong = "000000" if self.code != "000000" else "111111"

    def test_right_code_verifies_the_user(self):
        self.assertEqual(confirm_code(self.verification, self.code), (True, ""))
        self.user.refresh_from_db()
        self.assertTrue(self.user.phone_verified)
        self.assertEqual(self.user.telegram_user_id, 111)
        self.verification.refresh_from_db()
        self.assertIsNotNone(self.verification.used_at)

    def test_wrong_code_is_refused(self):
        ok, message = confirm_code(self.verification, self.wrong)
        self.assertFalse(ok)
        self.assertIn("not right", message)
        self.user.refresh_from_db()
        self.assertFalse(self.user.phone_verified)

    def test_locked_after_five_wrong_attempts(self):
        for _ in range(5):
            confirm_code(self.verification, self.wrong)
        ok, message = confirm_code(self.verification, self.code)
        self.assertFalse(ok)
        self.assertIn("Too many", message)

    def test_expired_code_is_refused(self):
        self.verification.expires_at = timezone.now() - timedelta(minutes=1)
        self.verification.save()
        ok, message = confirm_code(self.verification, self.code)
        self.assertFalse(ok)
        self.assertIn("expired", message)

    def test_a_code_works_only_once(self):
        self.assertTrue(confirm_code(self.verification, self.code)[0])
        self.assertFalse(confirm_code(self.verification, self.code)[0])

    def test_code_is_refused_before_the_telegram_step(self):
        fresh = start_verification(self.user)
        ok, message = confirm_code(fresh, "123456")
        self.assertFalse(ok)
        self.assertIn("Telegram", message)

    def test_number_already_verified_by_someone_else(self):
        User.objects.create_user("dara", password=PASSWORD, phone="+85512345678", phone_verified=True)
        ok, message = confirm_code(self.verification, self.code)
        self.assertFalse(ok)
        self.assertIn("already linked", message)
        self.user.refresh_from_db()
        self.assertFalse(self.user.phone_verified)

    def test_code_requests_are_limited_per_hour(self):
        for _ in range(4):
            start_verification(self.user)
        with self.assertRaises(ValueError):
            start_verification(self.user)


class ApiPhoneTests(APITestCase):
    def setUp(self):
        cache.clear()

    def register(self, **extra):
        data = {"username": "sokha", "phone": "012 345 678", "password": PASSWORD}
        data.update(extra)
        return register_verified(self.client, **data)

    def test_email_is_optional_and_phone_is_normalized(self):
        response = self.register()
        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username="sokha")
        self.assertEqual((user.phone, user.email, user.phone_verified), ("+85512345678", "", True))
        self.assertTrue(response.data["user"]["phone_verified"])

    def test_phone_is_required_and_validated(self):
        self.assertEqual(self.register(phone="").status_code, 400)
        self.assertEqual(self.register(phone="abc").status_code, 400)
        without_phone = {"username": "x", "password": PASSWORD}
        self.assertEqual(self.client.post("/api/auth/register/start/", without_phone, format="json").status_code, 400)

    def test_a_verified_phone_cannot_be_reused(self):
        User.objects.create_user("dara", password=PASSWORD, phone="+85512345678", phone_verified=True)
        self.assertEqual(self.register().status_code, 400)

    def test_user_cannot_change_phone_or_verified_flag_through_the_api(self):
        self.assertEqual(self.register().status_code, 201)
        response = self.client.patch(
            "/api/auth/me/", {"phone": "+85599999999", "phone_verified": False}, format="json"
        )
        self.assertEqual(response.status_code, 200)
        user = User.objects.get(username="sokha")
        self.assertEqual(user.phone, "+85512345678")
        self.assertTrue(user.phone_verified)

    def test_unverified_user_cannot_submit_but_verified_user_can(self):
        legacy = User.objects.create_user(
            "legacy_sokha", password=PASSWORD, phone="+85512345678", phone_verified=False
        )
        self.client.force_authenticate(legacy)
        item = Item.objects.create(
            category=Category.objects.create(name_en="Food"),
            unit=Unit.objects.create(name_en="plate"),
            name_en="Fried rice",
        )
        location = Location.objects.create(area=Area.objects.create(name="City"), name="Old Market")
        payload = {
            "item": item.id, "location": location.id, "price": "6000",
            "price_date": timezone.localdate().isoformat(),
        }
        self.assertEqual(self.client.post("/api/prices/submit/", payload, format="json").status_code, 403)
        User.objects.filter(pk=legacy.pk).update(phone_verified=True)
        legacy.refresh_from_db()
        self.client.force_authenticate(legacy)
        self.assertEqual(self.client.post("/api/prices/submit/", payload, format="json").status_code, 201)
class DevModeTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sokha", password=PASSWORD, phone="+85512000001")
        self.verification = start_verification(self.user)
        self.sent = []

    def send(self, chat_id, text, reply_markup=None):
        self.sent.append(text)

    def start(self, verification=None, sender=111):
        verification = verification or self.verification
        update = {"update_id": 1, "message": {
            "chat": {"id": sender, "type": "private"}, "from": {"id": sender},
            "text": f"/start {verification.token}",
        }}
        handle_update(update, send=self.send)

    def code_sent(self):
        match = re.search(r"\b(\d{6})\b", self.sent[-1])
        return match.group(1) if match else None

    @override_settings(DEBUG=True, TELEGRAM_DEV_MODE=True)
    def test_start_sends_a_code_without_checking_the_number(self):
        self.start()
        code = self.code_sent()
        self.assertEqual(len(code), 6)
        self.verification.refresh_from_db()
        self.assertTrue(confirm_code(self.verification, code)[0])
        self.user.refresh_from_db()
        self.assertTrue(self.user.phone_verified)
        self.assertIsNone(self.user.telegram_user_id)

    @override_settings(DEBUG=True, TELEGRAM_DEV_MODE=True)
    def test_one_telegram_account_can_verify_several_test_users(self):
        second = User.objects.create_user("dara", password=PASSWORD, phone="+85512000002")
        second_verification = start_verification(second)
        for verification in (self.verification, second_verification):
            self.start(verification)
            verification.refresh_from_db()
            self.assertTrue(confirm_code(verification, self.code_sent())[0])
        self.assertEqual(User.objects.filter(phone_verified=True).count(), 2)

    @override_settings(DEBUG=True, TELEGRAM_DEV_MODE=True)
    def test_a_verified_phone_number_still_cannot_be_reused(self):
        User.objects.create_user("dara", password=PASSWORD, phone="+85512000001", phone_verified=True)
        self.start()
        self.verification.refresh_from_db()
        ok, message = confirm_code(self.verification, self.code_sent())
        self.assertFalse(ok)
        self.assertIn("already linked", message)

    def test_test_mode_is_ignored_when_debug_is_off(self):
        with override_settings(DEBUG=False, TELEGRAM_DEV_MODE=True):
            self.start()
        self.assertIsNone(self.code_sent())
        self.assertIn("share", self.sent[-1])


class PhoneVerificationConcurrencyTests(TransactionTestCase):
    def test_concurrent_start_verification_enforces_hourly_limit(self):
        user = User.objects.create_user("race_start", password=PASSWORD, phone="+85512000111")
        workers = 8
        barrier = Barrier(workers)

        def worker():
            try:
                barrier.wait(timeout=5)
                start_verification(user)
                return "ok"
            except ValueError:
                return "limited"
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=workers) as pool:
            results = list(pool.map(lambda _: worker(), range(workers)))

        self.assertEqual(results.count("ok"), MAX_STARTS_PER_HOUR)
        self.assertEqual(results.count("limited"), workers - MAX_STARTS_PER_HOUR)
        self.assertEqual(PhoneVerification.objects.filter(user=user).count(), MAX_STARTS_PER_HOUR)
        active_count = PhoneVerification.objects.filter(
            user=user, used_at__isnull=True, expires_at__gt=timezone.now()
        ).count()
        self.assertEqual(active_count, 1)

    def test_concurrent_confirm_code_enforces_attempt_limit_without_lost_updates(self):
        user = User.objects.create_user("race_confirm", password=PASSWORD, phone="+85512000222")
        verification = start_verification(user)
        verification.telegram_user_id = 777
        verification.save(update_fields=["telegram_user_id"])
        code = issue_code(verification)
        wrong = "000000" if code != "000000" else "111111"

        workers = 8
        barrier = Barrier(workers)

        def worker():
            try:
                fresh = PhoneVerification.objects.get(pk=verification.pk)
                barrier.wait(timeout=5)
                return confirm_code(fresh, wrong)
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=workers) as pool:
            results = list(pool.map(lambda _: worker(), range(workers)))

        verification.refresh_from_db()
        self.assertEqual(verification.attempts, 5)
        wrong_messages = [msg for ok, msg in results if not ok and "not right" in msg]
        locked_messages = [msg for ok, msg in results if not ok and "Too many" in msg]
        self.assertEqual(len(wrong_messages), 5)
        self.assertEqual(len(locked_messages), workers - 5)

        # Even the right code must now be rejected after 5 failed attempts.
        ok, message = confirm_code(verification, code)
        self.assertFalse(ok)
        self.assertIn("Too many", message)
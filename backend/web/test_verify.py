from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone

from accounts.models import PhoneVerification
from accounts.verification import issue_code

User = get_user_model()
PASSWORD = "Str0ng-pass-123"
BOT = {"TELEGRAM_BOT_TOKEN": "123:abc", "TELEGRAM_BOT_USERNAME": "TestPriceBot"}


@override_settings(**BOT)
@override_settings(LANGUAGE_CODE="en")
class VerifyPhonePageTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sokha", password=PASSWORD)
        self.client.force_login(self.user)

    def start(self, phone="012 345 678"):
        return self.client.post("/verify-phone/", {"action": "start", "phone": phone})

    def started_verification(self):
        self.start()
        verification = PhoneVerification.objects.get()
        verification.telegram_user_id = 111
        verification.save()
        return verification

    def test_login_is_required(self):
        self.client.logout()
        response = self.client.get("/verify-phone/")
        self.assertRedirects(response, "/login/?next=/verify-phone/", fetch_redirect_response=False)

    def test_start_saves_the_number_and_shows_the_telegram_link(self):
        self.assertRedirects(self.start(), "/verify-phone/", fetch_redirect_response=False)
        self.user.refresh_from_db()
        self.assertEqual(self.user.phone, "+85512345678")
        token = PhoneVerification.objects.get().token
        response = self.client.get("/verify-phone/")
        self.assertContains(response, f"https://t.me/TestPriceBot?start={token}")

    def test_bad_and_taken_numbers_are_refused(self):
        self.assertEqual(self.start("abc").status_code, 200)
        User.objects.create_user("dara", password=PASSWORD, phone="+85512345678", phone_verified=True)
        self.assertContains(self.start("012 345 678"), "already linked")
        self.assertEqual(PhoneVerification.objects.count(), 0)

    def test_right_code_verifies_and_opens_the_submit_page(self):
        verification = self.started_verification()
        code = issue_code(verification)
        response = self.client.post("/verify-phone/", {"action": "code", "code": code})
        self.assertRedirects(response, "/submit/", fetch_redirect_response=False)
        self.user.refresh_from_db()
        self.assertTrue(self.user.phone_verified)

    def test_wrong_code_shows_a_message(self):
        verification = self.started_verification()
        code = issue_code(verification)
        wrong = "000000" if code != "000000" else "111111"
        response = self.client.post("/verify-phone/", {"action": "code", "code": wrong})
        self.assertContains(response, "not right")
        self.user.refresh_from_db()
        self.assertFalse(self.user.phone_verified)

    def test_code_before_the_telegram_step_explains_what_to_do(self):
        self.start()
        response = self.client.post("/verify-phone/", {"action": "code", "code": "123456"})
        self.assertContains(response, "Telegram")

    def test_already_verified_user_is_sent_home(self):
        User.objects.filter(pk=self.user.pk).update(phone_verified=True)
        self.assertRedirects(self.client.get("/verify-phone/"), "/", fetch_redirect_response=False)

    def test_starting_again_closes_the_old_verification(self):
        self.start("012 345 678")
        self.start("012 999 888")
        open_ones = PhoneVerification.objects.filter(used_at__isnull=True, expires_at__gt=timezone.now())
        self.assertEqual(open_ones.count(), 1)
        self.assertEqual(open_ones.get().phone, "+85512999888")

    def test_code_requests_are_limited(self):
        for _ in range(5):
            self.assertEqual(self.start().status_code, 302)
        self.assertContains(self.start(), "Too many attempts")

    def test_warning_when_the_bot_is_not_configured(self):
        with override_settings(TELEGRAM_BOT_TOKEN="", TELEGRAM_BOT_USERNAME=""):
            self.assertContains(self.client.get("/verify-phone/"), "not set up")


class SubmitGateTests(TestCase):
    def test_unverified_user_is_sent_to_verification(self):
        user = User.objects.create_user("sokha", password=PASSWORD)
        self.client.force_login(user)
        self.assertRedirects(self.client.get("/submit/"), "/verify-phone/", fetch_redirect_response=False)

    def test_verified_user_sees_the_form(self):
        user = User.objects.create_user("sokha", password=PASSWORD, phone_verified=True)
        self.client.force_login(user)
        self.assertEqual(self.client.get("/submit/").status_code, 200)

    def test_moderator_does_not_need_a_phone(self):
        boss = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        self.client.force_login(boss)
        self.assertEqual(self.client.get("/submit/").status_code, 200)


@override_settings(LANGUAGE_CODE="en")
class AccountPageTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sokha", password=PASSWORD)
        self.client.force_login(self.user)

    def test_login_is_required(self):
        self.client.logout()
        self.assertRedirects(self.client.get("/account/"), "/login/?next=/account/", fetch_redirect_response=False)

    def test_email_can_be_added_and_cleared(self):
        self.client.post("/account/", {"email": "sokha@example.com"})
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "sokha@example.com")
        self.client.post("/account/", {"email": ""})
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "")

    def test_duplicate_email_is_refused(self):
        User.objects.create_user("dara", "dara@example.com", PASSWORD)
        response = self.client.post("/account/", {"email": "DARA@example.com"})
        self.assertContains(response, "already registered")

    def test_page_shows_the_phone_status(self):
        self.assertContains(self.client.get("/account/"), "Not verified")
        User.objects.filter(pk=self.user.pk).update(phone="+85512345678", phone_verified=True)
        self.assertContains(self.client.get("/account/"), "Verified")
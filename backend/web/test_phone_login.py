from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from accounts.models import User

from .forms import RegisterForm

PASSWORD = "Str0ng-pass-123"
OTHER_PASSWORD = "Another-pass-456"


@override_settings(LANGUAGE_CODE="en")
class PhoneLoginTests(TestCase):
    def setUp(self):
        cache.clear()
        self.url = reverse("login")
        self.user = User.objects.create_user(
            username="phone_user", password=PASSWORD, phone="+85512345678", phone_verified=True
        )

    def test_login_page_asks_for_a_phone_number(self):
        response = self.client.get(self.url)
        self.assertContains(response, "Welcome back")
        self.assertContains(response, "Phone number")

    def test_login_works_with_different_phone_formats(self):
        for typed in ("012345678", "012 345 678", "+85512345678"):
            with self.subTest(typed=typed):
                client = Client()
                response = client.post(self.url, {"username": typed, "password": PASSWORD})
                self.assertEqual(response.status_code, 302)
                self.assertEqual(client.session["_auth_user_id"], str(self.user.pk))

    def test_wrong_password_is_refused(self):
        response = self.client.post(self.url, {"username": "012345678", "password": "nope"})
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Wrong phone number or password")
        self.assertNotIn("_auth_user_id", self.client.session)

    def test_username_still_works_as_a_fallback(self):
        response = self.client.post(self.url, {"username": "phone_user", "password": PASSWORD})
        self.assertEqual(response.status_code, 302)
        self.assertEqual(self.client.session["_auth_user_id"], str(self.user.pk))

    def test_username_with_a_space_works_as_a_fallback(self):
        spaced = User.objects.create_user(username="Muri Fredd", password=PASSWORD)
        client = Client()
        response = client.post(self.url, {"username": "Muri Fredd", "password": PASSWORD})
        self.assertEqual(response.status_code, 302)
        self.assertEqual(client.session["_auth_user_id"], str(spaced.pk))

    def test_two_unverified_accounts_with_one_number_each_log_in_with_their_own_password(self):
        first = User.objects.create_user(username="share_one", password=PASSWORD, phone="+85598765432")
        second = User.objects.create_user(username="share_two", password=OTHER_PASSWORD, phone="+85598765432")
        client = Client()
        client.post(self.url, {"username": "098765432", "password": OTHER_PASSWORD})
        self.assertEqual(client.session["_auth_user_id"], str(second.pk))
        client = Client()
        client.post(self.url, {"username": "098765432", "password": PASSWORD})
        self.assertEqual(client.session["_auth_user_id"], str(first.pk))


class UsernameRuleTests(TestCase):
    def register_form(self, username):
        form = RegisterForm(data={
            "username": username,
            "phone": "012345678",
            "password1": PASSWORD,
            "password2": PASSWORD,
        })
        form.is_valid()
        return form

    def test_spaces_are_allowed(self):
        form = self.register_form("Muri Fredd")
        self.assertIsNone(form.errors.get("username"))
        self.assertEqual(form.cleaned_data["username"], "Muri Fredd")

    def test_extra_spaces_are_tidied(self):
        form = self.register_form("  muri    fredd  ")
        self.assertIsNone(form.errors.get("username"))
        self.assertEqual(form.cleaned_data["username"], "muri fredd")

    def test_a_username_with_no_letter_is_refused(self):
        errors = self.register_form("12345678").errors.get("username")
        self.assertIsNotNone(errors)
        self.assertIn("at least one letter", str(errors))

    def test_other_symbols_are_still_refused(self):
        self.assertIsNotNone(self.register_form("bad/name").errors.get("username"))

    def test_a_username_that_already_exists_is_refused_in_any_case(self):
        User.objects.create_user(username="Muri Fredd", password=PASSWORD)
        self.assertIsNotNone(self.register_form("muri fredd").errors.get("username"))
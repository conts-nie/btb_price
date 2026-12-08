from django.test import TestCase, override_settings
from django.urls import reverse

from accounts.models import User

PASSWORD = "Str0ng-pass-123"


@override_settings(LANGUAGE_CODE="en")
class VerifyPhonePageTests(TestCase):
    def test_anonymous_user_is_sent_to_login(self):
        response = self.client.get(reverse("verify_phone"))
        self.assertEqual(response.status_code, 302)
        self.assertIn("/login/", response["Location"])

    def test_unverified_user_sees_the_phone_step(self):
        user = User.objects.create_user(username="verify_user", password=PASSWORD)
        self.client.force_login(user)
        response = self.client.get(reverse("verify_phone"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Verify your phone number")
        self.assertContains(response, "Get my code")
        self.assertNotContains(response, 'id="otp"')

    def test_verified_user_is_sent_home(self):
        user = User.objects.create_user(
            username="verified_user",
            password=PASSWORD,
            phone="+85512345678",
            phone_verified=True,
        )
        self.client.force_login(user)
        response = self.client.get(reverse("verify_phone"))
        self.assertRedirects(response, reverse("home"))
from django.test import TestCase, override_settings
from django.urls import reverse


@override_settings(LANGUAGE_CODE="en")
class RegisterPageTests(TestCase):
    def test_page_loads_with_every_field(self):
        response = self.client.get(reverse("register"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Create your account")
        for name in ("username", "phone", "email", "password1", "password2"):
            self.assertContains(response, f'name="{name}"')

    def test_empty_form_shows_errors_and_stays_on_the_page(self):
        response = self.client.post(reverse("register"), {})
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "au-error")
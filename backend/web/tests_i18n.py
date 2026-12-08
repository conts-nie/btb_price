from django.conf import settings
from django.test import TestCase
from django.urls import reverse

from accounts.models import User

PASSWORD = "Str0ng-pass-123"


class DjangoI18nTests(TestCase):
    def setUp(self):
        self.moderator = User.objects.create_user(
            username="i18n_mod", password=PASSWORD, role=User.Role.ADMIN
        )

    def test_default_language_is_khmer_on_public_and_moderator_pages(self):
        home = self.client.get(reverse("home"))
        self.assertEqual(home.status_code, 200)
        self.assertContains(home, '<html lang="km">')
        self.assertContains(home, "ដឹងតម្លៃសមរម្យនៅបាត់ដំបង មុនពេលអ្នកទិញ។")

        self.client.force_login(self.moderator)
        for url in [
            reverse("manage_dashboard"),
            reverse("manage_review"),
            reverse("manage_catalog", args=["items"]),
            reverse("manage_banners"),
            reverse("manage_users"),
        ]:
            with self.subTest(url=url):
                res = self.client.get(url)
                self.assertEqual(res.status_code, 200)
                self.assertContains(res, '<html lang="km">')
                self.assertContains(res, "ផ្ទាំងគ្រប់គ្រង")
                self.assertContains(res, "បញ្ជីត្រួតពិនិត្យ")

    def test_language_switcher_persists_cookie_and_switches_languages(self):
        self.client.force_login(self.moderator)

        # Switch to English via Django's built-in set_language view
        res = self.client.post(
            reverse("set_language"),
            {"language": "en", "next": reverse("manage_dashboard")},
        )
        self.assertEqual(res.status_code, 302)
        self.assertEqual(
            self.client.cookies[settings.LANGUAGE_COOKIE_NAME].value, "en"
        )

        # Subsequent page loads stay in English
        dash_en = self.client.get(reverse("manage_dashboard"))
        self.assertContains(dash_en, '<html lang="en">')
        self.assertContains(dash_en, "Moderator Portal")
        self.assertContains(dash_en, "Review queue")

        # Switch back to Khmer
        res_km = self.client.post(
            reverse("set_language"),
            {"language": "km", "next": reverse("manage_dashboard")},
        )
        self.assertEqual(res_km.status_code, 302)
        self.assertEqual(
            self.client.cookies[settings.LANGUAGE_COOKIE_NAME].value, "km"
        )

        dash_km = self.client.get(reverse("manage_dashboard"))
        self.assertContains(dash_km, '<html lang="km">')
        self.assertContains(dash_km, "ផ្ទាំងអ្នកគ្រប់គ្រង")
        self.assertContains(dash_km, "បញ្ជីត្រួតពិនិត្យ")

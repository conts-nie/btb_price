from django.test import TestCase
from django.urls import reverse

from accounts.models import User

KINDS = ["items", "categories", "locations", "areas", "units"]
PASSWORD = "Str0ng-pass-123"


class CatalogManageAccessTests(TestCase):
    def setUp(self):
        self.moderator = User.objects.create_user(
            username="mod_user", password=PASSWORD, role=User.Role.ADMIN
        )
        self.contributor = User.objects.create_user(username="plain_user", password=PASSWORD)

    def test_moderator_can_open_every_list(self):
        self.client.force_login(self.moderator)
        for kind in KINDS:
            with self.subTest(kind=kind):
                response = self.client.get(reverse("manage_catalog", args=[kind]))
                self.assertEqual(response.status_code, 200)

    def test_contributor_is_refused(self):
        self.client.force_login(self.contributor)
        for kind in KINDS:
            with self.subTest(kind=kind):
                response = self.client.get(reverse("manage_catalog", args=[kind]))
                self.assertEqual(response.status_code, 403)

    def test_anonymous_is_sent_to_login(self):
        response = self.client.get(reverse("manage_catalog", args=["items"]))
        self.assertEqual(response.status_code, 302)
        self.assertIn("/login/", response["Location"])

    def test_unknown_section_is_404(self):
        self.client.force_login(self.moderator)
        response = self.client.get(reverse("manage_catalog", args=["nothing"]))
        self.assertEqual(response.status_code, 404)
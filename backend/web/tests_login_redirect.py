from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse

from accounts.models import User

PASSWORD = "Str0ng-pass-123"


class LoginRedirectTests(TestCase):
    def setUp(self):
        cache.clear()
        self.url = reverse("login")
        self.moderator = User.objects.create_user(
            username="mod_login", password=PASSWORD, role=User.Role.ADMIN
        )
        self.contributor = User.objects.create_user(username="plain_login", password=PASSWORD)

    def test_moderator_lands_on_the_admin_dashboard(self):
        response = self.client.post(self.url, {"username": "mod_login", "password": PASSWORD})
        self.assertRedirects(response, reverse("manage_dashboard"), fetch_redirect_response=False)

    def test_contributor_lands_on_the_homepage(self):
        response = self.client.post(self.url, {"username": "plain_login", "password": PASSWORD})
        self.assertRedirects(response, reverse("home"), fetch_redirect_response=False)

    def test_a_page_the_user_came_from_wins_over_the_dashboard(self):
        response = self.client.post(
            self.url, {"username": "mod_login", "password": PASSWORD, "next": "/browse/"}
        )
        self.assertRedirects(response, "/browse/", fetch_redirect_response=False)
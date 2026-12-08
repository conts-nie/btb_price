from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from accounts.models import User
from catalog.models import Area, Category, Item, Location, Unit
from prices.models import PriceSubmission


@override_settings(LANGUAGE_CODE="en")
class HomePageTests(TestCase):
    def test_home_loads_with_all_sections(self):
        response = self.client.get(reverse("home"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "How it works")
        self.assertContains(response, "Why you can trust these prices")
        self.assertContains(response, "Frequently asked questions")
        self.assertContains(response, "About this project")
        self.assertContains(response, "Saw a price in Battambang?")

    def test_footer_is_on_every_page(self):
        response = self.client.get(reverse("home"))
        self.assertContains(response, "site-footer")
        self.assertContains(response, "Use them as a guide, not a guarantee.")

    def test_stats_strip_is_hidden_when_there_are_no_approved_prices(self):
        response = self.client.get(reverse("home"))
        self.assertNotContains(response, "Site statistics")

    def test_latest_prices_are_hidden_when_there_are_none(self):
        response = self.client.get(reverse("home"))
        self.assertNotContains(response, "Latest approved prices")


@override_settings(LANGUAGE_CODE="en")
class LatestPricesTests(TestCase):
    def setUp(self):
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="cup")
        area = Area.objects.create(name="Riverside")
        self.place = Location.objects.create(area=area, name="Test Cafe")
        self.user = User.objects.create_user(username="latest_user", password="Str0ng-pass-123")
        self.category = category
        self.unit = unit

    def make_price(self, name, status, **extra):
        item = Item.objects.create(category=self.category, unit=self.unit, name_en=name)
        return PriceSubmission.objects.create(
            item=item,
            location=self.place,
            user=self.user,
            price_riel=7000,
            price_date=timezone.localdate(),
            status=status,
            **extra,
        )

    def test_only_approved_prices_are_listed(self):
        self.make_price("Approved coffee", PriceSubmission.Status.APPROVED)
        self.make_price("Pending tea", PriceSubmission.Status.PENDING)
        self.make_price("Rejected juice", PriceSubmission.Status.REJECTED)
        response = self.client.get(reverse("home"))
        self.assertContains(response, "Latest approved prices")
        self.assertContains(response, "Approved coffee")
        self.assertNotContains(response, "Pending tea")
        self.assertNotContains(response, "Rejected juice")

    def test_flagged_prices_are_not_listed(self):
        self.make_price("Flagged coffee", PriceSubmission.Status.APPROVED, is_outlier=True)
        response = self.client.get(reverse("home"))
        self.assertNotContains(response, "Flagged coffee")

    def test_only_the_four_newest_are_listed(self):
        for number in range(1, 8):
            self.make_price(f"Drink number {number}", PriceSubmission.Status.APPROVED)
        response = self.client.get(reverse("home"))
        self.assertContains(response, "Drink number 7")
        self.assertContains(response, "Drink number 6")
        self.assertContains(response, "Drink number 5")
        self.assertContains(response, "Drink number 4")
        self.assertNotContains(response, "Drink number 3")
        self.assertNotContains(response, "Drink number 2")
        self.assertNotContains(response, "Drink number 1")
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone

from catalog.models import Area, Category, Item, Location, Unit
from prices.models import PriceComment, PriceLike, PriceSubmission

User = get_user_model()


@override_settings(LANGUAGE_CODE="en")
class HomePageTests(TestCase):
    def test_home_loads_and_is_mobile_ready(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Know the fair price before you pay.")
        self.assertContains(response, 'name="viewport"')

    def test_only_one_search_bar(self):
        html = self.client.get("/").content.decode()
        self.assertEqual(html.count('type="search"'), 1)

    def test_home_lists_categories_in_both_languages(self):
        Category.objects.create(name_en="Food", name_km="អាហារ")
        response = self.client.get("/")
        self.assertContains(response, "Food")
        self.assertContains(response, "អាហារ")

    def test_report_badge_is_hidden_when_there_are_no_reports(self):
        self.assertNotContains(self.client.get("/"), "local report")

    def test_report_badge_counts_only_approved_prices(self):
        user = User.objects.create_user("sokha", "s@example.com", "Str0ng-pass-123")
        item = Item.objects.create(
            category=Category.objects.create(name_en="Food"),
            unit=Unit.objects.create(name_en="plate"),
            name_en="Fried rice",
        )
        location = Location.objects.create(
            area=Area.objects.create(name="Battambang City"), name="Old Market"
        )
        for status in ("approved", "pending"):
            PriceSubmission.objects.create(
                item=item, location=location, user=user, price_riel=6000,
                price_date=timezone.localdate(), status=status,
            )
        response = self.client.get("/")
        self.assertContains(response, "1 local report")
        self.assertNotContains(response, "2 local report")


@override_settings(LANGUAGE_CODE="en")
class BrowseAndItemTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sokha", "s@example.com", "Str0ng-pass-123")
        self.food = Category.objects.create(name_en="Food")
        self.transport = Category.objects.create(name_en="Transport")
        plate = Unit.objects.create(name_en="plate")
        ride = Unit.objects.create(name_en="ride")
        self.rice = Item.objects.create(category=self.food, unit=plate, name_en="Fried rice")
        self.tuk = Item.objects.create(category=self.transport, unit=ride, name_en="Tuk-tuk")
        self.location = Location.objects.create(
            area=Area.objects.create(name="Battambang City"), name="Old Market"
        )
        for price in (4000, 5000, 6000):
            self.add(price)
        self.add(99999, status="pending")

    def add(self, price, status="approved"):
        return PriceSubmission.objects.create(
            item=self.rice, location=self.location, user=self.user, price_riel=price,
            price_date=timezone.localdate(), status=status,
        )

    def detail(self, item=None, **params):
        item = item or self.rice
        query = "&".join(f"{key}={value}" for key, value in params.items())
        return self.client.get(f"/items/{item.id}/?{query}")

    def test_home_category_links_to_browse(self):
        self.assertContains(self.client.get("/"), f"/browse/?category={self.food.id}")

    def test_browse_shows_range_and_hides_pending(self):
        response = self.client.get("/browse/")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "4,000")
        self.assertContains(response, "6,000")
        self.assertContains(response, "Based on 3 reports")
        self.assertContains(response, "No prices yet")
        self.assertNotContains(response, "99,999")

    def test_browse_search_and_category_filter(self):
        response = self.client.get("/browse/?search=tuk")
        self.assertContains(response, "Tuk-tuk")
        self.assertNotContains(response, "Fried rice")
        response = self.client.get(f"/browse/?category={self.food.id}")
        self.assertContains(response, "Fried rice")
        self.assertNotContains(response, "Tuk-tuk")

    def test_browse_ignores_bad_filters(self):
        response = self.client.get("/browse/?category=abc&area=%C2%B2&sort=evil&page=zzz")
        self.assertEqual(response.status_code, 200)

    def test_item_detail_summary(self):
        response = self.detail()
        self.assertEqual(response.status_code, 200)
        for text in ("4,000", "5,000", "6,000", "Based on 3 approved reports"):
            self.assertContains(response, text)
        self.assertNotContains(response, "99,999")

    def test_fair_price_labels(self):
        self.assertContains(self.detail(price=9000), "Above the usual range")
        self.assertContains(self.detail(price=5000), "Normal price")
        self.assertContains(self.detail(price=3000), "Cheaper than usual")

    def test_dollar_quote_is_converted(self):
        self.assertContains(self.detail(price="1.25", currency="USD"), "Normal price")

    def test_too_few_reports_gives_no_verdict(self):
        self.assertContains(self.detail(item=self.tuk, price=5000), "Not enough reports to judge")

    def test_invalid_quote_shows_a_message(self):
        for bad in ("abc", "0", "-5"):
            response = self.detail(price=bad)
            self.assertEqual(response.status_code, 200)
            self.assertContains(response, "Enter a price above 0.")

    def test_inactive_item_is_not_found(self):
        self.rice.is_active = False
        self.rice.save()
        self.assertEqual(self.detail().status_code, 404)

    def test_recent_prices_are_cards_with_reporter_name(self):
        self.location.latitude = Decimal("13.095000")
        self.location.longitude = Decimal("103.202000")
        self.location.save()
        response = self.detail()
        self.assertContains(response, "ic-card")
        self.assertContains(response, "Old Market")
        self.assertContains(response, "sokha")
        self.assertContains(response, "Like")
        self.assertContains(response, "Comment")
        self.assertContains(response, "google.com/maps/dir")
        self.assertNotContains(response, "<table")

    def test_logged_in_user_can_like_and_comment(self):
        submission = PriceSubmission.objects.filter(status="approved").first()
        self.client.force_login(self.user)
        like_url = f"/items/{self.rice.id}/prices/{submission.pk}/like/"
        comment_url = f"/items/{self.rice.id}/prices/{submission.pk}/comment/"
        self.assertEqual(self.client.post(like_url).status_code, 302)
        self.assertEqual(PriceLike.objects.filter(submission=submission, user=self.user).count(), 1)
        self.assertEqual(self.client.post(like_url).status_code, 302)
        self.assertEqual(PriceLike.objects.filter(submission=submission).count(), 0)
        self.assertEqual(self.client.post(comment_url, {"text": "Looks fair"}).status_code, 302)
        self.assertEqual(PriceComment.objects.get().text, "Looks fair")
        self.assertContains(self.detail(), "Looks fair")


@override_settings(LANGUAGE_CODE="en")
class CategoryCardTests(TestCase):
    def test_cards_show_item_counts_and_hide_inactive_items(self):
        food = Category.objects.create(name_en="Food")
        plate = Unit.objects.create(name_en="plate")
        Item.objects.create(category=food, unit=plate, name_en="Fried rice")
        Item.objects.create(category=food, unit=plate, name_en="Noodles")
        Item.objects.create(category=food, unit=plate, name_en="Old dish", is_active=False)
        response = self.client.get("/")
        self.assertContains(response, "2 items")
        self.assertNotContains(response, "3 items")
        self.assertContains(response, "tone-food")

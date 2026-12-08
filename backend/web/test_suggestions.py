from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit
from prices.models import PriceSubmission
from prices.services import clean_place, clean_target

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


def make_catalog():
    food = Category.objects.create(name_en="Food")
    transport = Category.objects.create(name_en="Transport")
    plate = Unit.objects.create(name_en="plate")
    rice = Item.objects.create(category=food, unit=plate, name_en="Fried rice")
    area = Area.objects.create(name="Battambang City")
    market = Location.objects.create(area=area, name="Old Market")
    return {
        "food": food, "transport": transport, "plate": plate,
        "rice": rice, "area": area, "market": market,
    }


class CleanHelperTests(TestCase):
    def setUp(self):
        self.c = make_catalog()

    def test_item_sets_the_category_and_drops_the_typed_name(self):
        result = clean_target(None, self.c["rice"], "ignored")
        self.assertEqual(result, (self.c["food"], self.c["rice"], "", {}))

    def test_item_must_belong_to_the_chosen_category(self):
        errors = clean_target(self.c["transport"], self.c["rice"], "")[3]
        self.assertIn("item", errors)

    def test_typed_name_needs_a_category_and_a_real_name(self):
        errors = clean_target(None, None, "x")[3]
        self.assertEqual(set(errors), {"category", "suggested_name"})
        category, item, name, errors = clean_target(self.c["food"], None, "  Fried   noodles ")
        self.assertEqual((name, errors), ("Fried noodles", {}))

    def test_new_place_needs_a_name_and_an_area(self):
        errors = clean_place(None, None, "")[3]
        self.assertEqual(set(errors), {"new_place_name", "new_place_area"})
        result = clean_place(None, self.c["area"], " New  Stall ")
        self.assertEqual(result, (None, self.c["area"], "New Stall", {}))


class SuggestionApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.c = make_catalog()
        self.boss = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        self.user = User.objects.create_user("sokha", password=PASSWORD, phone_verified=True)
        self.client.force_authenticate(self.user)
        self.today = timezone.localdate().isoformat()

    def submit(self, **extra):
        data = {"price": "5000", "price_date": self.today}
        data.update(extra)
        return self.client.post("/api/prices/submit/", data, format="json")

    def test_a_typed_item_name_is_saved_as_a_suggestion(self):
        response = self.submit(
            category=self.c["food"].id, suggested_name="  Fried   noodles ", location=self.c["market"].id
        )
        self.assertEqual(response.status_code, 201)
        submission = PriceSubmission.objects.get()
        self.assertIsNone(submission.item)
        self.assertEqual(
            (submission.suggested_name, submission.category, submission.status),
            ("Fried noodles", self.c["food"], "pending"),
        )
        self.assertEqual(response.data["item_name"], "Fried noodles")

    def test_a_new_place_is_saved_as_not_approved_and_reused_by_name(self):
        for name in ("Mom's Stall", "  mom's   stall "):
            response = self.submit(
                item=self.c["rice"].id, new_place_area=self.c["area"].id, new_place_name=name
            )
            self.assertEqual(response.status_code, 201)
        places = Location.objects.filter(name__iexact="Mom's Stall")
        self.assertEqual(places.count(), 1)
        self.assertFalse(places.get().is_approved)

    def test_unapproved_places_are_not_listed_publicly(self):
        self.submit(item=self.c["rice"].id, new_place_area=self.c["area"].id, new_place_name="Mom's Stall")
        names = [row["name"] for row in self.client.get("/api/catalog/locations/").data]
        self.assertIn("Old Market", names)
        self.assertNotIn("Mom's Stall", names)

    def test_bad_combinations_are_refused(self):
        market = self.c["market"].id
        self.assertEqual(
            self.submit(category=self.c["transport"].id, item=self.c["rice"].id, location=market).status_code, 400
        )
        self.assertEqual(self.submit(location=market).status_code, 400)
        self.assertEqual(self.submit(item=self.c["rice"].id).status_code, 400)
        self.assertEqual(PriceSubmission.objects.count(), 0)

    def test_moderator_links_the_item_then_approves_item_and_place_together(self):
        self.submit(
            category=self.c["food"].id, suggested_name="Fried noodles",
            new_place_area=self.c["area"].id, new_place_name="Mom's Stall",
        )
        submission = PriceSubmission.objects.get()
        self.client.force_authenticate(self.boss)
        row = self.client.get("/api/prices/queue/").data["results"][0]
        self.assertIsNone(row["item"])
        self.assertFalse(row["location_approved"])

        base = f"/api/prices/{submission.pk}/"
        self.assertEqual(self.client.post(base + "approve/").status_code, 409)
        edit = self.client.patch(base + "edit/", {"item": self.c["rice"].id}, format="json")
        self.assertEqual(edit.status_code, 200)
        self.assertEqual(self.client.post(base + "approve/").status_code, 200)

        submission.refresh_from_db()
        self.assertEqual((submission.status, submission.item), ("approved", self.c["rice"]))
        self.assertTrue(submission.location.is_approved)
        summary = self.client.get(f"/api/prices/summary/?item={self.c['rice'].id}").data
        self.assertEqual(summary["count"], 1)

    def test_a_suggestion_can_be_rejected_without_an_item(self):
        self.submit(category=self.c["food"].id, suggested_name="Fried noodles", location=self.c["market"].id)
        submission = PriceSubmission.objects.get()
        self.client.force_authenticate(self.boss)
        response = self.client.post(
            f"/api/prices/{submission.pk}/reject/", {"reason": "Not clear what this is"}, format="json"
        )
        self.assertEqual(response.status_code, 200)

    def test_suggestions_do_not_count_in_any_range(self):
        self.submit(category=self.c["food"].id, suggested_name="Fried noodles", location=self.c["market"].id)
        summary = self.client.get(f"/api/prices/summary/?item={self.c['rice'].id}").data
        self.assertEqual(summary["count"], 0)


@override_settings(LANGUAGE_CODE="en")
class SuggestionWebTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.user = User.objects.create_user("sokha", password=PASSWORD, phone_verified=True)
        self.client.force_login(self.user)
        self.today = timezone.localdate().isoformat()

    def post(self, **extra):
        data = {"price": "5000", "currency": "KHR", "price_date": self.today, "photo_type": "receipt"}
        data.update(extra)
        return self.client.post("/submit/", data)

    def test_the_form_has_the_category_picker_and_tags_items_with_their_category(self):
        page = self.client.get("/submit/")
        self.assertContains(page, 'id="id_category"')
        self.assertContains(page, 'id="id_not_listed"')
        self.assertContains(page, f'data-category="{self.c["food"].id}"')

    def test_choosing_category_item_and_place(self):
        response = self.post(category=self.c["food"].id, item=self.c["rice"].id, location=self.c["market"].id)
        self.assertRedirects(response, "/my-prices/", fetch_redirect_response=False)
        submission = PriceSubmission.objects.get()
        self.assertEqual((submission.item, submission.category), (self.c["rice"], self.c["food"]))

    def test_typing_a_new_item_and_a_new_place(self):
        response = self.post(
            category=self.c["food"].id, not_listed="on", suggested_name="Fried noodles",
            new_place="on", new_place_area=self.c["area"].id, new_place_name="Mom's Stall",
        )
        self.assertRedirects(response, "/my-prices/", fetch_redirect_response=False)
        submission = PriceSubmission.objects.get()
        self.assertIsNone(submission.item)
        self.assertEqual(submission.suggested_name, "Fried noodles")
        self.assertEqual(submission.location.name, "Mom's Stall")
        self.assertFalse(submission.location.is_approved)

    def test_stale_choices_are_ignored_when_a_box_is_ticked(self):
        self.post(
            category=self.c["food"].id, item=self.c["rice"].id, not_listed="on",
            suggested_name="Fried noodles", location=self.c["market"].id,
            new_place="on", new_place_area=self.c["area"].id, new_place_name="Mom's Stall",
        )
        submission = PriceSubmission.objects.get()
        self.assertIsNone(submission.item)
        self.assertEqual(submission.location.name, "Mom's Stall")

    def test_an_existing_place_name_is_reused(self):
        self.post(
            category=self.c["food"].id, item=self.c["rice"].id,
            new_place="on", new_place_area=self.c["area"].id, new_place_name="old   market",
        )
        self.assertEqual(Location.objects.count(), 1)
        self.assertEqual(PriceSubmission.objects.get().location, self.c["market"])

    def test_mistakes_are_explained_on_visible_fields(self):
        food, market = self.c["food"].id, self.c["market"].id
        cases = [
            ({"category": food, "location": market}, "Choose an item, or tick the box"),
            ({"category": food, "item": self.c["rice"].id}, "Choose a place, or tick the box"),
            ({"not_listed": "on", "suggested_name": "Fried noodles", "location": market}, "Choose a category."),
            ({"category": self.c["transport"].id, "item": self.c["rice"].id, "location": market}, "not in that category"),
            ({"category": food, "not_listed": "on", "suggested_name": "x", "location": market}, "2 to 150"),
        ]
        for data, message in cases:
            self.assertContains(self.post(**data), message)
        self.assertEqual(PriceSubmission.objects.count(), 0)

    def test_my_submissions_marks_new_items_and_places(self):
        self.post(
            category=self.c["food"].id, not_listed="on", suggested_name="Fried noodles",
            new_place="on", new_place_area=self.c["area"].id, new_place_name="Mom's Stall",
        )
        page = self.client.get("/my-prices/")
        self.assertContains(page, "Fried noodles")
        self.assertContains(page, "New item suggestion")
        self.assertContains(page, "New place")


class SuggestionAdminTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.boss = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        self.user = User.objects.create_user("sokha", password=PASSWORD, phone_verified=True)
        self.stall = Location.objects.create(area=self.c["area"], name="Mom's Stall", is_approved=False)
        self.client.force_login(self.boss)
        self.today = timezone.localdate().isoformat()

    def suggestion(self):
        return PriceSubmission.objects.create(
            category=self.c["food"], item=None, suggested_name="Fried noodles",
            location=self.stall, user=self.user, price_riel=5000, price_date=timezone.localdate(),
        )

    def change_url(self, submission):
        return reverse("admin:prices_pricesubmission_change", args=[submission.pk])

    def decide(self, submission, **extra):
        data = {
            "category": self.c["food"].id, "item": "", "location": submission.location_id,
            "price_riel": 5000, "price_date": self.today,
            "new_item_name_en": "", "new_item_name_km": "", "new_item_unit": "",
            "decision": "approve", "reason": "", "_save": "Save",
        }
        data.update(extra)
        return self.client.post(self.change_url(submission), data)

    def test_the_review_page_shows_the_suggestion_and_the_new_place(self):
        page = self.client.get(self.change_url(self.suggestion()))
        self.assertContains(page, "Fried noodles")
        self.assertContains(page, "Added by a user")

    def test_approving_with_a_new_item_creates_it_and_approves_the_place(self):
        submission = self.suggestion()
        response = self.decide(submission, new_item_name_en="Fried noodles", new_item_unit=self.c["plate"].id)
        self.assertEqual(response.status_code, 302)
        submission.refresh_from_db()
        self.assertEqual(submission.status, "approved")
        self.assertEqual(submission.item.name_en, "Fried noodles")
        self.assertEqual(submission.item.category, self.c["food"])
        self.stall.refresh_from_db()
        self.assertTrue(self.stall.is_approved)
        self.assertEqual(submission.reviews.get().reviewer, self.boss)

    def test_approving_can_link_an_existing_item(self):
        submission = self.suggestion()
        self.decide(submission, item=self.c["rice"].id)
        submission.refresh_from_db()
        self.assertEqual((submission.status, submission.item), ("approved", self.c["rice"]))
        self.assertEqual(Item.objects.count(), 1)

    def test_an_existing_item_name_is_reused_not_duplicated(self):
        existing = Item.objects.create(category=self.c["food"], unit=self.c["plate"], name_en="fried noodles")
        submission = self.suggestion()
        self.decide(submission, new_item_name_en="Fried noodles", new_item_unit=self.c["plate"].id)
        submission.refresh_from_db()
        self.assertEqual(submission.item, existing)
        self.assertEqual(Item.objects.filter(name_en__iexact="fried noodles").count(), 1)

    def test_bad_decisions_are_refused(self):
        submission = self.suggestion()
        unit = self.c["plate"].id
        refused = [
            {},  # approve with no item at all
            {"item": self.c["rice"].id, "new_item_name_en": "X", "new_item_unit": unit},  # both
            {"new_item_name_en": "Fried noodles"},  # no unit
        ]
        for extra in refused:
            self.assertEqual(self.decide(submission, **extra).status_code, 200, extra)
        submission.refresh_from_db()
        self.assertEqual(submission.status, "pending")
        self.assertEqual(Item.objects.count(), 1)

    def test_rejecting_needs_no_item_and_leaves_the_place_unapproved(self):
        submission = self.suggestion()
        self.decide(submission, decision="reject", reason="Not a real place")
        submission.refresh_from_db()
        self.assertEqual(submission.status, "rejected")
        self.stall.refresh_from_db()
        self.assertFalse(self.stall.is_approved)

    def test_bulk_approve_skips_suggestions_and_new_places(self):
        no_item = self.suggestion()
        new_place = PriceSubmission.objects.create(
            item=self.c["rice"], location=self.stall, user=self.user,
            price_riel=5000, price_date=timezone.localdate(),
        )
        response = self.client.post(reverse("admin:prices_pricesubmission_changelist"), {
            "action": "approve_selected", "_selected_action": [no_item.pk, new_place.pk], "index": "0",
        }, follow=True)
        self.assertContains(response, "no item yet")
        self.assertContains(response, "place is new")
        for submission in (no_item, new_place):
            submission.refresh_from_db()
            self.assertEqual(submission.status, "pending")

    def test_places_can_be_approved_in_bulk(self):
        self.client.post(reverse("admin:catalog_location_changelist"), {
            "action": "approve_places", "_selected_action": [self.stall.pk], "index": "0",
        }, follow=True)
        self.stall.refresh_from_db()
        self.assertTrue(self.stall.is_approved)

    def add_data(self, **extra):
        data = {
            "category": self.c["food"].id, "item": "", "new_item_name_en": "Iced tea",
            "new_item_name_km": "", "new_item_unit": self.c["plate"].id,
            "location": self.c["market"].id, "price_riel": 2500, "price_date": self.today,
            "decision": "approve", "reason": "",
            "photos-TOTAL_FORMS": 0, "photos-INITIAL_FORMS": 0,
            "photos-MIN_NUM_FORMS": 0, "photos-MAX_NUM_FORMS": 1000, "_save": "Save",
        }
        data.update(extra)
        return data

    def test_a_team_price_with_a_new_item_can_be_added_and_approved(self):
        response = self.client.post(reverse("admin:prices_pricesubmission_add"), self.add_data())
        self.assertEqual(response.status_code, 302)
        submission = PriceSubmission.objects.get()
        self.assertEqual(submission.item.name_en, "Iced tea")
        self.assertEqual((submission.source, submission.status), ("team", "approved"))

    def test_the_add_page_needs_an_item(self):
        response = self.client.post(
            reverse("admin:prices_pricesubmission_add"), self.add_data(new_item_name_en="")
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(PriceSubmission.objects.count(), 0)
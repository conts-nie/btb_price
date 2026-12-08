from decimal import Decimal

from django.test import TestCase
from django.utils import timezone

from accounts.models import User
from catalog.models import Area, Category, Item, Location, Unit
from prices.services import create_submission

from .forms import SubmitPriceForm


class PinTests(TestCase):
    def setUp(self):
        self.category = Category.objects.create(name_en="Food")
        self.unit = Unit.objects.create(name_en="cup")
        self.item = Item.objects.create(category=self.category, unit=self.unit, name_en="Iced coffee")
        self.area = Area.objects.create(name="Riverside")
        self.user = User.objects.create_user(
            username="pin_user", password="Str0ng-pass-123", phone_verified=True
        )
        self.today = timezone.localdate()

    def base_data(self):
        return {
            "category": self.category.pk,
            "item": self.item.pk,
            "price": "6000",
            "currency": "KHR",
            "price_date": self.today.isoformat(),
        }

    def new_place_data(self, **extra):
        data = self.base_data()
        data.update({
            "new_place": "on",
            "new_place_area": self.area.pk,
            "new_place_name": "Pin Cafe",
        })
        data.update(extra)
        return data

    def test_pin_is_accepted_for_a_new_place(self):
        form = SubmitPriceForm(self.new_place_data(new_place_lat="13.095500", new_place_lng="103.202200"))
        self.assertTrue(form.is_valid(), form.errors)
        self.assertEqual(form.cleaned_data["new_place_lat"], Decimal("13.095500"))

    def test_pin_outside_battambang_is_rejected(self):
        form = SubmitPriceForm(self.new_place_data(new_place_lat="40.000000", new_place_lng="103.202200"))
        self.assertFalse(form.is_valid())
        self.assertIn("new_place_lat", form.errors)

    def test_one_coordinate_alone_is_rejected(self):
        form = SubmitPriceForm(self.new_place_data(new_place_lat="13.095500"))
        self.assertFalse(form.is_valid())

    def test_pin_is_ignored_for_a_place_from_the_list(self):
        place = Location.objects.create(area=self.area, name="Old Market")
        data = self.base_data()
        data.update({"location": place.pk, "new_place_lat": "13.095500", "new_place_lng": "103.202200"})
        form = SubmitPriceForm(data)
        self.assertTrue(form.is_valid(), form.errors)
        self.assertIsNone(form.cleaned_data["new_place_lat"])

    def test_new_place_is_saved_with_its_pin(self):
        create_submission(
            user=self.user, price_riel=6000, price_date=self.today,
            category=self.category, item=self.item,
            new_place_area=self.area, new_place_name="Pin Cafe",
            new_place_latitude=Decimal("13.095500"), new_place_longitude=Decimal("103.202200"),
        )
        place = Location.objects.get(name="Pin Cafe")
        self.assertEqual(place.latitude, Decimal("13.095500"))
        self.assertFalse(place.is_approved)
        self.assertIn("destination=13.0955", place.directions_url)

    def test_existing_place_without_a_pin_gets_one(self):
        place = Location.objects.create(area=self.area, name="Pin Cafe", is_approved=False)
        create_submission(
            user=self.user, price_riel=6000, price_date=self.today,
            category=self.category, item=self.item,
            new_place_area=self.area, new_place_name="Pin Cafe",
            new_place_latitude=Decimal("13.095500"), new_place_longitude=Decimal("103.202200"),
        )
        place.refresh_from_db()
        self.assertEqual(place.longitude, Decimal("103.202200"))
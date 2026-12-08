from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APITestCase

from catalog.models import Area, Category, Item, Location, Unit

from .models import ModerationReview, PriceSubmission

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


class DefenseDemoFlowTest(APITestCase):
    def setUp(self):
        cache.clear()
        boss = User.objects.create_superuser("boss", "boss@example.com", PASSWORD)
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="plate")
        self.item = Item.objects.create(category=category, unit=unit, name_en="Fried rice")
        area = Area.objects.create(name="Battambang City")
        self.location = Location.objects.create(area=area, name="Old Market")
        for price in (4000, 5000, 6000):
            PriceSubmission.objects.create(
                item=self.item, location=self.location, user=boss, price_riel=price,
                price_date=timezone.localdate(), status="approved", source="team",
            )

    def login_as(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def summary(self):
        self.client.credentials()  # public visitor, no token
        return self.client.get(f"/api/prices/summary/?item={self.item.id}").data

    def test_submit_approve_and_average_updates(self):
        # A new contributor registers with a phone number (email is optional).
        response = self.client.post("/api/auth/register/", {
            "username": "sokha", "phone": "012345678", "password": PASSWORD,
        }, format="json")
        self.assertEqual(response.status_code, 201)
        # Stands in for the Telegram step, which has its own tests.
        User.objects.filter(username="sokha").update(phone_verified=True)

        # They submit a high price.
        self.login_as(response.data["token"])
        response = self.client.post("/api/prices/submit/", {
            "item": self.item.id, "location": self.location.id, "price": "9000",
            "currency": "KHR", "price_date": timezone.localdate().isoformat(),
        }, format="json")
        self.assertEqual(response.status_code, 201)
        submission_id = response.data["id"]

        # While it is pending, the public numbers do not change.
        before = self.summary()
        self.assertEqual((before["count"], before["average"]), (3, 5000))

        # The moderator logs in, sees it in the queue, and approves it.
        response = self.client.post(
            "/api/auth/login/", {"username": "boss", "password": PASSWORD}, format="json"
        )
        self.login_as(response.data["token"])
        queue = self.client.get("/api/prices/queue/")
        self.assertEqual([row["id"] for row in queue.data["results"]], [submission_id])
        self.assertEqual(self.client.post(f"/api/prices/{submission_id}/approve/").status_code, 200)

        # Now the average, max, and fair price label reflect the new report.
        after = self.summary()
        self.assertEqual((after["count"], after["average"], after["max"]), (4, 6000, 9000))
        fair = self.client.get(f"/api/prices/fair/?item={self.item.id}&price=9000").data
        self.assertEqual(fair["label"], "overpriced")

        # The decision is on record.
        self.assertEqual(ModerationReview.objects.filter(submission_id=submission_id).count(), 1)
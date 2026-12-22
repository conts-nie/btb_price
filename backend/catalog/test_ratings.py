from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.test import APITestCase

from prices.models import PriceSubmission
from web.models import Banner

from .models import Area, Category, Item, ItemRating, Location, Unit
from .serializers import ItemListSerializer

User = get_user_model()
PASSWORD = "Str0ng-pass-123"


class ItemRatingTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.users = [
            User.objects.create_user(f"rater{i}", f"r{i}@example.com", PASSWORD)
            for i in range(1, 6)
        ]
        self.user = self.users[0]
        self.food = Category.objects.create(name_en="Food", name_km="ម្ហូប")
        self.transport = Category.objects.create(name_en="Transport", name_km="ដឹកជញ្ជូន")
        self.plate = Unit.objects.create(name_en="plate", name_km="ចាន")
        self.cup = Unit.objects.create(name_en="cup", name_km="កែវ")
        self.rice = Item.objects.create(
            category=self.food, unit=self.plate, name_en="Fried rice", name_km="បាយឆា"
        )
        self.coffee = Item.objects.create(
            category=self.food, unit=self.cup, name_en="Iced coffee", name_km="កាហ្វេទឹកកក"
        )
        self.noodles = Item.objects.create(
            category=self.food, unit=self.plate, name_en="Kuy teav", name_km="គុយទាវ"
        )
        self.tuk = Item.objects.create(
            category=self.transport, unit=self.plate, name_en="Tuk-tuk", name_km="តុកតុក"
        )
        self.area_a = Area.objects.create(name="Psar Nath area")
        self.area_b = Area.objects.create(name="Riverside area")
        self.loc_a = Location.objects.create(area=self.area_a, name="Psar Nath")
        self.loc_b = Location.objects.create(area=self.area_b, name="Riverside")

    def add_price(self, item, price_riel, location=None, days_ago=0):
        return PriceSubmission.objects.create(
            item=item,
            location=location or self.loc_a,
            user=self.user,
            price_riel=price_riel,
            price_date=timezone.localdate() - timedelta(days=days_ago),
            status=PriceSubmission.Status.APPROVED,
        )

    def rate_url(self, item_id):
        return f"/api/catalog/items/{item_id}/rate/"

    def test_anonymous_rate_and_delete_are_rejected(self):
        res_post = self.client.post(self.rate_url(self.rice.id), {"stars": 5}, format="json")
        self.assertIn(res_post.status_code, (401, 403))
        res_del = self.client.delete(self.rate_url(self.rice.id))
        self.assertIn(res_del.status_code, (401, 403))

    def test_invalid_stars_and_inactive_item_rejected(self):
        self.client.force_authenticate(self.user)
        for bad in (0, 6, -1, "abc", None):
            payload = {} if bad is None else {"stars": bad}
            res = self.client.post(self.rate_url(self.rice.id), payload, format="json")
            self.assertEqual(res.status_code, 400, f"stars={bad}")

        self.rice.is_active = False
        self.rice.save()
        self.assertEqual(
            self.client.post(self.rate_url(self.rice.id), {"stars": 4}, format="json").status_code,
            404,
        )
        self.assertEqual(self.client.delete(self.rate_url(self.rice.id)).status_code, 404)

    def test_model_constraints_reject_invalid_stars_and_duplicates(self):
        ItemRating.objects.create(item=self.rice, user=self.user, stars=4)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ItemRating.objects.create(item=self.rice, user=self.user, stars=5)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ItemRating.objects.create(item=self.rice, user=self.users[1], stars=6)

    def test_create_update_and_delete_rating_flow(self):
        self.client.force_authenticate(self.user)

        created = self.client.post(self.rate_url(self.rice.id), {"stars": 4}, format="json")
        self.assertEqual(created.status_code, 200)
        self.assertEqual(
            created.data,
            {"my_rating": 4, "rating_avg": 4.0, "rating_count": 1, "is_top_rated": False},
        )
        self.assertEqual(ItemRating.objects.filter(item=self.rice, user=self.user).count(), 1)

        updated = self.client.post(self.rate_url(self.rice.id), {"stars": 5}, format="json")
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(
            updated.data,
            {"my_rating": 5, "rating_avg": 5.0, "rating_count": 1, "is_top_rated": False},
        )
        self.assertEqual(ItemRating.objects.filter(item=self.rice, user=self.user).count(), 1)

        deleted = self.client.delete(self.rate_url(self.rice.id))
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(
            deleted.data,
            {"my_rating": None, "rating_avg": None, "rating_count": 0, "is_top_rated": False},
        )
        self.assertEqual(ItemRating.objects.filter(item=self.rice, user=self.user).count(), 0)

    def test_list_and_detail_return_rating_stats_and_breakdown(self):
        ItemRating.objects.create(item=self.rice, user=self.users[0], stars=5)
        ItemRating.objects.create(item=self.rice, user=self.users[1], stars=4)
        ItemRating.objects.create(item=self.rice, user=self.users[2], stars=4)
        ItemRating.objects.create(item=self.rice, user=self.users[3], stars=3)

        anon_list = self.client.get("/api/catalog/items/").data["results"]
        rice_anon = next(r for r in anon_list if r["id"] == self.rice.id)
        self.assertEqual(rice_anon["rating_avg"], 4.0)
        self.assertEqual(rice_anon["rating_count"], 4)
        self.assertIsNone(rice_anon["my_rating"])
        self.assertTrue(rice_anon["is_top_rated"])

        anon_detail = self.client.get(f"/api/catalog/items/{self.rice.id}/").data
        self.assertEqual(anon_detail["rating_avg"], 4.0)
        self.assertEqual(anon_detail["rating_count"], 4)
        self.assertIsNone(anon_detail["my_rating"])
        self.assertTrue(anon_detail["is_top_rated"])
        self.assertEqual(
            anon_detail["rating_breakdown"],
            {"5": 1, "4": 2, "3": 1, "2": 0, "1": 0},
        )

        self.client.force_authenticate(self.users[1])
        auth_list = self.client.get("/api/catalog/items/").data["results"]
        rice_auth = next(r for r in auth_list if r["id"] == self.rice.id)
        self.assertEqual(rice_auth["my_rating"], 4)

        auth_detail = self.client.get(f"/api/catalog/items/{self.rice.id}/").data
        self.assertEqual(auth_detail["my_rating"], 4)

    def test_ratings_do_not_inflate_price_stats_or_multiply_queries(self):
        for price in (4000, 5000, 6000):
            self.add_price(self.rice, price, location=self.loc_a)

        before = self.client.get("/api/catalog/items/").data["results"]
        rice_before = next(r for r in before if r["id"] == self.rice.id)

        for i, stars in enumerate((5, 4, 5, 4)):
            ItemRating.objects.create(item=self.rice, user=self.users[i], stars=stars)

        self.client.force_authenticate(self.user)
        with self.assertNumQueries(2):
            res = self.client.get("/api/catalog/items/")
        self.assertEqual(res.status_code, 200)
        rice_after = next(r for r in res.data["results"] if r["id"] == self.rice.id)

        self.assertEqual(rice_after["report_count"], rice_before["report_count"])
        self.assertEqual(rice_after["min_price"], rice_before["min_price"])
        self.assertEqual(rice_after["max_price"], rice_before["max_price"])
        self.assertEqual(rice_after["average_price"], rice_before["average_price"])
        self.assertEqual(rice_after["rating_count"], 4)
        self.assertEqual(rice_after["rating_avg"], 4.5)
        self.assertEqual(rice_after["my_rating"], 5)

        # Area filter alters price stats but item rating stays intact.
        filtered = self.client.get(f"/api/catalog/items/?area={self.area_b.id}").data["results"]
        rice_area_b = next(r for r in filtered if r["id"] == self.rice.id)
        self.assertEqual(rice_area_b["report_count"], 0)
        self.assertEqual(rice_area_b["rating_count"], 4)
        self.assertEqual(rice_area_b["rating_avg"], 4.5)

    def test_sort_top_rated_puts_threshold_items_first(self):
        # coffee: 2 ratings of 5 -> avg 5.0 (below MIN_RATINGS_FOR_TOP=3)
        for i in range(2):
            ItemRating.objects.create(item=self.coffee, user=self.users[i], stars=5)

        # rice: 3 ratings of 4 -> avg 4.0 (meets threshold)
        for i in range(3):
            ItemRating.objects.create(item=self.rice, user=self.users[i], stars=4)

        # noodles: 4 ratings -> avg 4.5 (meets threshold, higher avg)
        for i, stars in enumerate((5, 4, 5, 4)):
            ItemRating.objects.create(item=self.noodles, user=self.users[i], stars=stars)

        # tuk: 0 ratings -> null avg

        res = self.client.get("/api/catalog/items/?sort=top_rated")
        self.assertEqual(res.status_code, 200)
        names = [row["name_en"] for row in res.data["results"]]
        self.assertEqual(names, ["Kuy teav", "Fried rice", "Iced coffee", "Tuk-tuk"])

    def test_min_rating_filter_and_validation(self):
        # coffee: 2 ratings of 5 -> excluded because count < 3
        for i in range(2):
            ItemRating.objects.create(item=self.coffee, user=self.users[i], stars=5)
        # rice: 3 ratings of 4, 4, 3 -> avg 3.67 -> excluded by min_rating=4, included by min_rating=3
        for i, stars in enumerate((4, 4, 3)):
            ItemRating.objects.create(item=self.rice, user=self.users[i], stars=stars)
        # noodles: 3 ratings of 4 -> avg 4.0 -> included by min_rating=4
        for i in range(3):
            ItemRating.objects.create(item=self.noodles, user=self.users[i], stars=4)

        res4 = self.client.get("/api/catalog/items/?min_rating=4")
        self.assertEqual(res4.status_code, 200)
        self.assertEqual([r["name_en"] for r in res4.data["results"]], ["Kuy teav"])

        res3 = self.client.get("/api/catalog/items/?min_rating=3")
        self.assertEqual(res3.status_code, 200)
        self.assertEqual(
            {r["name_en"] for r in res3.data["results"]},
            {"Fried rice", "Kuy teav"},
        )

        for bad in ("0", "6", "-1", "abc"):
            self.assertEqual(
                self.client.get(f"/api/catalog/items/?min_rating={bad}").status_code,
                400,
                f"min_rating={bad}",
            )

    def test_is_top_rated_threshold_and_defensive_serializer(self):
        # 2 ratings of 5 -> not top rated
        for i in range(2):
            ItemRating.objects.create(item=self.coffee, user=self.users[i], stars=5)
        # 3 ratings averaging 3.7 -> not top rated
        for i, stars in enumerate((4, 4, 3)):
            ItemRating.objects.create(item=self.rice, user=self.users[i], stars=stars)
        # 3 ratings averaging 4.0 -> top rated
        for i in range(3):
            ItemRating.objects.create(item=self.noodles, user=self.users[i], stars=4)

        rows = {
            r["name_en"]: r
            for r in self.client.get("/api/catalog/items/").data["results"]
        }
        self.assertFalse(rows["Iced coffee"]["is_top_rated"])
        self.assertFalse(rows["Fried rice"]["is_top_rated"])
        self.assertTrue(rows["Kuy teav"]["is_top_rated"])
        self.assertFalse(rows["Tuk-tuk"]["is_top_rated"])

        # Serializer remains safe on unannotated Item instances (with report_count provided).
        plain_item = Item.objects.select_related("category", "unit").get(pk=self.rice.pk)
        plain_item.report_count = 0
        plain_item.min_price = None
        plain_item.max_price = None
        plain_item.avg_price = None
        serialized = ItemListSerializer(plain_item).data
        self.assertIsNone(serialized["rating_avg"])
        self.assertEqual(serialized["rating_count"], 0)
        self.assertIsNone(serialized["my_rating"])
        self.assertFalse(serialized["is_top_rated"])

    def test_home_top_rated_items_and_my_rating(self):
        Banner.objects.create(title="Hi", image="banners/test.jpg", is_active=True)
        self.add_price(self.rice, 5000)

        # Below threshold: 2 ratings of 5 should NOT pad top_rated_items
        for i in range(2):
            ItemRating.objects.create(item=self.coffee, user=self.users[i], stars=5)

        empty_home = self.client.get("/api/home/")
        self.assertEqual(empty_home.status_code, 200)
        self.assertEqual(empty_home.data["top_rated_items"], [])

        # Bring rice to 3 ratings averaging 4.3 (5, 4, 4) -> qualifies
        for i, stars in enumerate((5, 4, 4)):
            ItemRating.objects.create(item=self.rice, user=self.users[i], stars=stars)

        self.client.force_authenticate(self.users[0])
        auth_home = self.client.get("/api/home/")
        self.assertEqual(auth_home.status_code, 200)
        self.assertEqual([r["name_en"] for r in auth_home.data["top_rated_items"]], ["Fried rice"])
        self.assertEqual(auth_home.data["top_rated_items"][0]["my_rating"], 5)

        popular_rice = next(r for r in auth_home.data["popular_items"] if r["id"] == self.rice.id)
        self.assertEqual(popular_rice["my_rating"], 5)
        self.assertTrue(popular_rice["is_top_rated"])

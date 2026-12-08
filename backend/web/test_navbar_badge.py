from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from accounts.models import User
from catalog.models import Area, Category, Item, Location, Unit
from prices.models import PriceSubmission


@override_settings(LANGUAGE_CODE="en")
class NavbarPendingBadgeTests(TestCase):
    def setUp(self):
        self.staff = User.objects.create_user(
            username="staff_mod", password="Str0ng-pass-123", is_staff=True
        )
        self.normal_user = User.objects.create_user(
            username="normal_user", password="Str0ng-pass-123"
        )
        category = Category.objects.create(name_en="Food")
        unit = Unit.objects.create(name_en="bowl")
        area = Area.objects.create(name="Central")
        self.item = Item.objects.create(category=category, unit=unit, name_en="Noodles")
        self.location = Location.objects.create(area=area, name="Market Stall")

    def test_staff_sees_pending_badge_and_normal_user_does_not(self):
        today = timezone.localdate()

        # Approved and rejected submissions do not count as pending -> badge hidden.
        PriceSubmission.objects.create(
            item=self.item,
            location=self.location,
            user=self.normal_user,
            price_riel=8000,
            price_date=today,
            status=PriceSubmission.Status.APPROVED,
        )
        PriceSubmission.objects.create(
            item=self.item,
            location=self.location,
            user=self.normal_user,
            price_riel=9000,
            price_date=today,
            status=PriceSubmission.Status.REJECTED,
        )

        self.client.force_login(self.staff)
        zero_res = self.client.get(reverse("home"))
        self.assertEqual(zero_res.context["pending_submissions_count"], 0)
        self.assertNotContains(zero_res, "badge rounded-pill bg-danger")

        # Add 2 pending submissions: staff sees "2" on any page, normal user sees nothing.
        PriceSubmission.objects.bulk_create([
            PriceSubmission(
                item=self.item,
                location=self.location,
                user=self.normal_user,
                price_riel=7000 + i * 100,
                price_date=today,
                status=PriceSubmission.Status.PENDING,
            )
            for i in range(2)
        ])

        staff_res = self.client.get(reverse("browse"))
        self.assertEqual(staff_res.context["pending_submissions_count"], 2)
        self.assertContains(
            staff_res,
            '<span class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">'
            '2 <span class="visually-hidden">pending submissions</span></span>',
            html=True,
        )

        self.client.force_login(self.normal_user)
        user_res = self.client.get(reverse("browse"))
        self.assertEqual(user_res.context["pending_submissions_count"], 0)
        self.assertNotContains(user_res, "badge rounded-pill bg-danger")

        # Over 99 pending submissions displays "99+".
        PriceSubmission.objects.bulk_create([
            PriceSubmission(
                item=self.item,
                location=self.location,
                user=self.normal_user,
                price_riel=5000 + i,
                price_date=today,
                status=PriceSubmission.Status.PENDING,
            )
            for i in range(98)
        ])

        self.client.force_login(self.staff)
        cap_res = self.client.get(reverse("home"))
        self.assertEqual(cap_res.context["pending_submissions_count"], 100)
        self.assertContains(
            cap_res,
            '<span class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">'
            '99+ <span class="visually-hidden">pending submissions</span></span>',
            html=True,
        )

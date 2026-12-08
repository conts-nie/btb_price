from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.utils import timezone

from catalog.models import Item, Location
from prices.models import PriceSubmission

User = get_user_model()
TEST_USER = "testdata"

# (price in riel, status, days ago, extra fields)
ROWS = [
    (4000, "approved", 1, {}),
    (5000, "approved", 2, {}),
    (5500, "approved", 3, {}),
    (6000, "approved", 4, {}),
    (7000, "approved", 5, {}),
    # These must NOT count in the summary:
    (99999, "pending", 0, {}),
    (88888, "rejected", 0, {}),
    (1000, "approved", 100, {}),                       # older than 90 days
    (50000, "approved", 0, {"is_outlier": True}),      # flagged outlier
]


class Command(BaseCommand):
    help = "Create (or remove with --clear) sample fried rice prices for testing."

    def add_arguments(self, parser):
        parser.add_argument("--clear", action="store_true", help="Delete the sample prices.")

    def handle(self, *args, **options):
        if options["clear"]:
            PriceSubmission.objects.filter(user__username=TEST_USER).delete()
            User.objects.filter(username=TEST_USER).delete()
            self.stdout.write(self.style.SUCCESS("Sample prices removed."))
            return

        if PriceSubmission.objects.filter(user__username=TEST_USER).exists():
            self.stdout.write("Sample prices already exist. Run with --clear first.")
            return

        item = Item.objects.get(name_en="Fried rice")
        location = Location.objects.first()
        user, created = User.objects.get_or_create(
            username=TEST_USER, defaults={"email": "testdata@example.com"}
        )
        if created:
            user.set_unusable_password()
            user.save()

        today = timezone.localdate()
        for price, status, days_ago, extra in ROWS:
            PriceSubmission.objects.create(
                item=item, location=location, user=user,
                price_riel=price, status=status,
                price_date=today - timedelta(days=days_ago), **extra,
            )
        self.stdout.write(self.style.SUCCESS(f"Added {len(ROWS)} sample prices for {item.name_en}."))
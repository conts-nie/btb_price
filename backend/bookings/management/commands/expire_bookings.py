from django.core.management.base import BaseCommand

from bookings.services import expire_stale_bookings


class Command(BaseCommand):
    help = "Mark expired pending and accepted bookings as expired and notify affected users."

    def handle(self, *args, **options):
        count = expire_stale_bookings()
        self.stdout.write(
            self.style.SUCCESS(f"Expired {count} stale booking(s).")
        )

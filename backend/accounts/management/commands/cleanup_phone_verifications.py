from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from accounts.models import PhoneVerification


class Command(BaseCommand):
    help = "Delete expired unattached registration phone verifications older than 7 days."

    def add_arguments(self, parser):
        parser.add_argument(
            "--days",
            type=int,
            default=7,
            help="Delete expired registration rows older than this many days (default: 7).",
        )

    def handle(self, *args, **options):
        now = timezone.now()
        cutoff = now - timedelta(days=options["days"])
        deleted_count, _ = PhoneVerification.objects.filter(
            purpose=PhoneVerification.Purpose.REGISTER,
            user__isnull=True,
            expires_at__lt=now,
            created_at__lt=cutoff,
        ).delete()
        self.stdout.write(
            self.style.SUCCESS(
                f"Cleanup complete: deleted {deleted_count} expired registration verification(s)."
            )
        )

from django.core.management.base import BaseCommand

from accounts.notifications import backfill_pending_submission_notifications


class Command(BaseCommand):
    help = "Create notifications for currently pending price submissions without duplicates."

    def handle(self, *args, **options):
        pending_count, created_count = backfill_pending_submission_notifications()
        self.stdout.write(
            self.style.SUCCESS(
                f"Backfill complete: created {created_count} notification(s) "
                f"for {pending_count} pending submission(s)."
            )
        )


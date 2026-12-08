from django.core.management.base import BaseCommand

from accounts.notifications import cleanup_stale_submission_notifications


class Command(BaseCommand):
    help = "Mark read any unread pending notification whose submission is no longer pending."

    def handle(self, *args, **options):
        marked_count = cleanup_stale_submission_notifications()
        self.stdout.write(
            self.style.SUCCESS(
                f"Cleanup complete: marked {marked_count} stale notification(s) as read."
            )
        )

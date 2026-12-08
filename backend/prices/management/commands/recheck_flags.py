from django.core.management.base import BaseCommand

from prices.models import PriceSubmission
from prices.quality import evaluate_flags


class Command(BaseCommand):
    help = "Run the automatic checks again on every pending price."

    def handle(self, *args, **options):
        pending = PriceSubmission.objects.filter(status=PriceSubmission.Status.PENDING)
        total = flagged = 0
        for submission in pending.select_related("item", "location"):
            evaluate_flags(submission)
            total += 1
            flagged += submission.is_outlier or submission.is_duplicate
        self.stdout.write(self.style.SUCCESS(f"Checked {total} pending price(s); {flagged} flagged."))

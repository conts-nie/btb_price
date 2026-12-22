from django.db import migrations


def backfill_price_history(apps, schema_editor):
    PriceSubmission = apps.get_model("prices", "PriceSubmission")
    ModerationReview = apps.get_model("prices", "ModerationReview")

    PriceSubmission.objects.filter(status="pending").update(price_status="pending")
    PriceSubmission.objects.filter(status="rejected").update(price_status="rejected")

    latest_approval = {}
    for review in ModerationReview.objects.filter(decision="approved").order_by(
        "-reviewed_at", "-id"
    ).values("submission_id", "reviewer_id", "reviewed_at"):
        sub_id = review["submission_id"]
        if sub_id not in latest_approval:
            latest_approval[sub_id] = (review["reviewer_id"], review["reviewed_at"])

    # Clear any existing current flags first so the partial unique constraint cannot collide.
    PriceSubmission.objects.filter(status="approved").update(price_status="outdated")

    winners = {}
    approved_rows = list(
        PriceSubmission.objects.filter(status="approved").only(
            "id",
            "item_id",
            "location_id",
            "price_date",
            "created_at",
            "is_outlier",
            "is_duplicate",
            "is_hidden_by_owner",
            "verified_by_id",
            "verified_at",
            "price_status",
        )
    )
    to_update = []
    for sub in approved_rows:
        reviewer_id, reviewed_at = latest_approval.get(sub.pk, (None, None))
        verified_by_id = sub.verified_by_id or reviewer_id
        verified_at = sub.verified_at or reviewed_at or sub.created_at
        if sub.verified_by_id != verified_by_id or sub.verified_at != verified_at:
            sub.verified_by_id = verified_by_id
            sub.verified_at = verified_at
            to_update.append(sub)

        if (
            sub.item_id is not None
            and not sub.is_outlier
            and not sub.is_duplicate
            and not sub.is_hidden_by_owner
        ):
            key = (sub.item_id, sub.location_id)
            rank = (sub.price_date, verified_at, sub.created_at, sub.pk)
            prev = winners.get(key)
            if prev is None or rank > prev[0]:
                winners[key] = (rank, sub.pk)

    if to_update:
        PriceSubmission.objects.bulk_update(
            to_update, ["verified_by_id", "verified_at"], batch_size=500
        )

    winner_ids = [pk for _, pk in winners.values()]
    if winner_ids:
        PriceSubmission.objects.filter(pk__in=winner_ids).update(price_status="current")


def reverse_backfill(apps, schema_editor):
    PriceSubmission = apps.get_model("prices", "PriceSubmission")
    PriceSubmission.objects.all().update(
        price_status="pending", verified_by_id=None, verified_at=None
    )


class Migration(migrations.Migration):

    dependencies = [
        ("prices", "0008_price_history_and_confirmations"),
    ]

    operations = [
        migrations.RunPython(backfill_price_history, reverse_backfill),
    ]

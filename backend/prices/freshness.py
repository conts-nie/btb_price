from datetime import timedelta

from django.conf import settings
from django.db.models import Count, DateTimeField, IntegerField, OuterRef, Subquery, Value
from django.db.models.functions import Coalesce
from django.utils import timezone

FRESHNESS_RECENT = "recently_verified"
FRESHNESS_AGING = "getting_old"
FRESHNESS_RECHECK = "needs_rechecking"
FRESHNESS_OUTDATED = "possibly_outdated"

FRESHNESS_LABELS = {
    FRESHNESS_RECENT: "Recently verified",
    FRESHNESS_AGING: "Verification getting old",
    FRESHNESS_RECHECK: "Needs rechecking",
    FRESHNESS_OUTDATED: "Possibly outdated",
}

VALID_FRESHNESS_STATUSES = tuple(FRESHNESS_LABELS.keys())


def freshness_thresholds():
    return (
        getattr(settings, "PRICE_FRESHNESS_RECENT_DAYS", 30),
        getattr(settings, "PRICE_FRESHNESS_AGING_DAYS", 90),
        getattr(settings, "PRICE_FRESHNESS_RECHECK_DAYS", 180),
    )


def calculate_freshness(verified_at, *, today=None):
    """Classify price freshness from the latest verification timestamp or date.

    Rules (default settings):
      - 0..30 days   -> recently_verified ("Recently verified")
      - 31..90 days  -> getting_old ("Verification getting old")
      - 91..180 days -> needs_rechecking ("Needs rechecking")
      - > 180 days   -> possibly_outdated ("Possibly outdated")
    """
    if verified_at is None:
        return {"status": None, "label": "", "days_since_verified": None}

    ref_today = today or timezone.localdate()
    if hasattr(verified_at, "date"):
        verified_date = (
            timezone.localtime(verified_at).date()
            if timezone.is_aware(verified_at)
            else verified_at.date()
        )
    else:
        verified_date = verified_at

    days = max(0, (ref_today - verified_date).days)
    recent_max, aging_max, recheck_max = freshness_thresholds()
    if days <= recent_max:
        status = FRESHNESS_RECENT
    elif days <= aging_max:
        status = FRESHNESS_AGING
    elif days <= recheck_max:
        status = FRESHNESS_RECHECK
    else:
        status = FRESHNESS_OUTDATED
    return {
        "status": status,
        "label": FRESHNESS_LABELS[status],
        "days_since_verified": days,
    }


def filter_by_freshness(queryset, freshness_status, *, field="verified_at", today=None):
    """Filter a queryset of approved/current rows by freshness bucket on local dates."""
    if freshness_status not in FRESHNESS_LABELS:
        return queryset

    ref_today = today or timezone.localdate()
    recent_max, aging_max, recheck_max = freshness_thresholds()
    recent_cutoff = ref_today - timedelta(days=recent_max)
    aging_cutoff = ref_today - timedelta(days=aging_max)
    recheck_cutoff = ref_today - timedelta(days=recheck_max)

    date_lookup = f"{field}__date"
    queryset = queryset.filter(**{f"{field}__isnull": False})
    if freshness_status == FRESHNESS_RECENT:
        return queryset.filter(**{f"{date_lookup}__gte": recent_cutoff})
    if freshness_status == FRESHNESS_AGING:
        return queryset.filter(
            **{f"{date_lookup}__lt": recent_cutoff, f"{date_lookup}__gte": aging_cutoff}
        )
    if freshness_status == FRESHNESS_RECHECK:
        return queryset.filter(
            **{f"{date_lookup}__lt": aging_cutoff, f"{date_lookup}__gte": recheck_cutoff}
        )
    return queryset.filter(**{f"{date_lookup}__lt": recheck_cutoff})


def annotate_price_confirmations(queryset):
    """Annotate confirmation_count and last_confirmed_at via correlated subqueries (no join fanout)."""
    from .models import PriceConfirmation

    count_sq = (
        PriceConfirmation.objects.filter(submission_id=OuterRef("pk"))
        .values("submission")
        .annotate(cnt=Count("id"))
        .values("cnt")[:1]
    )
    latest_sq = (
        PriceConfirmation.objects.filter(submission_id=OuterRef("pk"))
        .order_by("-confirmed_at", "-id")
        .values("confirmed_at")[:1]
    )
    return queryset.annotate(
        confirmation_count=Coalesce(
            Subquery(count_sq, output_field=IntegerField()),
            Value(0),
            output_field=IntegerField(),
        ),
        last_confirmed_at=Subquery(latest_sq, output_field=DateTimeField()),
    )

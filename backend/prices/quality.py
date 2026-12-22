from datetime import timedelta
from statistics import median, quantiles

from django.conf import settings
from django.db.models import Q

from .models import PriceSubmission
from .stats import approved_prices


def outlier_note(item_id, price_riel, exclude_pk=None):
    """Explains why a price is far from the usual range, or returns '' if it looks normal.

    Never auto-rejects; moderators always see the plain-language explanation before deciding.
    """
    if not item_id or price_riel is None or price_riel <= 0:
        return ""
    prices = approved_prices(item_id)
    if exclude_pk:
        prices = prices.exclude(pk=exclude_pk)
    prices = list(prices.values_list("price_riel", flat=True))
    if len(prices) < settings.MIN_REPORTS_FOR_SUMMARY:
        return ""

    mid = median(prices)
    if mid <= 0:
        return ""

    ratio = settings.OUTLIER_RATIO
    too_high = price_riel > mid * ratio
    too_low = price_riel < mid / ratio

    if len(prices) >= settings.OUTLIER_MIN_REPORTS_FOR_IQR:
        q1, _, q3 = quantiles(prices, n=4, method="inclusive")
        spread = max(settings.OUTLIER_IQR_FACTOR * (q3 - q1), 0.5 * mid)
        too_high = too_high or price_riel > q3 + spread
        too_low = too_low or price_riel < q1 - spread

    if not (too_high or too_low):
        return ""

    count = len(prices)
    mid_rounded = round(mid)
    if too_high and abs(price_riel / 10 - mid) <= 0.3 * mid:
        return (
            f"Possible extra zero: {price_riel:,}៛ is about 10× the usual median "
            f"of {mid_rounded:,}៛ (from {count} recent reports)."
        )
    if too_high and abs(price_riel / 100 - mid) <= 0.3 * mid:
        return (
            f"Possible extra zero (100×): {price_riel:,}៛ is about 100× the usual median "
            f"of {mid_rounded:,}៛ (from {count} recent reports)."
        )
    if too_low and abs(price_riel * 10 - mid) <= 0.3 * mid:
        return (
            f"Possible missing zero: {price_riel:,}៛ is about 1/10 of the usual median "
            f"of {mid_rounded:,}៛ (from {count} recent reports)."
        )
    direction = "above" if too_high else "below"
    return (
        f"Far {direction} the usual range ({min(prices):,}–{max(prices):,}៛; "
        f"median {mid_rounded:,}៛ from {count} recent reports)."
    )


def duplicate_note(submission):
    """Explains why a price repeats another report by the same user, or returns ''.

    Matches any already-approved report (regardless of ID order) and any earlier pending report
    within DUPLICATE_WINDOW_DAYS.
    """
    window = timedelta(days=settings.DUPLICATE_WINDOW_DAYS)
    matches = PriceSubmission.objects.filter(
        user_id=submission.user_id,
        location_id=submission.location_id,
        price_riel=submission.price_riel,
        price_date__range=(submission.price_date - window, submission.price_date + window),
    ).filter(
        (Q(status=PriceSubmission.Status.APPROVED) & ~Q(pk=submission.pk))
        | (Q(status=PriceSubmission.Status.PENDING) & Q(pk__lt=submission.pk))
    )

    if submission.item_id:
        item_name = submission.item.name_en if submission.item else ""
        item_q = Q(item_id=submission.item_id)
        if item_name:
            item_q |= Q(item__isnull=True, suggested_name__iexact=item_name)
        matches = matches.filter(item_q)
    else:
        cleaned = " ".join((submission.suggested_name or "").split())
        if not cleaned:
            return ""
        matches = matches.filter(
            Q(item__isnull=True, suggested_name__iexact=cleaned)
            | Q(item__name_en__iexact=cleaned)
        )

    match = matches.order_by("pk").first()
    if match is None:
        return ""

    day_gap = abs((submission.price_date - match.price_date).days)
    gap_note = f", {day_gap} day apart" if day_gap == 1 else ""
    return (
        f"Possible duplicate of #{match.pk} ({match.status}, {match.price_date.isoformat()}{gap_note}): "
        f"same user, item, place, and price ({submission.price_riel:,}៛)."
    )


def evaluate_flags(submission):
    """Runs both checks on a pending price and saves the result. Decided prices are left alone."""
    if submission.status != PriceSubmission.Status.PENDING:
        return submission
    outlier = outlier_note(submission.item_id, submission.price_riel, exclude_pk=submission.pk)
    duplicate = duplicate_note(submission)
    submission.is_outlier = bool(outlier)
    submission.is_duplicate = bool(duplicate)
    submission.flag_note = " ".join(part for part in (outlier, duplicate) if part)[:300]
    submission.save(update_fields=["is_outlier", "is_duplicate", "flag_note"])
    return submission


def recheck_pending_duplicates_for(submission):
    """Re-evaluate pending duplicate-flagged sibling reports when a submission is rejected."""
    siblings = PriceSubmission.objects.filter(
        status=PriceSubmission.Status.PENDING,
        is_duplicate=True,
        user_id=submission.user_id,
        location_id=submission.location_id,
        price_riel=submission.price_riel,
    ).exclude(pk=submission.pk).select_related("item")
    for sibling in siblings:
        evaluate_flags(sibling)

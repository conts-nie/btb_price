from datetime import timedelta
from statistics import median, quantiles

from django.conf import settings

from .models import PriceSubmission
from .stats import approved_prices


def outlier_note(item_id, price_riel, exclude_pk=None):
    """Explains why a price is far from the usual range, or returns '' if it looks normal."""
    if not item_id:
        return ""
    prices = approved_prices(item_id)
    if exclude_pk:
        prices = prices.exclude(pk=exclude_pk)
    prices = list(prices.values_list("price_riel", flat=True))
    if len(prices) < settings.MIN_REPORTS_FOR_SUMMARY:
        return ""

    mid = median(prices)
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
    if too_high and abs(price_riel / 10 - mid) <= 0.3 * mid:
        return f"Possible extra zero: a tenth of {price_riel:,}៛ is close to the usual {round(mid):,}៛."
    if too_low and abs(price_riel * 10 - mid) <= 0.3 * mid:
        return f"Possible missing zero: ten times {price_riel:,}៛ is close to the usual {round(mid):,}៛."
    direction = "above" if too_high else "below"
    return f"Far {direction} the usual price (median {round(mid):,}៛ from {len(prices)} reports)."


def duplicate_note(submission):
    """Explains why a price repeats an earlier report by the same person, or returns ''."""
    window = timedelta(days=settings.DUPLICATE_WINDOW_DAYS)
    earlier = PriceSubmission.objects.filter(
        user_id=submission.user_id,
        location_id=submission.location_id,
        price_riel=submission.price_riel,
        price_date__range=(submission.price_date - window, submission.price_date + window),
        pk__lt=submission.pk,
    ).exclude(status=PriceSubmission.Status.REJECTED)
    if submission.item_id:
        earlier = earlier.filter(item_id=submission.item_id)
    else:
        earlier = earlier.filter(item__isnull=True, suggested_name__iexact=submission.suggested_name)
    match = earlier.order_by("pk").first()
    if match is None:
        return ""
    return f"Possible duplicate of #{match.pk}: same person, item, place and price."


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
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from statistics import mean, median, quantiles

from django.conf import settings
from django.utils import timezone

from .models import PriceSubmission


def _stale_threshold_days():
    return getattr(settings, "PRICE_STALE_DAYS", 30)


def _freshness_meta(latest_date):
    if latest_date is None:
        return None, None, False
    days_since = max(0, (timezone.localdate() - latest_date).days)
    is_stale = days_since > _stale_threshold_days()
    return latest_date.isoformat(), days_since, is_stale


def approved_prices(item_id, area_id=None, location_id=None, days=None):
    """Prices that count: approved, not flagged, and recent."""
    days = settings.PRICE_WINDOW_DAYS if days is None else days
    since = timezone.localdate() - timedelta(days=days)
    queryset = PriceSubmission.objects.filter(
        item_id=item_id,
        status=PriceSubmission.Status.APPROVED,
        is_outlier=False,
        is_duplicate=False,
        is_hidden_by_owner=False,
        price_date__gte=since,
    )
    if location_id:
        queryset = queryset.filter(location_id=location_id)
    if area_id:
        queryset = queryset.filter(location__area_id=area_id)
    return queryset


def summarize(queryset):
    rows = list(queryset.values_list("price_riel", "price_date"))
    count = len(rows)
    if count == 0:
        return {
            "count": 0,
            "min": None,
            "max": None,
            "average": None,
            "median": None,
            "latest_price_date": None,
            "oldest_price_date": None,
            "days_since_latest": None,
            "is_stale": False,
            "reliable": False,
            "min_reports": settings.MIN_REPORTS_FOR_SUMMARY,
        }
    prices = [row[0] for row in rows]
    dates = [row[1] for row in rows]
    latest = max(dates)
    oldest = min(dates)
    latest_iso, days_since, is_stale = _freshness_meta(latest)
    return {
        "count": count,
        "min": min(prices),
        "max": max(prices),
        "average": round(mean(prices)),
        "median": round(median(prices)),
        "latest_price_date": latest_iso,
        "oldest_price_date": oldest.isoformat(),
        "days_since_latest": days_since,
        "is_stale": is_stale,
        "reliable": count >= settings.MIN_REPORTS_FOR_SUMMARY and not is_stale,
        "min_reports": settings.MIN_REPORTS_FOR_SUMMARY,
    }


def fair_price(prices, quoted_riel, latest_price_date=None):
    """Label a quoted price as cheap, normal, overpriced, or unknown.

    Avoids presenting a verdict as dependable when there are too few reports
    or when the newest report is older than PRICE_STALE_DAYS.
    """
    count = len(prices)
    min_reports = settings.MIN_REPORTS_FOR_SUMMARY
    latest_iso, days_since, is_stale = _freshness_meta(latest_price_date)

    if count < min_reports:
        if count == 0:
            reason = f"No recent approved reports in the last {settings.PRICE_WINDOW_DAYS} days."
        else:
            reason = f"Not enough recent reports yet ({count} of {min_reports} needed)."
        return {
            "label": "unknown",
            "reliable": False,
            "count": count,
            "min_reports": min_reports,
            "latest_price_date": latest_iso,
            "days_since_latest": days_since,
            "is_stale": is_stale,
            "reason": reason,
        }

    q1, _, q3 = quantiles(prices, n=4, method="inclusive")
    mid = median(prices)
    tolerance = max(0.5 * (q3 - q1), 0.10 * mid)
    low, high = q1 - tolerance, q3 + tolerance

    if quoted_riel < low:
        label = "cheap"
    elif quoted_riel > high:
        label = "overpriced"
    else:
        label = "normal"

    result = {
        "label": "unknown" if is_stale else label,
        "reliable": not is_stale,
        "count": count,
        "min_reports": min_reports,
        "median": round(mid),
        "normal_range": {"low": round(low), "high": round(high)},
        "difference_from_median_percent": round((quoted_riel - mid) / mid * 100),
        "latest_price_date": latest_iso,
        "days_since_latest": days_since,
        "is_stale": is_stale,
    }
    if is_stale:
        result["reason"] = (
            f"Newest report is {days_since} days old. Submit a recent price for a dependable check."
        )
    return result


def parse_quoted_price(raw, currency="KHR"):
    """Turn what a visitor typed into whole riel, or raise ValueError with a friendly message."""
    try:
        price = Decimal(str(raw).strip())
    except (InvalidOperation, ValueError):
        raise ValueError("Enter a price above 0.")
    if not price.is_finite() or price <= 0:
        raise ValueError("Enter a price above 0.")
    currency = (currency or "KHR").upper()
    if currency == "USD":
        price = price * settings.USD_TO_KHR
    elif currency != "KHR":
        raise ValueError("Currency must be KHR or USD.")
    quoted = int(price.quantize(Decimal("1")))
    if quoted < 1 or quoted > 100_000_000:
        raise ValueError("That price is out of range.")
    return quoted

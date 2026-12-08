from datetime import timedelta
from statistics import mean, median, quantiles
from django.conf import settings
from django.utils import timezone
from .models import PriceSubmission
from decimal import Decimal, InvalidOperation


def approved_prices(item_id, area_id=None, location_id=None, days=None):
    """Prices that count: approved, not flagged, and recent."""
    days = settings.PRICE_WINDOW_DAYS if days is None else days
    since = timezone.localdate() - timedelta(days=days)
    queryset = PriceSubmission.objects.filter(
        item_id=item_id,
        status=PriceSubmission.Status.APPROVED,
        is_outlier=False,
        is_duplicate=False,
        price_date__gte=since,
    )
    if location_id:
        queryset = queryset.filter(location_id=location_id)
    if area_id:
        queryset = queryset.filter(location__area_id=area_id)
    return queryset


def summarize(queryset):
    prices = list(queryset.values_list("price_riel", flat=True))
    count = len(prices)
    if count == 0:
        return {"count": 0, "min": None, "max": None,
                "average": None, "median": None, "reliable": False}
    return {
        "count": count,
        "min": min(prices),
        "max": max(prices),
        "average": round(mean(prices)),
        "median": round(median(prices)),
        "reliable": count >= settings.MIN_REPORTS_FOR_SUMMARY,
    }
def fair_price(prices, quoted_riel):
    """Label a quoted price as cheap, normal, or overpriced."""
    count = len(prices)
    if count < settings.MIN_REPORTS_FOR_SUMMARY:
        return {"label": "unknown", "count": count, "reason": "Not enough reports yet."}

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

    return {
        "label": label,
        "count": count,
        "median": round(mid),
        "normal_range": {"low": round(low), "high": round(high)},
        "difference_from_median_percent": round((quoted_riel - mid) / mid * 100),
    }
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
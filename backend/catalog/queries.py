from datetime import timedelta

from django.conf import settings
from django.db.models import Avg, Count, F, Max, Min, OuterRef, Q, Subquery
from django.utils import timezone

from prices.models import PriceSubmission, SubmissionPhoto

from .models import Item


def items_with_prices(category=None, area=None, location=None, search="", sort=None):
    """Active items, each with the range of its valid prices (approved, recent, not flagged)."""
    since = timezone.localdate() - timedelta(days=settings.PRICE_WINDOW_DAYS)
    valid = Q(
        submissions__status=PriceSubmission.Status.APPROVED,
        submissions__is_outlier=False,
        submissions__is_duplicate=False,
        submissions__price_date__gte=since,
    )
    if location:
        valid &= Q(submissions__location_id=location)
    if area:
        valid &= Q(submissions__location__area_id=area)

    photo_subquery = (
        SubmissionPhoto.objects.filter(
            submission__item_id=OuterRef("pk"),
            submission__status=PriceSubmission.Status.APPROVED,
            submission__is_outlier=False,
            submission__is_duplicate=False,
        )
        .order_by("-submission__price_date", "-submission__created_at", "uploaded_at")
        .values("image")[:1]
    )

    queryset = (
        Item.objects.filter(is_active=True)
        .select_related("category", "unit")
        .annotate(
            report_count=Count("submissions", filter=valid),
            min_price=Min("submissions__price_riel", filter=valid),
            max_price=Max("submissions__price_riel", filter=valid),
            avg_price=Avg("submissions__price_riel", filter=valid),
            latest_price_date=Max("submissions__price_date", filter=valid),
            latest_photo_path=Subquery(photo_subquery),
        )
    )
    if category:
        queryset = queryset.filter(category_id=category)

    search = (search or "").strip()[:100]
    if search:
        queryset = queryset.filter(Q(name_en__icontains=search) | Q(name_km__icontains=search))

    if sort == "price_asc":
        return queryset.order_by(F("avg_price").asc(nulls_last=True), "name_en")
    if sort == "price_desc":
        return queryset.order_by(F("avg_price").desc(nulls_last=True), "name_en")
    if sort == "popular":
        return queryset.order_by("-report_count", "name_en")
    if sort == "latest":
        return queryset.order_by(F("latest_price_date").desc(nulls_last=True), "name_en")
    return queryset.order_by("name_en")
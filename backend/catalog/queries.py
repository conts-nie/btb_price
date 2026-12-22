from datetime import timedelta

from django.conf import settings
from django.db.models import (
    Avg,
    Case,
    Count,
    DateTimeField,
    F,
    FloatField,
    IntegerField,
    Max,
    Min,
    OuterRef,
    Q,
    Subquery,
    Value,
    When,
)
from django.db.models.functions import Coalesce
from django.utils import timezone

from prices.models import PriceSubmission, SubmissionPhoto

from .models import Item, ItemRating


def round_rating(value):
    """Round an average rating to 1 decimal place, or return None."""
    return round(float(value), 1) if value is not None else None


def is_top_rated_rating(rating_avg, rating_count):
    """True when an item meets both the minimum rating count and minimum average."""
    return bool(
        rating_count >= settings.MIN_RATINGS_FOR_TOP
        and rating_avg is not None
        and float(rating_avg) >= settings.TOP_RATED_MIN_AVG
    )


def get_item_rating_stats(item, user=None, include_breakdown=False):
    """Compute item rating aggregates (and optional 5->1 breakdown) in minimal queries."""
    grouped = ItemRating.objects.filter(item=item).values("stars").annotate(count=Count("id"))
    breakdown = {str(star): 0 for star in range(5, 0, -1)}
    total_stars = 0
    rating_count = 0
    for row in grouped:
        stars = int(row["stars"])
        count = int(row["count"])
        if str(stars) in breakdown:
            breakdown[str(stars)] = count
        total_stars += stars * count
        rating_count += count

    raw_avg = (total_stars / rating_count) if rating_count else None
    my_rating = None
    if user is not None and getattr(user, "is_authenticated", False):
        my_rating = (
            ItemRating.objects.filter(item=item, user=user).values_list("stars", flat=True).first()
        )

    result = {
        "my_rating": int(my_rating) if my_rating is not None else None,
        "rating_avg": round_rating(raw_avg),
        "rating_count": rating_count,
        "is_top_rated": is_top_rated_rating(raw_avg, rating_count),
    }
    if include_breakdown:
        result["rating_breakdown"] = breakdown
    return result


def items_with_prices(
    category=None,
    area=None,
    location=None,
    search="",
    sort=None,
    user=None,
    min_rating=None,
):
    """Active items, each with the range of its valid prices and item ratings."""
    since = timezone.localdate() - timedelta(days=settings.PRICE_WINDOW_DAYS)
    valid = Q(
        submissions__status=PriceSubmission.Status.APPROVED,
        submissions__is_outlier=False,
        submissions__is_duplicate=False,
        submissions__is_hidden_by_owner=False,
        submissions__price_date__gte=since,
    )
    if location:
        valid &= Q(submissions__location_id=location)
    if area:
        valid &= Q(submissions__location__area_id=area)

    photo_filters = {
        "submission__item_id": OuterRef("pk"),
        "submission__status": PriceSubmission.Status.APPROVED,
        "submission__is_outlier": False,
        "submission__is_duplicate": False,
        "submission__is_hidden_by_owner": False,
        "submission__price_date__gte": since,
    }
    if location:
        photo_filters["submission__location_id"] = location
    if area:
        photo_filters["submission__location__area_id"] = area

    photo_subquery = (
        SubmissionPhoto.objects.filter(**photo_filters)
        .order_by("-submission__price_date", "-submission__created_at", "uploaded_at")
        .values("image")[:1]
    )

    description_filters = {
        "item_id": OuterRef("pk"),
        "status": PriceSubmission.Status.APPROVED,
        "is_outlier": False,
        "is_duplicate": False,
        "is_hidden_by_owner": False,
        "price_date__gte": since,
    }
    if location:
        description_filters["location_id"] = location
    if area:
        description_filters["location__area_id"] = area

    description_subquery = (
        PriceSubmission.objects.filter(**description_filters)
        .exclude(description="")
        .order_by("-price_date", "-created_at")
        .values("description")[:1]
    )

    # Latest verified_at across current approved prices (no 90-day cutoff so aging items keep freshness status).
    latest_verified_filters = {
        "item_id": OuterRef("pk"),
        "status": PriceSubmission.Status.APPROVED,
        "price_status": PriceSubmission.PriceStatus.CURRENT,
        "is_outlier": False,
        "is_duplicate": False,
        "is_hidden_by_owner": False,
    }
    if location:
        latest_verified_filters["location_id"] = location
    if area:
        latest_verified_filters["location__area_id"] = area
    latest_verified_subquery = (
        PriceSubmission.objects.filter(**latest_verified_filters)
        .order_by(F("verified_at").desc(nulls_last=True), "-created_at")
        .values("verified_at")[:1]
    )

    # Correlated subqueries keep ItemRating independent from submissions so reverse joins never multiply rows.
    rating_avg_subquery = (
        ItemRating.objects.filter(item_id=OuterRef("pk"))
        .values("item")
        .annotate(avg=Avg("stars", output_field=FloatField()))
        .values("avg")[:1]
    )
    rating_count_subquery = (
        ItemRating.objects.filter(item_id=OuterRef("pk"))
        .values("item")
        .annotate(cnt=Count("id"))
        .values("cnt")[:1]
    )
    if user is not None and getattr(user, "is_authenticated", False):
        my_rating_expr = Subquery(
            ItemRating.objects.filter(item_id=OuterRef("pk"), user_id=user.pk).values("stars")[:1],
            output_field=IntegerField(),
        )
    else:
        my_rating_expr = Value(None, output_field=IntegerField())

    queryset = (
        Item.objects.filter(is_active=True)
        .select_related("category", "unit")
        .annotate(
            report_count=Count("submissions", filter=valid),
            min_price=Min("submissions__price_riel", filter=valid),
            max_price=Max("submissions__price_riel", filter=valid),
            avg_price=Avg("submissions__price_riel", filter=valid),
            latest_price_date=Max("submissions__price_date", filter=valid),
            latest_verified_at=Subquery(latest_verified_subquery, output_field=DateTimeField()),
            latest_photo_path=Subquery(photo_subquery),
            latest_description=Subquery(description_subquery),
            rating_avg=Subquery(rating_avg_subquery, output_field=FloatField()),
            rating_count=Coalesce(
                Subquery(rating_count_subquery, output_field=IntegerField()),
                Value(0),
                output_field=IntegerField(),
            ),
            my_rating=my_rating_expr,
        )
    )
    if category:
        queryset = queryset.filter(category_id=category)

    if min_rating is not None:
        queryset = queryset.filter(
            rating_count__gte=settings.MIN_RATINGS_FOR_TOP,
            rating_avg__gte=min_rating,
        )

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
    if sort == "top_rated":
        meets_threshold = Case(
            When(rating_count__gte=settings.MIN_RATINGS_FOR_TOP, then=Value(0)),
            default=Value(1),
            output_field=IntegerField(),
        )
        return queryset.order_by(
            meets_threshold,
            F("rating_avg").desc(nulls_last=True),
            F("rating_count").desc(nulls_last=True),
            "name_en",
        )
    return queryset.order_by("name_en")
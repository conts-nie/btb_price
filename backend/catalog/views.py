from django.conf import settings
from django.db import transaction
from django.db.models import Avg, Count, F, Max, Min, Prefetch, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from prices.freshness import annotate_price_confirmations
from prices.models import PriceConfirmation, PriceLike, PriceSubmission, SubmissionPhoto
from prices.serializers import PriceHistoryRecordSerializer, PublicPriceSerializer
from prices.stats import approved_prices, summarize
from .queries import get_item_rating_stats, items_with_prices

from .models import Area, Category, Item, ItemRating, Location, Unit
from .serializers import (
    AreaSerializer,
    CategorySerializer,
    ItemListSerializer,
    ItemRatingSerializer,
    LocationSerializer,
    UnitSerializer,
)


def int_param(request, key):
    value = request.query_params.get(key)
    if value in (None, ""):
        return None
    if not value.isdigit():
        raise ValidationError({key: "Must be a number."})
    return int(value)


class CategoryListView(generics.ListAPIView):
    queryset = Category.objects.annotate(
        item_count=Count("items", filter=Q(items__is_active=True))
    )
    serializer_class = CategorySerializer
    permission_classes = [AllowAny]
    pagination_class = None


class UnitListView(generics.ListAPIView):
    queryset = Unit.objects.all()
    serializer_class = UnitSerializer
    permission_classes = [AllowAny]
    pagination_class = None


class AreaListView(generics.ListAPIView):
    queryset = Area.objects.all()
    serializer_class = AreaSerializer
    permission_classes = [AllowAny]
    pagination_class = None


class LocationListView(generics.ListAPIView):
    """Approved places. ?area=<id>, ?search=<text>"""

    serializer_class = LocationSerializer
    permission_classes = [AllowAny]
    pagination_class = None

    def get_queryset(self):
        queryset = Location.objects.filter(is_approved=True).select_related("area")
        area = int_param(self.request, "area")
        if area:
            queryset = queryset.filter(area_id=area)
        search = self.request.query_params.get("search", "").strip()[:100]
        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(address__icontains=search))
        return queryset


class ItemListView(generics.ListAPIView):
    """
    Items with their price range and ratings.
    ?category=<id> ?area=<id> ?location=<id> ?search=<text>
    ?sort=price_asc|price_desc|popular|latest|top_rated ?min_rating=<1-5>
    """

    serializer_class = ItemListSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        request = self.request
        min_rating = int_param(request, "min_rating")
        if min_rating is not None and not 1 <= min_rating <= 5:
            raise ValidationError({"min_rating": "Must be between 1 and 5."})
        user = request.user if request.user.is_authenticated else None
        return items_with_prices(
            category=int_param(request, "category"),
            area=int_param(request, "area"),
            location=int_param(request, "location"),
            search=request.query_params.get("search", ""),
            sort=request.query_params.get("sort"),
            user=user,
            min_rating=min_rating,
        )


class ItemDetailView(APIView):
    """One item: full summary, daily price history, and recent approved prices. ?area=<id> ?location=<id>"""

    permission_classes = [AllowAny]

    def get(self, request, pk):
        item = get_object_or_404(
            Item.objects.select_related("category", "unit"), pk=pk, is_active=True
        )
        area = int_param(request, "area")
        location = int_param(request, "location")

        prices = approved_prices(item.id, area, location)
        recent = list(
            annotate_price_confirmations(
                prices.select_related("location", "location__area")
                .prefetch_related(
                    Prefetch("photos", queryset=SubmissionPhoto.objects.order_by("uploaded_at"))
                )
                .annotate(
                    like_count=Count("likes", distinct=True),
                    comment_count=Count("comments", distinct=True),
                )
            ).order_by("-price_date", "-created_at")[:10]
        )

        # Current & historical approved records (no 90-day cutoff so old prices retain freshness & history).
        all_approved = PriceSubmission.objects.filter(
            item_id=item.id,
            status=PriceSubmission.Status.APPROVED,
            is_outlier=False,
            is_duplicate=False,
            is_hidden_by_owner=False,
        )
        if location:
            all_approved = all_approved.filter(location_id=location)
        if area:
            all_approved = all_approved.filter(location__area_id=area)

        current_rows = list(
            annotate_price_confirmations(
                all_approved.filter(price_status=PriceSubmission.PriceStatus.CURRENT)
                .select_related("location", "location__area")
                .prefetch_related(
                    Prefetch("photos", queryset=SubmissionPhoto.objects.order_by("uploaded_at"))
                )
                .annotate(
                    like_count=Count("likes", distinct=True),
                    comment_count=Count("comments", distinct=True),
                )
            ).order_by(F("verified_at").desc(nulls_last=True), "-price_date", "-id")
        )

        history_qs = all_approved.filter(
            price_status__in=(
                PriceSubmission.PriceStatus.CURRENT,
                PriceSubmission.PriceStatus.OUTDATED,
            )
        )
        price_history_count = history_qs.count()
        history_records = list(
            annotate_price_confirmations(
                history_qs.select_related("location", "location__area")
            ).order_by(F("verified_at").desc(nulls_last=True), "-price_date", "-id")[:50]
        )

        liked_ids = set()
        confirmed_ids = set()
        all_ids = {
            row.pk for row in (*recent, *current_rows, *history_records)
        }
        if request.user.is_authenticated and all_ids:
            liked_ids = set(
                PriceLike.objects.filter(
                    user=request.user, submission_id__in=all_ids
                ).values_list("submission_id", flat=True)
            )
            confirmed_ids = set(
                PriceConfirmation.objects.filter(
                    user=request.user, submission_id__in=all_ids
                ).values_list("submission_id", flat=True)
            )

        history_rows = (
            prices.values("price_date")
            .annotate(
                min_price=Min("price_riel"),
                max_price=Max("price_riel"),
                avg_price=Avg("price_riel"),
                count=Count("id"),
            )
            .order_by("price_date")
        )
        price_history = [
            {
                "date": row["price_date"].isoformat(),
                "min_price": row["min_price"],
                "max_price": row["max_price"],
                "average_price": round(row["avg_price"]),
                "count": row["count"],
            }
            for row in history_rows
        ]

        rating_stats = get_item_rating_stats(item, user=request.user, include_breakdown=True)

        serializer_ctx = {
            "request": request,
            "liked_ids": liked_ids,
            "confirmed_ids": confirmed_ids,
        }
        serialized_current = PublicPriceSerializer(
            current_rows, many=True, context=serializer_ctx
        ).data

        return Response({
            "id": item.id,
            "name_en": item.name_en,
            "name_km": item.name_km,
            "category": item.category_id,
            "category_name": item.category.name_en,
            "category_name_km": item.category.name_km,
            "unit": item.unit_id,
            "unit_name": item.unit.name_en,
            "unit_name_km": item.unit.name_km,
            "window_days": settings.PRICE_WINDOW_DAYS,
            "summary": summarize(prices),
            "current_price": serialized_current[0] if serialized_current else None,
            "current_prices": serialized_current,
            "price_history": price_history,
            "price_history_records": PriceHistoryRecordSerializer(
                history_records, many=True, context=serializer_ctx
            ).data,
            "price_history_count": price_history_count,
            "recent_prices": PublicPriceSerializer(
                recent,
                many=True,
                context=serializer_ctx,
            ).data,
            **rating_stats,
        })


class ItemRatingView(APIView):
    """Authenticated users create, update, or remove their 1-5 star rating for an active item."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "rate"

    def post(self, request, pk):
        item = get_object_or_404(Item, pk=pk, is_active=True)
        serializer = ItemRatingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        stars = serializer.validated_data["stars"]
        with transaction.atomic():
            ItemRating.objects.update_or_create(
                item=item,
                user=request.user,
                defaults={"stars": stars},
            )
        return Response(get_item_rating_stats(item, user=request.user))

    def delete(self, request, pk):
        item = get_object_or_404(Item, pk=pk, is_active=True)
        ItemRating.objects.filter(item=item, user=request.user).delete()
        return Response(get_item_rating_stats(item, user=request.user))
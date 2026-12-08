from django.conf import settings
from django.db.models import Avg, Count, Max, Min, Prefetch, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from prices.models import PriceLike, SubmissionPhoto
from prices.serializers import PublicPriceSerializer
from prices.stats import approved_prices, summarize
from .queries import items_with_prices

from .models import Area, Category, Item, Location, Unit
from .serializers import (
    AreaSerializer,
    CategorySerializer,
    ItemListSerializer,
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
    Items with their price range.
    ?category=<id> ?area=<id> ?location=<id> ?search=<text> ?sort=price_asc|price_desc|popular|latest
    """

    serializer_class = ItemListSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        request = self.request
        return items_with_prices(
            category=int_param(request, "category"),
            area=int_param(request, "area"),
            location=int_param(request, "location"),
            search=request.query_params.get("search", ""),
            sort=request.query_params.get("sort"),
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
            prices.select_related("location", "location__area")
            .prefetch_related(
                Prefetch("photos", queryset=SubmissionPhoto.objects.order_by("uploaded_at"))
            )
            .annotate(
                like_count=Count("likes", distinct=True),
                comment_count=Count("comments", distinct=True),
            )
            .order_by("-price_date", "-created_at")[:10]
        )
        liked_ids = set()
        if request.user.is_authenticated and recent:
            liked_ids = set(
                PriceLike.objects.filter(
                    user=request.user, submission_id__in=[row.pk for row in recent]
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
            "price_history": price_history,
            "recent_prices": PublicPriceSerializer(
                recent,
                many=True,
                context={"request": request, "liked_ids": liked_ids},
            ).data,
        })
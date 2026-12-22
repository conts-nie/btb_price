from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import Count, F, Max, Prefetch, ProtectedError, Q, RestrictedError
from django.db.models.functions import TruncDate
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsModerator
from bookings.models import DestinationRequest
from catalog.models import Area, Category, Item, Location, Unit
from catalog.queries import items_with_prices
from catalog.serializers import CategorySerializer, ItemListSerializer
from prices.freshness import (
    FRESHNESS_AGING,
    FRESHNESS_OUTDATED,
    FRESHNESS_RECENT,
    FRESHNESS_RECHECK,
    annotate_price_confirmations,
    filter_by_freshness,
)
from prices.models import (
    ModerationReview,
    PriceComment,
    PriceConfirmation,
    PriceLike,
    PriceSubmission,
    SubmissionPhoto,
)
from prices.serializers import (
    AdminConfirmationSerializer,
    AdminPriceRecordSerializer,
    LatestPriceSerializer,
    QueueSerializer,
)

from .api_serializers import (
    BannerSerializer,
    ManageAreaSerializer,
    ManageCategorySerializer,
    ManageCommentSerializer,
    ManageItemSerializer,
    ManageLocationSerializer,
    ManageUnitSerializer,
    ManageUserSerializer,
)
from .models import Banner

User = get_user_model()
Status = PriceSubmission.Status
CHART_DAYS = 14


class ProtectedDeleteMixin:
    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        try:
            self.perform_destroy(instance)
        except (ProtectedError, RestrictedError):
            return Response(
                {"detail": f'"{instance}" cannot be deleted because other records still use it.'},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class PublicBannerListView(generics.ListAPIView):
    queryset = Banner.objects.filter(is_active=True)
    serializer_class = BannerSerializer
    permission_classes = [AllowAny]
    pagination_class = None


class HomeSummaryView(APIView):
    """Public homepage aggregate: stats, banners, categories, latest prices, popular items."""

    permission_classes = [AllowAny]

    def get(self, request):
        approved = PriceSubmission.objects.filter(
            status=Status.APPROVED,
            is_outlier=False,
            is_duplicate=False,
            is_hidden_by_owner=False,
        )
        contributors = (
            User.objects.filter(
                submissions__status=Status.APPROVED,
                submissions__is_outlier=False,
                submissions__is_duplicate=False,
                submissions__is_hidden_by_owner=False,
            )
            .distinct()
            .count()
        )
        stats = {
            "prices": approved.count(),
            "items": Item.objects.filter(is_active=True).count(),
            "places": Location.objects.filter(is_approved=True).count(),
            "contributors": contributors,
        }

        banners = Banner.objects.filter(is_active=True)
        categories = Category.objects.annotate(
            item_count=Count("items", filter=Q(items__is_active=True))
        )

        since = timezone.localdate() - timedelta(days=settings.PRICE_WINDOW_DAYS)
        latest = list(
            annotate_price_confirmations(
                approved.filter(item__isnull=False, price_date__gte=since)
                .select_related("item", "item__category", "item__unit", "location", "location__area")
                .prefetch_related(
                    Prefetch("photos", queryset=SubmissionPhoto.objects.order_by("uploaded_at"))
                )
                .annotate(
                    like_count=Count("likes", distinct=True),
                    comment_count=Count("comments", distinct=True),
                )
            ).order_by("-created_at")[:6]
        )
        liked_ids = set()
        confirmed_ids = set()
        if request.user.is_authenticated and latest:
            latest_ids = [row.pk for row in latest]
            liked_ids = set(
                PriceLike.objects.filter(
                    user=request.user, submission_id__in=latest_ids
                ).values_list("submission_id", flat=True)
            )
            confirmed_ids = set(
                PriceConfirmation.objects.filter(
                    user=request.user, submission_id__in=latest_ids
                ).values_list("submission_id", flat=True)
            )

        user = request.user if request.user.is_authenticated else None
        popular = list(items_with_prices(sort="popular", user=user)[:6])
        top_rated = list(
            items_with_prices(
                sort="top_rated",
                min_rating=settings.TOP_RATED_MIN_AVG,
                user=user,
            )[:6]
        )

        return Response({
            "stats": stats,
            "usd_rate": settings.USD_TO_KHR,
            "banners": BannerSerializer(banners, many=True, context={"request": request}).data,
            "categories": CategorySerializer(categories, many=True, context={"request": request}).data,
            "latest_prices": LatestPriceSerializer(
                latest,
                many=True,
                context={"request": request, "liked_ids": liked_ids, "confirmed_ids": confirmed_ids},
            ).data,
            "popular_items": ItemListSerializer(
                popular, many=True, context={"request": request}
            ).data,
            "top_rated_items": ItemListSerializer(
                top_rated, many=True, context={"request": request}
            ).data,
        })


class ManageDashboardView(APIView):
    permission_classes = [IsModerator]

    def get(self, request):
        today = timezone.localdate()
        first_day = today - timedelta(days=CHART_DAYS - 1)
        todays = PriceSubmission.objects.filter(created_at__date=today)
        pending = PriceSubmission.objects.filter(status=Status.PENDING)

        rows = (
            PriceSubmission.objects.filter(created_at__date__gte=first_day)
            .annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(total=Count("id"))
        )
        by_day = {row["day"]: row["total"] for row in rows}
        days = [first_day + timedelta(days=i) for i in range(CHART_DAYS)]

        latest_pending = annotate_price_confirmations(
            pending.select_related(
                "item", "item__category", "category", "location", "location__area", "user", "verified_by"
            )
            .prefetch_related(
                "photos",
                Prefetch(
                    "reviews",
                    queryset=ModerationReview.objects.select_related("reviewer").order_by("-reviewed_at"),
                ),
            )
        ).order_by("-created_at")[:5]

        queue_counts = pending.aggregate(
            all=Count("id"),
            flagged=Count("id", filter=Q(is_outlier=True) | Q(is_duplicate=True)),
            outlier=Count("id", filter=Q(is_outlier=True)),
            duplicate=Count("id", filter=Q(is_duplicate=True)),
            item=Count("id", filter=Q(item__isnull=True)),
            place=Count("id", filter=Q(location__is_approved=False)),
        )

        # Current approved prices freshness summary (no 90-day cutoff).
        current_prices_qs = PriceSubmission.objects.filter(
            status=Status.APPROVED,
            price_status=PriceSubmission.PriceStatus.CURRENT,
            is_outlier=False,
            is_duplicate=False,
            is_hidden_by_owner=False,
            item__isnull=False,
        )
        freshness_counts = {
            FRESHNESS_RECENT: filter_by_freshness(current_prices_qs, FRESHNESS_RECENT, today=today).count(),
            FRESHNESS_AGING: filter_by_freshness(current_prices_qs, FRESHNESS_AGING, today=today).count(),
            FRESHNESS_RECHECK: filter_by_freshness(current_prices_qs, FRESHNESS_RECHECK, today=today).count(),
            FRESHNESS_OUTDATED: filter_by_freshness(current_prices_qs, FRESHNESS_OUTDATED, today=today).count(),
        }

        annotated_current = annotate_price_confirmations(
            current_prices_qs.select_related("item", "location", "location__area", "user", "verified_by")
        )
        needs_rechecking = list(
            filter_by_freshness(annotated_current, FRESHNESS_RECHECK, today=today)
            .order_by("verified_at", "id")[:10]
        )
        possibly_outdated = list(
            filter_by_freshness(annotated_current, FRESHNESS_OUTDATED, today=today)
            .order_by("verified_at", "id")[:10]
        )

        confirmations_qs = PriceConfirmation.objects.select_related(
            "user", "submission", "submission__item", "submission__location"
        )
        confirmations_total = confirmations_qs.count()
        confirmations_7d = confirmations_qs.filter(
            confirmed_at__gte=timezone.now() - timedelta(days=7)
        ).count()
        recent_confirmations = list(confirmations_qs.order_by("-confirmed_at", "-id")[:10])

        return Response({
            "total_users": User.objects.count(),
            "new_users_today": User.objects.filter(date_joined__date=today).count(),
            "verified_users": User.objects.filter(phone_verified=True).count(),
            "submissions_today": todays.count(),
            "submitters_today": todays.values("user").distinct().count(),
            "pending_count": queue_counts["all"],
            "flagged_pending": queue_counts["flagged"],
            "pending_destination_requests": DestinationRequest.objects.filter(
                status=DestinationRequest.Status.PENDING
            ).count(),
            "approved_total": PriceSubmission.objects.filter(status=Status.APPROVED).count(),
            "queue_counts": queue_counts,
            "freshness_counts": freshness_counts,
            "confirmations_total": confirmations_total,
            "confirmations_7d": confirmations_7d,
            "needs_rechecking": AdminPriceRecordSerializer(
                needs_rechecking, many=True, context={"request": request}
            ).data,
            "possibly_outdated": AdminPriceRecordSerializer(
                possibly_outdated, many=True, context={"request": request}
            ).data,
            "recent_confirmations": AdminConfirmationSerializer(
                recent_confirmations, many=True, context={"request": request}
            ).data,
            "chart": [
                {"date": d.isoformat(), "label": d.strftime("%d %b"), "count": by_day.get(d, 0)}
                for d in days
            ],
            "latest_pending": QueueSerializer(
                latest_pending, many=True, context={"request": request}
            ).data,
        })


class ManagePriceHistoryView(generics.ListAPIView):
    """Moderator-only paginated price history filterable by item, location, price_status, freshness, and query."""

    serializer_class = AdminPriceRecordSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        queryset = annotate_price_confirmations(
            PriceSubmission.objects.select_related(
                "item", "location", "location__area", "user", "verified_by"
            )
        )
        item_id = self.request.query_params.get("item")
        if item_id and item_id.isdigit():
            queryset = queryset.filter(item_id=int(item_id))
        location_id = self.request.query_params.get("location")
        if location_id and location_id.isdigit():
            queryset = queryset.filter(location_id=int(location_id))
        price_status = self.request.query_params.get("price_status")
        if price_status in PriceSubmission.PriceStatus.values:
            queryset = queryset.filter(price_status=price_status)
        freshness = self.request.query_params.get("freshness")
        if freshness:
            queryset = filter_by_freshness(
                queryset.filter(status=Status.APPROVED), freshness
            )
        search = self.request.query_params.get("q", "").strip()[:100]
        if search:
            queryset = queryset.filter(
                Q(item__name_en__icontains=search)
                | Q(item__name_km__icontains=search)
                | Q(location__name__icontains=search)
                | Q(user__username__icontains=search)
            )
        return queryset.order_by(F("verified_at").desc(nulls_last=True), "-created_at", "-id")


class ManageConfirmationListView(generics.ListAPIView):
    """Moderator-only paginated visitor price confirmation activity."""

    serializer_class = AdminConfirmationSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        queryset = PriceConfirmation.objects.select_related(
            "user", "submission", "submission__item", "submission__location"
        )
        item_id = self.request.query_params.get("item")
        if item_id and item_id.isdigit():
            queryset = queryset.filter(submission__item_id=int(item_id))
        submission_id = self.request.query_params.get("submission")
        if submission_id and submission_id.isdigit():
            queryset = queryset.filter(submission_id=int(submission_id))
        return queryset.order_by("-confirmed_at", "-id")


class ManageCategoryListCreateView(generics.ListCreateAPIView):
    serializer_class = ManageCategorySerializer
    permission_classes = [IsModerator]
    pagination_class = None

    def get_queryset(self):
        return Category.objects.annotate(item_count=Count("items")).order_by("name_en")


class ManageCategoryDetailView(ProtectedDeleteMixin, generics.RetrieveUpdateDestroyAPIView):
    queryset = Category.objects.all()
    serializer_class = ManageCategorySerializer
    permission_classes = [IsModerator]


class ManageUnitListCreateView(generics.ListCreateAPIView):
    queryset = Unit.objects.all().order_by("name_en")
    serializer_class = ManageUnitSerializer
    permission_classes = [IsModerator]
    pagination_class = None


class ManageUnitDetailView(ProtectedDeleteMixin, generics.RetrieveUpdateDestroyAPIView):
    queryset = Unit.objects.all()
    serializer_class = ManageUnitSerializer
    permission_classes = [IsModerator]


class ManageItemListCreateView(generics.ListCreateAPIView):
    serializer_class = ManageItemSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        queryset = Item.objects.select_related("category", "unit").order_by("name_en")
        search = self.request.query_params.get("q", "").strip()
        if search:
            queryset = queryset.filter(Q(name_en__icontains=search) | Q(name_km__icontains=search))
        category = self.request.query_params.get("category")
        if category and category.isdigit():
            queryset = queryset.filter(category_id=int(category))
        active = self.request.query_params.get("active")
        if active == "false":
            queryset = queryset.filter(is_active=False)
        elif active == "true":
            queryset = queryset.filter(is_active=True)
        return queryset


class ManageItemDetailView(ProtectedDeleteMixin, generics.RetrieveUpdateDestroyAPIView):
    queryset = Item.objects.select_related("category", "unit")
    serializer_class = ManageItemSerializer
    permission_classes = [IsModerator]


class ManageAreaListCreateView(generics.ListCreateAPIView):
    queryset = Area.objects.all().order_by("name")
    serializer_class = ManageAreaSerializer
    permission_classes = [IsModerator]
    pagination_class = None


class ManageAreaDetailView(ProtectedDeleteMixin, generics.RetrieveUpdateDestroyAPIView):
    queryset = Area.objects.all()
    serializer_class = ManageAreaSerializer
    permission_classes = [IsModerator]


class ManageLocationListCreateView(generics.ListCreateAPIView):
    serializer_class = ManageLocationSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        queryset = Location.objects.select_related("area").order_by("name")
        search = self.request.query_params.get("q", "").strip()
        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(address__icontains=search))
        approved = self.request.query_params.get("approved")
        if approved == "false":
            queryset = queryset.filter(is_approved=False)
        elif approved == "true":
            queryset = queryset.filter(is_approved=True)
        return queryset


class ManageLocationDetailView(ProtectedDeleteMixin, generics.RetrieveUpdateDestroyAPIView):
    queryset = Location.objects.select_related("area")
    serializer_class = ManageLocationSerializer
    permission_classes = [IsModerator]


class ManageBannerListCreateView(generics.ListCreateAPIView):
    queryset = Banner.objects.all()
    serializer_class = BannerSerializer
    permission_classes = [IsModerator]
    pagination_class = None

    def perform_create(self, serializer):
        if "sort_order" not in serializer.validated_data:
            top = Banner.objects.aggregate(top=Max("sort_order"))["top"]
            serializer.save(sort_order=0 if top is None else top + 1)
        else:
            serializer.save()


class ManageBannerDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Banner.objects.all()
    serializer_class = BannerSerializer
    permission_classes = [IsModerator]

    def perform_update(self, serializer):
        old_image = serializer.instance.image.name
        banner = serializer.save()
        if old_image and old_image != banner.image.name:
            banner.image.storage.delete(old_image)

    def perform_destroy(self, instance):
        if instance.image:
            instance.image.delete(save=False)
        instance.delete()


class ManageUserListView(generics.ListAPIView):
    serializer_class = ManageUserSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        queryset = User.objects.annotate(
            submission_total=Count("submissions", distinct=True),
            approved_total=Count(
                "submissions",
                filter=Q(submissions__status=Status.APPROVED),
                distinct=True,
            ),
        ).order_by("-date_joined")

        user_filter = self.request.query_params.get("filter", "all")
        if user_filter == "verified":
            queryset = queryset.filter(phone_verified=True)
        elif user_filter == "unverified":
            queryset = queryset.filter(phone_verified=False)
        elif user_filter == "moderators":
            queryset = queryset.filter(Q(is_superuser=True) | Q(role="admin"))

        search = self.request.query_params.get("q", "").strip()
        if search:
            queryset = queryset.filter(
                Q(username__icontains=search)
                | Q(phone__icontains=search)
                | Q(email__icontains=search)
            )
        return queryset


class ManageUserToggleActiveView(APIView):
    permission_classes = [IsModerator]

    def post(self, request, pk):
        person = get_object_or_404(User, pk=pk)
        if person.pk == request.user.pk:
            return Response(
                {"detail": "You cannot deactivate your own account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if person.is_superuser:
            return Response(
                {"detail": "Superuser accounts cannot be deactivated here."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if person.is_moderator and not request.user.is_superuser:
            return Response(
                {"detail": "Only a superuser can change a moderator account."},
                status=status.HTTP_403_FORBIDDEN,
            )
        person.is_active = not person.is_active
        person.save(update_fields=["is_active"])
        return Response({"id": person.pk, "is_active": person.is_active})


class ManageCommentListView(generics.ListAPIView):
    serializer_class = ManageCommentSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        queryset = (
            PriceComment.objects.select_related("user", "submission", "submission__item", "submission__location")
            .order_by("-created_at")
        )
        search = self.request.query_params.get("q", "").strip()
        if search:
            queryset = queryset.filter(
                Q(text__icontains=search) | Q(user__username__icontains=search)
            )
        return queryset


class ManageCommentDeleteView(generics.DestroyAPIView):
    queryset = PriceComment.objects.all()
    permission_classes = [IsModerator]

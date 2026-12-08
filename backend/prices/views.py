from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.notifications import notify_new_comment
from accounts.permissions import IsModerator
from catalog.models import Item

from .models import PriceComment, PriceLike, PriceSubmission, SubmissionPhoto
from .quality import evaluate_flags
from .serializers import (
    EditSubmissionSerializer,
    LatestPriceSerializer,
    PriceCommentSerializer,
    PriceSubmissionSerializer,
    QueueSerializer,
    RejectSerializer,
    SubmitPriceSerializer,
)
from .services import AlreadyReviewed, Flagged, ItemRequired, review_submission as apply_review
from .stats import approved_prices, fair_price, summarize

Status = PriceSubmission.Status


class SubmitPriceView(generics.CreateAPIView):
    serializer_class = SubmitPriceSerializer
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "submit"

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        submission = serializer.save()
        output = PriceSubmissionSerializer(submission, context={"request": request})
        return Response(output.data, status=status.HTTP_201_CREATED)


class MySubmissionsView(generics.ListAPIView):
    serializer_class = PriceSubmissionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = (
            PriceSubmission.objects.filter(user=self.request.user)
            .select_related("item", "item__category", "category", "location")
            .prefetch_related("photos", "reviews")
        )
        status_filter = self.request.query_params.get("status")
        if status_filter in Status.values:
            queryset = queryset.filter(status=status_filter)
        return queryset


class ReviewQueueView(generics.ListAPIView):
    """Moderators see pending prices, oldest first. ?status=approved|rejected|pending, ?outlier=true, ?filter=all|flagged|item|place"""

    serializer_class = QueueSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        status_filter = self.request.query_params.get("status", Status.PENDING)
        queryset = (
            PriceSubmission.objects.select_related(
                "item", "item__category", "category", "location", "location__area", "user"
            )
            .prefetch_related("photos", "reviews")
            .order_by("created_at")
        )
        if status_filter in Status.values:
            queryset = queryset.filter(status=status_filter)
        if self.request.query_params.get("outlier") == "true":
            queryset = queryset.filter(is_outlier=True)
        queue_filter = self.request.query_params.get("filter")
        if queue_filter == "flagged":
            queryset = queryset.filter(Q(is_outlier=True) | Q(is_duplicate=True))
        elif queue_filter == "item":
            queryset = queryset.filter(item__isnull=True)
        elif queue_filter == "place":
            queryset = queryset.filter(location__is_approved=False)
        return queryset


def review_submission(request, pk, decision, reason="", confirm_flagged=False):
    try:
        submission = apply_review(
            pk, request.user, decision, reason, approve_place=True, confirm_flagged=confirm_flagged
        )
    except PriceSubmission.DoesNotExist:
        raise Http404
    except AlreadyReviewed as error:
        return Response(
            {"detail": f"This price is already {error.status}."},
            status=status.HTTP_409_CONFLICT,
        )
    except ItemRequired:
        return Response(
            {"detail": "This price has no item yet. Choose one with PATCH /edit/ first."},
            status=status.HTTP_409_CONFLICT,
        )
    except Flagged as error:
        return Response(
            {"detail": f"This price is flagged by the automatic checks: {error.note} "
                       'Send {"confirm_flagged": true} to approve it anyway.'},
            status=status.HTTP_409_CONFLICT,
        )
    return Response(QueueSerializer(submission, context={"request": request}).data)


class ApproveView(APIView):
    permission_classes = [IsModerator]

    def post(self, request, pk):
        confirm = request.data.get("confirm_flagged") in (True, "true", "True", "1", 1)
        return review_submission(request, pk, Status.APPROVED, confirm_flagged=confirm)


class RejectView(APIView):
    permission_classes = [IsModerator]

    def post(self, request, pk):
        serializer = RejectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return review_submission(request, pk, Status.REJECTED, serializer.validated_data["reason"])


class EditSubmissionView(APIView):
    """Fix a typo or link/create an item on a pending price before approving it. Checks run again."""

    permission_classes = [IsModerator]

    def patch(self, request, pk):
        submission = get_object_or_404(PriceSubmission, pk=pk)
        if submission.status != Status.PENDING:
            return Response(
                {"detail": "Only pending prices can be edited."},
                status=status.HTTP_409_CONFLICT,
            )
        serializer = EditSubmissionSerializer(submission, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        data = dict(serializer.validated_data)
        new_name = data.pop("new_item_name_en", "")
        new_name_km = (data.pop("new_item_name_km", "") or "").strip()
        new_unit = data.pop("new_item_unit", None)

        with transaction.atomic():
            for field, value in data.items():
                setattr(submission, field, value)
            if new_name and not submission.item_id:
                item = Item.objects.filter(
                    category=submission.category, name_en__iexact=new_name
                ).first()
                if item is None:
                    item = Item.objects.create(
                        category=submission.category,
                        unit=new_unit,
                        name_en=new_name,
                        name_km=new_name_km,
                    )
                submission.item = item
            submission.save()
        evaluate_flags(submission)
        return Response(QueueSerializer(submission, context={"request": request}).data)


def _approved_public_queryset():
    return (
        PriceSubmission.objects.filter(
            status=Status.APPROVED,
            is_outlier=False,
            is_duplicate=False,
            item__isnull=False,
        )
        .select_related("item", "item__category", "item__unit", "location", "location__area")
        .prefetch_related(
            Prefetch("photos", queryset=SubmissionPhoto.objects.order_by("uploaded_at"))
        )
        .annotate(
            like_count=Count("likes", distinct=True),
            comment_count=Count("comments", distinct=True),
        )
    )


class LatestPricesView(APIView):
    """Public. Latest approved, non-flagged prices. ?limit=8 (max 20)"""

    permission_classes = [AllowAny]

    def get(self, request):
        raw_limit = request.query_params.get("limit", "8")
        limit = int(raw_limit) if raw_limit.isdigit() else 8
        limit = max(1, min(limit, 20))
        rows = list(_approved_public_queryset().order_by("-created_at")[:limit])
        liked_ids = set()
        if request.user.is_authenticated and rows:
            liked_ids = set(
                PriceLike.objects.filter(
                    user=request.user, submission_id__in=[row.pk for row in rows]
                ).values_list("submission_id", flat=True)
            )
        return Response(
            LatestPriceSerializer(
                rows, many=True, context={"request": request, "liked_ids": liked_ids}
            ).data
        )


class PriceDetailView(APIView):
    """Public detail for a single approved, non-flagged price."""

    permission_classes = [AllowAny]

    def get(self, request, pk):
        submission = get_object_or_404(_approved_public_queryset(), pk=pk)
        liked_ids = set()
        if request.user.is_authenticated:
            if PriceLike.objects.filter(user=request.user, submission=submission).exists():
                liked_ids.add(submission.pk)
        return Response(
            LatestPriceSerializer(
                submission, context={"request": request, "liked_ids": liked_ids}
            ).data
        )


class TogglePriceLikeView(APIView):
    """Authenticated users toggle a like on an approved, non-flagged price."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        submission = get_object_or_404(
            PriceSubmission,
            pk=pk,
            status=Status.APPROVED,
            is_outlier=False,
            is_duplicate=False,
        )
        like, created = PriceLike.objects.get_or_create(submission=submission, user=request.user)
        if not created:
            like.delete()
        return Response({"liked": created, "like_count": submission.likes.count()})


class PriceCommentListCreateView(APIView):
    """GET: public list of comments on an approved price. POST: authenticated user adds a comment."""

    permission_classes = [IsAuthenticatedOrReadOnly]

    def _get_submission(self, pk):
        return get_object_or_404(
            PriceSubmission,
            pk=pk,
            status=Status.APPROVED,
            is_outlier=False,
            is_duplicate=False,
        )

    def get(self, request, pk):
        submission = self._get_submission(pk)
        comments = submission.comments.select_related("user").order_by("created_at")
        return Response(
            PriceCommentSerializer(comments, many=True, context={"request": request}).data
        )

    def post(self, request, pk):
        submission = self._get_submission(pk)
        serializer = PriceCommentSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        comment = PriceComment.objects.create(
            submission=submission,
            user=request.user,
            text=serializer.validated_data["text"],
        )
        notify_new_comment(comment)
        return Response(
            PriceCommentSerializer(comment, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class PriceCommentDeleteView(APIView):
    """Comment author or a moderator can delete a comment."""

    permission_classes = [IsAuthenticated]

    def delete(self, request, pk, comment_id):
        comment = get_object_or_404(PriceComment, pk=comment_id, submission_id=pk)
        if comment.user_id != request.user.pk and not request.user.is_moderator:
            return Response(
                {"detail": "You do not have permission to delete this comment."},
                status=status.HTTP_403_FORBIDDEN,
            )
        comment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PriceSummaryView(APIView):
    """Public. ?item=<id> (required), optional ?area=<id> or ?location=<id>"""

    permission_classes = [AllowAny]

    def get(self, request):
        params = {}
        for key in ("item", "area", "location"):
            value = request.query_params.get(key)
            if value is not None and not value.isdigit():
                return Response({"detail": f"'{key}' must be a number."},
                                status=status.HTTP_400_BAD_REQUEST)
            params[key] = int(value) if value else None
        if params["item"] is None:
            return Response({"detail": "'item' is required."},
                            status=status.HTTP_400_BAD_REQUEST)

        item = get_object_or_404(Item.objects.select_related("unit"),
                                 pk=params["item"], is_active=True)
        queryset = approved_prices(item.id, params["area"], params["location"])
        return Response({
            "item": item.id,
            "item_name": item.name_en,
            "unit": item.unit.name_en,
            **summarize(queryset),
        })


class FairPriceView(APIView):
    """Public. ?item=<id>&price=<number>[&currency=KHR|USD][&area=<id>|&location=<id>]"""

    permission_classes = [AllowAny]

    def get(self, request):
        ids = {}
        for key in ("item", "area", "location"):
            value = request.query_params.get(key)
            if value is not None and not value.isdigit():
                return Response({"detail": f"'{key}' must be a number."},
                                status=status.HTTP_400_BAD_REQUEST)
            ids[key] = int(value) if value else None
        if ids["item"] is None:
            return Response({"detail": "'item' is required."},
                            status=status.HTTP_400_BAD_REQUEST)

        try:
            price = Decimal(request.query_params.get("price", ""))
        except InvalidOperation:
            price = None
        if price is None or not price.is_finite() or price <= 0:
            return Response({"detail": "'price' must be a number above 0."},
                            status=status.HTTP_400_BAD_REQUEST)

        currency = request.query_params.get("currency", "KHR").upper()
        if currency not in ("KHR", "USD"):
            return Response({"detail": "'currency' must be KHR or USD."},
                            status=status.HTTP_400_BAD_REQUEST)
        if currency == "USD":
            price = price * settings.USD_TO_KHR
        quoted = int(price.quantize(Decimal("1")))
        if quoted < 1 or quoted > 100_000_000:
            return Response({"detail": "'price' is out of range."},
                            status=status.HTTP_400_BAD_REQUEST)

        item = get_object_or_404(Item.objects.select_related("unit"),
                                 pk=ids["item"], is_active=True)
        prices = list(
            approved_prices(item.id, ids["area"], ids["location"])
            .values_list("price_riel", flat=True)
        )
        return Response({
            "item": item.id,
            "item_name": item.name_en,
            "unit": item.unit.name_en,
            "quoted_price": quoted,
            **fair_price(prices, quoted),
        })
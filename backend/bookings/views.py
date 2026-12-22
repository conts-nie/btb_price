import mimetypes
from datetime import date, time

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import User
from accounts.notifications import notify_driver_application
from accounts.permissions import IsApprovedDriver, IsModerator
from web.api_views import ProtectedDeleteMixin

from .models import Booking, Destination, DriverBlockedSlot, DriverDestination, DriverProfile
from .serializers import (
    AcceptBookingSerializer,
    BookingSerializer,
    CreateBookingSerializer,
    DestinationSerializer,
    DriverApplySerializer,
    DriverBlockedSlotSerializer,
    DriverDestinationItemSerializer,
    DriverProfileUpdateSerializer,
    ManageDestinationSerializer,
    PrivateDriverProfileSerializer,
    PublicDriverSerializer,
    ReasonSerializer,
    RequiredReasonSerializer,
    SetDriverDestinationEntrySerializer,
)
from .services import (
    BookingPermissionError,
    BookingValidationError,
    InvalidBookingTransition,
    PhoneNotVerifiedForBooking,
    SlotUnavailable,
    accept_booking,
    build_booking_window,
    cancel_booking,
    complete_booking,
    confirm_booking,
    create_booking,
    drivers_availability_map,
    expire_stale_bookings,
    reject_booking,
    review_driver_profile,
)


def _booking_queryset():
    return Booking.objects.select_related(
        "destination", "driver", "driver__user", "visitor", "pickup_area", "cancelled_by"
    )


def _approved_driver_queryset():
    return DriverProfile.objects.filter(
        approval_status=DriverProfile.ApprovalStatus.APPROVED,
        is_accepting_bookings=True,
        user__is_active=True,
    ).prefetch_related(
        Prefetch(
            "driver_destinations",
            queryset=DriverDestination.objects.select_related("destination").filter(
                destination__is_active=True
            ),
        )
    )


def _map_booking_error(exc):
    if isinstance(exc, PhoneNotVerifiedForBooking):
        return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
    if isinstance(exc, BookingPermissionError):
        return Response({"detail": str(exc)}, status=status.HTTP_403_FORBIDDEN)
    if isinstance(exc, BookingValidationError):
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    if isinstance(exc, (SlotUnavailable, InvalidBookingTransition)):
        return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
    raise exc


# ----- Public / Visitor Views -----


class DestinationListView(generics.ListAPIView):
    """Public list of active Battambang attractions (?area=, ?search=)."""

    serializer_class = DestinationSerializer
    permission_classes = [AllowAny]
    pagination_class = None

    def get_queryset(self):
        qs = (
            Destination.objects.filter(is_active=True)
            .select_related("area", "location")
            .annotate(
                driver_count=Count(
                    "driver_destinations",
                    filter=Q(
                        driver_destinations__driver__approval_status=DriverProfile.ApprovalStatus.APPROVED,
                        driver_destinations__driver__is_accepting_bookings=True,
                        driver_destinations__driver__user__is_active=True,
                    ),
                    distinct=True,
                )
            )
            .order_by("name_en")
        )
        area = self.request.query_params.get("area")
        if area and area.isdigit():
            qs = qs.filter(area_id=int(area))
        search = (self.request.query_params.get("search") or "").strip()[:100]
        if search:
            qs = qs.filter(Q(name_en__icontains=search) | Q(name_km__icontains=search))
        return qs


class DestinationDetailView(generics.RetrieveAPIView):
    serializer_class = DestinationSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        return Destination.objects.filter(is_active=True).select_related("area", "location")


class DestinationDriversView(APIView):
    """Approved drivers serving a destination, with live date/time slot availability."""

    permission_classes = [AllowAny]

    def get(self, request, pk):
        destination = get_object_or_404(Destination, pk=pk, is_active=True)
        date_str = (request.query_params.get("date") or "").strip()
        time_str = (request.query_params.get("time") or "").strip()
        duration_str = (request.query_params.get("duration") or "").strip()

        availability_map = None
        if date_str or time_str:
            if not (date_str and time_str):
                return Response(
                    {"detail": "Provide both 'date' (YYYY-MM-DD) and 'time' (HH:MM)."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                travel_date = date.fromisoformat(date_str)
                pickup_time = time.fromisoformat(time_str)
            except ValueError:
                return Response(
                    {"detail": "Invalid 'date' or 'time' format. Use YYYY-MM-DD and HH:MM."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            duration = destination.estimated_duration_minutes
            if duration_str:
                if not duration_str.isdigit():
                    return Response(
                        {"detail": "'duration' must be a number of minutes."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                duration = int(duration_str)
                max_dur = getattr(settings, "BOOKING_MAX_DURATION_MINUTES", 720)
                if not 15 <= duration <= max_dur:
                    return Response(
                        {"detail": f"'duration' must be between 15 and {max_dur} minutes."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            expire_stale_bookings()
            start_at, end_at = build_booking_window(travel_date, pickup_time, duration)
            links = list(
                DriverDestination.objects.filter(
                    destination=destination,
                    driver__approval_status=DriverProfile.ApprovalStatus.APPROVED,
                    driver__is_accepting_bookings=True,
                    driver__user__is_active=True,
                ).values("driver_id", "default_fare_riel")
            )
            driver_ids = [row["driver_id"] for row in links]
            fare_map = {row["driver_id"]: row["default_fare_riel"] for row in links}
            availability_map = drivers_availability_map(driver_ids, start_at, end_at)
        else:
            links = list(
                DriverDestination.objects.filter(
                    destination=destination,
                    driver__approval_status=DriverProfile.ApprovalStatus.APPROVED,
                    driver__is_accepting_bookings=True,
                    driver__user__is_active=True,
                ).values("driver_id", "default_fare_riel")
            )
            driver_ids = [row["driver_id"] for row in links]
            fare_map = {row["driver_id"]: row["default_fare_riel"] for row in links}

        drivers = list(
            _approved_driver_queryset().filter(pk__in=driver_ids).order_by("display_name")
        )
        return Response(
            PublicDriverSerializer(
                drivers,
                many=True,
                context={
                    "request": request,
                    "fare_map": fare_map,
                    "availability_map": availability_map,
                },
            ).data
        )


class PublicDriverDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        driver = get_object_or_404(_approved_driver_queryset(), pk=pk)
        return Response(PublicDriverSerializer(driver, context={"request": request}).data)


class ProtectedDriverDocumentView(APIView):
    """Serve a driver's private ID document ONLY to the driver themselves or a moderator."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        profile = get_object_or_404(DriverProfile, pk=pk)
        if not (request.user.is_moderator or request.user.pk == profile.user_id):
            return Response(
                {"detail": "You do not have permission to view this document."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not profile.id_document_photo:
            raise Http404
        content_type, _ = mimetypes.guess_type(profile.id_document_photo.name)
        with profile.id_document_photo.open("rb") as fh:
            data = fh.read()
        response = HttpResponse(data, content_type=content_type or "application/octet-stream")
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class CreateBookingView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "booking"

    def post(self, request):
        serializer = CreateBookingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            booking = create_booking(
                visitor=request.user,
                driver_id=data["driver"],
                destination=data["destination"],
                pickup_location=data["pickup_location"],
                pickup_area=data.get("pickup_area"),
                travel_date=data["travel_date"],
                pickup_time=data["pickup_time"],
                duration_minutes=data.get("duration_minutes"),
                passenger_count=data["passenger_count"],
                visitor_message=data.get("visitor_message", ""),
            )
        except DriverProfile.DoesNotExist:
            return Response({"driver": ["Driver not found."]}, status=status.HTTP_404_NOT_FOUND)
        except (
            PhoneNotVerifiedForBooking,
            BookingValidationError,
            SlotUnavailable,
            InvalidBookingTransition,
        ) as exc:
            return _map_booking_error(exc)

        booking = _booking_queryset().get(pk=booking.pk)
        return Response(
            BookingSerializer(booking, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class MyBookingsListView(generics.ListAPIView):
    serializer_class = BookingSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        expire_stale_bookings(visitor_id=self.request.user.pk)
        qs = _booking_queryset().filter(visitor=self.request.user)
        status_param = (self.request.query_params.get("status") or "").strip()
        if status_param in Booking.Status.values:
            qs = qs.filter(status=status_param)
        return qs


class BookingDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        booking = get_object_or_404(_booking_queryset(), pk=pk)
        expire_stale_bookings(driver_id=booking.driver_id)
        booking.refresh_from_db()
        is_owner = booking.visitor_id == request.user.pk
        is_driver = booking.driver.user_id == request.user.pk
        if not (is_owner or is_driver or request.user.is_moderator):
            return Response({"detail": "Not allowed."}, status=status.HTTP_403_FORBIDDEN)
        return Response(BookingSerializer(booking, context={"request": request}).data)


class ConfirmBookingView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        try:
            booking = confirm_booking(pk, request.user)
        except Booking.DoesNotExist:
            raise Http404
        except (BookingPermissionError, InvalidBookingTransition, SlotUnavailable) as exc:
            return _map_booking_error(exc)
        booking = _booking_queryset().get(pk=booking.pk)
        return Response(BookingSerializer(booking, context={"request": request}).data)


class CancelBookingView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            booking = cancel_booking(pk, request.user, reason=serializer.validated_data["reason"])
        except Booking.DoesNotExist:
            raise Http404
        except (BookingPermissionError, InvalidBookingTransition) as exc:
            return _map_booking_error(exc)
        booking = _booking_queryset().get(pk=booking.pk)
        return Response(BookingSerializer(booking, context={"request": request}).data)


# ----- Driver Mobile App Views -----


class DriverProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = get_object_or_404(
            DriverProfile.objects.select_related("user", "reviewed_by").prefetch_related(
                "driver_destinations__destination"
            ),
            user=request.user,
        )
        return Response(PrivateDriverProfileSerializer(profile, context={"request": request}).data)

    def patch(self, request):
        profile = get_object_or_404(DriverProfile, user=request.user)
        serializer = DriverProfileUpdateSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        profile = DriverProfile.objects.select_related("user", "reviewed_by").prefetch_related(
            "driver_destinations__destination"
        ).get(pk=profile.pk)
        return Response(PrivateDriverProfileSerializer(profile, context={"request": request}).data)


class DriverApplyView(APIView):
    """Submit (or resubmit after rejection) a driver verification application."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not request.user.phone_verified and not request.user.is_moderator:
            return Response(
                {"detail": "Verify your phone number before applying as a driver."},
                status=status.HTTP_403_FORBIDDEN,
            )
        existing = DriverProfile.objects.filter(user=request.user).first()
        if existing and existing.approval_status in (
            DriverProfile.ApprovalStatus.PENDING,
            DriverProfile.ApprovalStatus.APPROVED,
        ):
            return Response(
                {"detail": f"Your driver application is already {existing.approval_status}."},
                status=status.HTTP_409_CONFLICT,
            )
        if existing and existing.approval_status == DriverProfile.ApprovalStatus.SUSPENDED:
            return Response(
                {"detail": "Your driver profile is suspended. Contact an admin."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = DriverApplySerializer(instance=existing, data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            profile = serializer.save(
                user=request.user,
                approval_status=DriverProfile.ApprovalStatus.PENDING,
                reviewed_by=None,
                reviewed_at=None,
                review_note="",
            )
            if not request.user.is_moderator and request.user.role != User.Role.DRIVER:
                request.user.role = User.Role.DRIVER
                request.user.save(update_fields=["role"])
            notify_driver_application(profile)

        profile = DriverProfile.objects.select_related("user", "reviewed_by").prefetch_related(
            "driver_destinations__destination"
        ).get(pk=profile.pk)
        return Response(
            PrivateDriverProfileSerializer(profile, context={"request": request}).data,
            status=status.HTTP_200_OK if existing else status.HTTP_201_CREATED,
        )


class DriverDestinationsView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request):
        profile = get_object_or_404(DriverProfile, user=request.user)
        raw_items = request.data.get("destinations") if isinstance(request.data, dict) else request.data
        serializer = SetDriverDestinationEntrySerializer(data=raw_items, many=True)
        serializer.is_valid(raise_exception=True)

        seen = set()
        entries = []
        for row in serializer.validated_data:
            dest = row["destination"]
            if dest.pk in seen:
                continue
            seen.add(dest.pk)
            entries.append(
                DriverDestination(
                    driver=profile,
                    destination=dest,
                    default_fare_riel=row.get("default_fare_riel"),
                )
            )
        with transaction.atomic():
            DriverDestination.objects.filter(driver=profile).delete()
            if entries:
                DriverDestination.objects.bulk_create(entries)

        saved = DriverDestination.objects.filter(driver=profile).select_related("destination")
        return Response(DriverDestinationItemSerializer(saved, many=True).data)


class DriverBlockedSlotListCreateView(generics.ListCreateAPIView):
    serializer_class = DriverBlockedSlotSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        profile = get_object_or_404(DriverProfile, user=self.request.user)
        return DriverBlockedSlot.objects.filter(driver=profile).order_by("start_at")

    def perform_create(self, serializer):
        profile = get_object_or_404(DriverProfile, user=self.request.user)
        serializer.save(driver=profile)


class DriverBlockedSlotDeleteView(generics.DestroyAPIView):
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        profile = get_object_or_404(DriverProfile, user=self.request.user)
        return DriverBlockedSlot.objects.filter(driver=profile)


class DriverBookingsListView(generics.ListAPIView):
    serializer_class = BookingSerializer
    permission_classes = [IsApprovedDriver]

    def get_queryset(self):
        profile = self.request.user.driver_profile
        expire_stale_bookings(driver_id=profile.pk)
        qs = _booking_queryset().filter(driver=profile)
        status_param = (self.request.query_params.get("status") or "").strip()
        if status_param in Booking.Status.values:
            qs = qs.filter(status=status_param)
        return qs


class AcceptBookingView(APIView):
    permission_classes = [IsApprovedDriver]

    def post(self, request, pk):
        serializer = AcceptBookingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            booking = accept_booking(
                pk,
                request.user,
                quoted_fare_riel=serializer.validated_data["quoted_fare_riel"],
                driver_note=serializer.validated_data["driver_note"],
            )
        except (Booking.DoesNotExist, DriverProfile.DoesNotExist):
            raise Http404
        except (BookingPermissionError, BookingValidationError, InvalidBookingTransition) as exc:
            return _map_booking_error(exc)
        booking = _booking_queryset().get(pk=booking.pk)
        return Response(BookingSerializer(booking, context={"request": request}).data)


class RejectBookingView(APIView):
    permission_classes = [IsApprovedDriver]

    def post(self, request, pk):
        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            booking = reject_booking(pk, request.user, reason=serializer.validated_data["reason"])
        except (Booking.DoesNotExist, DriverProfile.DoesNotExist):
            raise Http404
        except (BookingPermissionError, InvalidBookingTransition) as exc:
            return _map_booking_error(exc)
        booking = _booking_queryset().get(pk=booking.pk)
        return Response(BookingSerializer(booking, context={"request": request}).data)


class CompleteBookingView(APIView):
    permission_classes = [IsApprovedDriver]

    def post(self, request, pk):
        try:
            booking = complete_booking(pk, request.user)
        except Booking.DoesNotExist:
            raise Http404
        except (BookingPermissionError, InvalidBookingTransition) as exc:
            return _map_booking_error(exc)
        booking = _booking_queryset().get(pk=booking.pk)
        return Response(BookingSerializer(booking, context={"request": request}).data)


# ----- Moderator / Admin Views -----


class ManageDriverListView(generics.ListAPIView):
    serializer_class = PrivateDriverProfileSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        qs = DriverProfile.objects.select_related("user", "reviewed_by").prefetch_related(
            "driver_destinations__destination"
        )
        approval = (self.request.query_params.get("approval_status") or "").strip()
        if approval in DriverProfile.ApprovalStatus.values:
            qs = qs.filter(approval_status=approval)
        return qs.order_by("-created_at", "-id")


class ManageDriverReviewView(APIView):
    permission_classes = [IsModerator]
    decision = None
    require_reason = False

    def post(self, request, pk):
        if self.require_reason:
            serializer = RequiredReasonSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            reason = serializer.validated_data["reason"]
        else:
            serializer = ReasonSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            reason = serializer.validated_data["reason"]
        try:
            profile = review_driver_profile(pk, request.user, self.decision, reason=reason)
        except DriverProfile.DoesNotExist:
            raise Http404
        profile = DriverProfile.objects.select_related("user", "reviewed_by").prefetch_related(
            "driver_destinations__destination"
        ).get(pk=profile.pk)
        return Response(PrivateDriverProfileSerializer(profile, context={"request": request}).data)


class ManageDriverApproveView(ManageDriverReviewView):
    decision = DriverProfile.ApprovalStatus.APPROVED
    require_reason = False


class ManageDriverRejectView(ManageDriverReviewView):
    decision = DriverProfile.ApprovalStatus.REJECTED
    require_reason = True


class ManageDriverSuspendView(ManageDriverReviewView):
    decision = DriverProfile.ApprovalStatus.SUSPENDED
    require_reason = True


class ManageDestinationListCreateView(generics.ListCreateAPIView):
    serializer_class = ManageDestinationSerializer
    permission_classes = [IsModerator]
    pagination_class = None

    def get_queryset(self):
        return Destination.objects.select_related("area", "location").order_by("name_en")


class ManageDestinationDetailView(ProtectedDeleteMixin, generics.RetrieveUpdateDestroyAPIView):
    queryset = Destination.objects.select_related("area", "location")
    serializer_class = ManageDestinationSerializer
    permission_classes = [IsModerator]


class ManageBookingListView(generics.ListAPIView):
    serializer_class = BookingSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        expire_stale_bookings()
        qs = _booking_queryset()
        status_param = (self.request.query_params.get("status") or "").strip()
        if status_param in Booking.Status.values:
            qs = qs.filter(status=status_param)
        return qs

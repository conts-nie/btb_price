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

from .models import (
    Booking,
    Destination,
    DestinationRequest,
    DriverBlockedSlot,
    DriverDestination,
    DriverProfile,
)
from .serializers import (
    AcceptBookingSerializer,
    ApproveDestinationRequestSerializer,
    BookingSerializer,
    CreateBookingSerializer,
    CreateDestinationRequestSerializer,
    DestinationSerializer,
    DriverApplySerializer,
    DriverBlockedSlotSerializer,
    DriverDestinationItemSerializer,
    DriverDestinationRequestSerializer,
    DriverProfileUpdateSerializer,
    ManageDestinationRequestSerializer,
    ManageDestinationSerializer,
    PrivateDriverProfileSerializer,
    PublicDriverSerializer,
    ReasonSerializer,
    RejectDestinationRequestSerializer,
    RequiredReasonSerializer,
    SetDriverDestinationEntrySerializer,
)
from .services import (
    BookingPermissionError,
    BookingValidationError,
    DestinationsVersionConflict,
    InvalidBookingTransition,
    PhoneNotVerifiedForBooking,
    SlotUnavailable,
    accept_booking,
    approve_destination_request,
    build_booking_window,
    cancel_booking,
    cancel_destination_request,
    complete_booking,
    confirm_booking,
    create_booking,
    drivers_availability_map,
    expire_stale_bookings,
    reject_booking,
    reject_destination_request,
    replace_driver_destinations,
    review_driver_profile,
    submit_destination_request,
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
                ).values("driver_id", "default_fare_riel", "estimated_duration_minutes")
            )
            driver_ids = [row["driver_id"] for row in links]
            fare_map = {row["driver_id"]: row["default_fare_riel"] for row in links}
            duration_map = {row["driver_id"]: row["estimated_duration_minutes"] for row in links}
            availability_map = drivers_availability_map(driver_ids, start_at, end_at)
        else:
            links = list(
                DriverDestination.objects.filter(
                    destination=destination,
                    driver__approval_status=DriverProfile.ApprovalStatus.APPROVED,
                    driver__is_accepting_bookings=True,
                    driver__user__is_active=True,
                ).values("driver_id", "default_fare_riel", "estimated_duration_minutes")
            )
            driver_ids = [row["driver_id"] for row in links]
            fare_map = {row["driver_id"]: row["default_fare_riel"] for row in links}
            duration_map = {row["driver_id"]: row["estimated_duration_minutes"] for row in links}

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
                    "duration_map": duration_map,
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
        expected_version = None
        if isinstance(request.data, dict):
            raw_items = request.data.get("destinations")
            if raw_items is None:
                return Response(
                    {"destinations": ["This field is required."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if "expected_version" in request.data and request.data.get("expected_version") is not None:
                raw_ver = request.data.get("expected_version")
                if isinstance(raw_ver, bool) or not isinstance(raw_ver, int) or raw_ver < 0:
                    return Response(
                        {"expected_version": ["Expected a non-negative integer."]},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                expected_version = raw_ver
        else:
            raw_items = request.data

        serializer = SetDriverDestinationEntrySerializer(data=raw_items, many=True)
        serializer.is_valid(raise_exception=True)

        try:
            saved, new_version = replace_driver_destinations(
                request.user,
                serializer.validated_data,
                expected_version=expected_version,
            )
        except DriverProfile.DoesNotExist:
            raise Http404
        except DestinationsVersionConflict as exc:
            return Response(
                {
                    "detail": str(exc),
                    "destinations_version": exc.current_version,
                    "destinations": DriverDestinationItemSerializer(
                        exc.current_destinations, many=True
                    ).data,
                },
                status=status.HTTP_409_CONFLICT,
            )

        response = Response(DriverDestinationItemSerializer(saved, many=True).data)
        response["X-Destinations-Version"] = str(new_version)
        return response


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


class DriverDestinationRequestListCreateView(APIView):
    """Approved drivers view their own destination suggestions and submit new pending requests."""

    permission_classes = [IsApprovedDriver]

    def get_throttles(self):
        if self.request and self.request.method == "POST":
            self.throttle_scope = "destination_request"
            return [ScopedRateThrottle()]
        return []

    def get(self, request):
        profile = request.user.driver_profile
        qs = (
            DestinationRequest.objects.filter(driver=profile)
            .select_related("area", "location", "resolved_destination")
            .order_by("-created_at", "-id")
        )
        status_param = (request.query_params.get("status") or "").strip().lower()
        if status_param in DestinationRequest.Status.values:
            qs = qs.filter(status=status_param)
        return Response(
            DriverDestinationRequestSerializer(
                qs, many=True, context={"request": request}
            ).data
        )

    def post(self, request):
        serializer = CreateDestinationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            dest_request = submit_destination_request(
                request.user,
                name_en=data["name_en"],
                name_km=data.get("name_km", ""),
                area=data["area"],
                location=data.get("location"),
                address=data["address"],
                latitude=data.get("latitude"),
                longitude=data.get("longitude"),
                estimated_duration_minutes=data["estimated_duration_minutes"],
                estimated_fare_riel=data["estimated_fare_riel"],
                description_en=data.get("description_en", ""),
                description_km=data.get("description_km", ""),
                driver_note=data.get("driver_note", ""),
                photo=data.get("photo"),
            )
        except DriverProfile.DoesNotExist:
            return Response(
                {"detail": "Driver profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )
        except (BookingPermissionError, BookingValidationError) as exc:
            return _map_booking_error(exc)

        dest_request = (
            DestinationRequest.objects.select_related("area", "location", "resolved_destination")
            .get(pk=dest_request.pk)
        )
        return Response(
            DriverDestinationRequestSerializer(
                dest_request, context={"request": request}
            ).data,
            status=status.HTTP_201_CREATED,
        )


class DriverDestinationRequestDetailView(APIView):
    """Approved drivers inspect or withdraw (DELETE while pending) only their own request."""

    permission_classes = [IsApprovedDriver]

    def get(self, request, pk):
        dest_request = get_object_or_404(
            DestinationRequest.objects.select_related("area", "location", "resolved_destination"),
            pk=pk,
        )
        if dest_request.driver_id != request.user.driver_profile.pk:
            return Response(
                {"detail": "You do not have permission to view this destination request."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(
            DriverDestinationRequestSerializer(
                dest_request, context={"request": request}
            ).data
        )

    def delete(self, request, pk):
        try:
            cancel_destination_request(pk, request.user)
        except DestinationRequest.DoesNotExist:
            raise Http404
        except (BookingPermissionError, InvalidBookingTransition) as exc:
            return _map_booking_error(exc)
        return Response(status=status.HTTP_204_NO_CONTENT)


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


def _manage_destination_queryset():
    return (
        Destination.objects.select_related("area", "location")
        .annotate(
            driver_count=Count("driver_destinations", distinct=True),
            booking_count=Count("bookings", distinct=True),
        )
        .order_by("name_en")
    )


class ManageDestinationListCreateView(generics.ListCreateAPIView):
    serializer_class = ManageDestinationSerializer
    permission_classes = [IsModerator]
    pagination_class = None

    def get_queryset(self):
        qs = _manage_destination_queryset()
        search = (self.request.query_params.get("search") or "").strip()[:100]
        if search:
            qs = qs.filter(Q(name_en__icontains=search) | Q(name_km__icontains=search))
        area = (self.request.query_params.get("area") or "").strip()
        if area.isdigit():
            qs = qs.filter(area_id=int(area))
        is_active = (self.request.query_params.get("is_active") or "").strip().lower()
        if is_active in ("true", "1"):
            qs = qs.filter(is_active=True)
        elif is_active in ("false", "0"):
            qs = qs.filter(is_active=False)
        return qs


class ManageDestinationDetailView(ProtectedDeleteMixin, generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ManageDestinationSerializer
    permission_classes = [IsModerator]

    def get_queryset(self):
        return _manage_destination_queryset()


def _manage_destination_request_queryset():
    return DestinationRequest.objects.select_related(
        "driver",
        "driver__user",
        "area",
        "location",
        "resolved_destination",
        "reviewed_by",
    ).order_by("-created_at", "-id")


class ManageDestinationRequestListView(APIView):
    """Moderators list driver-submitted destination requests (?status=, ?search=, ?area=)."""

    permission_classes = [IsModerator]

    def get(self, request):
        base_qs = _manage_destination_request_queryset()
        counts = base_qs.aggregate(
            all=Count("id"),
            pending=Count("id", filter=Q(status=DestinationRequest.Status.PENDING)),
            approved=Count("id", filter=Q(status=DestinationRequest.Status.APPROVED)),
            rejected=Count("id", filter=Q(status=DestinationRequest.Status.REJECTED)),
        )

        qs = base_qs
        status_param = (request.query_params.get("status") or "").strip().lower()
        if status_param in DestinationRequest.Status.values:
            qs = qs.filter(status=status_param)

        search = (request.query_params.get("search") or "").strip()[:100]
        if search:
            qs = qs.filter(
                Q(name_en__icontains=search)
                | Q(name_km__icontains=search)
                | Q(address__icontains=search)
                | Q(driver__display_name__icontains=search)
                | Q(driver__user__username__icontains=search)
            )

        area = (request.query_params.get("area") or "").strip()
        if area.isdigit():
            qs = qs.filter(area_id=int(area))

        rows = list(qs)
        all_destinations = (
            list(Destination.objects.select_related("area", "location").all())
            if any(r.status == DestinationRequest.Status.PENDING for r in rows)
            else []
        )
        serializer = ManageDestinationRequestSerializer(
            rows,
            many=True,
            context={"request": request, "all_destinations": all_destinations},
        )
        return Response({"counts": counts, "results": serializer.data})


class ManageDestinationRequestDetailView(APIView):
    """Moderators inspect a single driver destination request and its duplicate candidates."""

    permission_classes = [IsModerator]

    def get(self, request, pk):
        dest_request = get_object_or_404(_manage_destination_request_queryset(), pk=pk)
        all_destinations = (
            list(Destination.objects.select_related("area", "location").all())
            if dest_request.status == DestinationRequest.Status.PENDING
            else []
        )
        return Response(
            ManageDestinationRequestSerializer(
                dest_request,
                context={"request": request, "all_destinations": all_destinations},
            ).data
        )


class ManageDestinationRequestApproveView(APIView):
    """Moderators approve a pending destination request (creating a new Destination or linking existing)."""

    permission_classes = [IsModerator]

    _OVERRIDE_KEYS = (
        "name_en",
        "name_km",
        "description_en",
        "description_km",
        "area",
        "location",
        "address",
        "latitude",
        "longitude",
        "estimated_duration_minutes",
        "suggested_fare_riel",
        "is_active",
        "photo",
        "clear_photo",
    )

    def post(self, request, pk):
        serializer = ApproveDestinationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        mode = data.get("mode", "create_new")
        overrides = {
            key: data[key]
            for key in self._OVERRIDE_KEYS
            if key in data
        }
        try:
            dest_request = approve_destination_request(
                pk,
                request.user,
                mode=mode,
                existing_destination=data.get("existing_destination"),
                overrides=overrides,
                review_note=data.get("review_note", ""),
            )
        except DestinationRequest.DoesNotExist:
            raise Http404
        except (BookingPermissionError, BookingValidationError, InvalidBookingTransition) as exc:
            return _map_booking_error(exc)

        dest_request = _manage_destination_request_queryset().get(pk=dest_request.pk)
        return Response(
            ManageDestinationRequestSerializer(
                dest_request, context={"request": request, "all_destinations": []}
            ).data
        )


class ManageDestinationRequestRejectView(APIView):
    """Moderators reject a pending destination request with an optional reason for the driver."""

    permission_classes = [IsModerator]

    def post(self, request, pk):
        serializer = RejectDestinationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            dest_request = reject_destination_request(
                pk,
                request.user,
                reason=serializer.get_clean_reason(),
            )
        except DestinationRequest.DoesNotExist:
            raise Http404
        except (BookingPermissionError, InvalidBookingTransition) as exc:
            return _map_booking_error(exc)

        dest_request = _manage_destination_request_queryset().get(pk=dest_request.pk)
        return Response(
            ManageDestinationRequestSerializer(
                dest_request, context={"request": request, "all_destinations": []}
            ).data
        )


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

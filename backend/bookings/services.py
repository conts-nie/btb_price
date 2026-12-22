from datetime import datetime, timedelta
import math
import os
import re

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.db.models import F, Q
from django.utils import timezone

from accounts.models import Notification
from accounts.notifications import (
    mark_destination_request_notifications_read,
    notify_booking_event,
    notify_destination_request,
    notify_destination_request_reviewed,
    notify_driver_reviewed,
)

from .models import (
    Booking,
    Destination,
    DestinationRequest,
    DriverBlockedSlot,
    DriverDestination,
    DriverProfile,
)

Status = Booking.Status


class BookingError(Exception):
    """Base error for booking business-rule failures."""


class PhoneNotVerifiedForBooking(BookingError):
    """Visitor must verify their phone number before booking a driver."""


class BookingValidationError(BookingError):
    """Invalid input values (past date, too many passengers, self-booking, etc.)."""


class SlotUnavailable(BookingError):
    """The driver is already booked or blocked for the requested time window."""

    def __init__(self, reason="booked"):
        self.reason = reason
        msg = (
            "This driver is blocked off during the selected time."
            if reason == "blocked"
            else "This driver is already booked or holding another request for that time slot."
        )
        super().__init__(msg)


class InvalidBookingTransition(BookingError):
    """The booking cannot move from its current status via the requested action."""


class BookingPermissionError(BookingError):
    """Caller is not allowed to act on this booking."""


class DestinationsVersionConflict(BookingError):
    """Driver attempted to save destinations using an outdated destinations_version."""

    def __init__(self, current_version, current_destinations):
        self.current_version = current_version
        self.current_destinations = current_destinations
        super().__init__(
            "Your destination routes were updated elsewhere. Refresh and review your routes before saving again."
        )


def _buffer_delta():
    return timedelta(minutes=getattr(settings, "BOOKING_BUFFER_MINUTES", 0))


def _pending_ttl():
    return timedelta(minutes=getattr(settings, "BOOKING_PENDING_TTL_MINUTES", 30))


def _accepted_ttl():
    return timedelta(minutes=getattr(settings, "BOOKING_ACCEPTED_TTL_MINUTES", 30))


def _min_notice():
    return timedelta(minutes=getattr(settings, "BOOKING_MIN_NOTICE_MINUTES", 15))


def _max_pending_per_visitor():
    return getattr(settings, "BOOKING_MAX_PENDING_PER_VISITOR", 3)


def build_booking_window(travel_date, pickup_time, duration_minutes):
    """Combine local date + time + duration into timezone-aware (start_at, end_at)."""
    tz = timezone.get_current_timezone()
    naive_start = datetime.combine(travel_date, pickup_time)
    start_at = timezone.make_aware(naive_start, tz)
    end_at = start_at + timedelta(minutes=duration_minutes)
    return start_at, end_at


def _active_blocking_q(now):
    return Q(status=Status.CONFIRMED) | (
        Q(status__in=(Status.PENDING, Status.ACCEPTED))
        & (Q(expires_at__isnull=True) | Q(expires_at__gt=now))
    )


def expire_stale_bookings(*, driver_id=None, visitor_id=None, now=None):
    """Transition expired pending/accepted bookings to `expired` and notify affected users.

    Called lazily before availability checks, lists, and booking transitions so v1 works
    reliably without Celery/Redis. Safe to run concurrently via `skip_locked=True`.
    """
    now = now or timezone.now()
    qs = Booking.objects.filter(
        status__in=(Status.PENDING, Status.ACCEPTED),
        expires_at__isnull=False,
        expires_at__lte=now,
    )
    if driver_id is not None and visitor_id is not None:
        qs = qs.filter(Q(driver_id=driver_id) | Q(visitor_id=visitor_id))
    elif driver_id is not None:
        qs = qs.filter(driver_id=driver_id)
    elif visitor_id is not None:
        qs = qs.filter(visitor_id=visitor_id)

    with transaction.atomic():
        stale = list(
            qs.select_for_update(skip_locked=True).select_related("destination", "driver")
        )
        if not stale:
            return 0
        for booking in stale:
            was_accepted = booking.status == Status.ACCEPTED
            booking.status = Status.EXPIRED
            booking.save(update_fields=["status", "updated_at"])

            dest_name = booking.destination.name_en
            if was_accepted:
                notify_booking_event(
                    booking.visitor_id,
                    Notification.Kind.BOOKING_EXPIRED,
                    "Booking offer expired",
                    f"Your accepted booking to {dest_name} expired because it was not confirmed in time.",
                    booking,
                    link_url="/my-bookings",
                )
                notify_booking_event(
                    booking.driver.user_id,
                    Notification.Kind.BOOKING_EXPIRED,
                    "Booking offer expired",
                    f"Booking #{booking.pk} to {dest_name} expired without visitor confirmation. Your slot is open again.",
                    booking,
                    link_url="/driver/bookings",
                )
            else:
                notify_booking_event(
                    booking.visitor_id,
                    Notification.Kind.BOOKING_EXPIRED,
                    "Booking request expired",
                    f"Your request to {dest_name} with {booking.driver.display_name} expired with no response.",
                    booking,
                    link_url="/my-bookings",
                )
        return len(stale)


def check_driver_slot(driver_id, start_at, end_at, *, exclude_booking_id=None, now=None):
    """Return (is_available, busy_reason) for one driver over [start_at, end_at)."""
    now = now or timezone.now()
    buf = _buffer_delta()
    overlapping_bookings = Booking.objects.filter(
        driver_id=driver_id,
        start_at__lt=end_at + buf,
        end_at__gt=start_at - buf,
    ).filter(_active_blocking_q(now))
    if exclude_booking_id is not None:
        overlapping_bookings = overlapping_bookings.exclude(pk=exclude_booking_id)
    if overlapping_bookings.exists():
        return False, "booked"

    overlapping_blocks = DriverBlockedSlot.objects.filter(
        driver_id=driver_id,
        start_at__lt=end_at,
        end_at__gt=start_at,
    )
    if overlapping_blocks.exists():
        return False, "blocked"
    return True, ""


def drivers_availability_map(driver_ids, start_at, end_at, *, now=None):
    """Bulk availability lookup using 2 queries total (no N+1) for destination driver listings."""
    ids = list(driver_ids)
    if not ids:
        return {}
    now = now or timezone.now()
    buf = _buffer_delta()
    booked_ids = set(
        Booking.objects.filter(
            driver_id__in=ids,
            start_at__lt=end_at + buf,
            end_at__gt=start_at - buf,
        )
        .filter(_active_blocking_q(now))
        .values_list("driver_id", flat=True)
    )
    blocked_ids = set(
        DriverBlockedSlot.objects.filter(
            driver_id__in=ids,
            start_at__lt=end_at,
            end_at__gt=start_at,
        ).values_list("driver_id", flat=True)
    )
    result = {}
    for did in ids:
        if did in booked_ids:
            result[did] = (False, "booked")
        elif did in blocked_ids:
            result[did] = (False, "blocked")
        else:
            result[did] = (True, "")
    return result


def create_booking(
    *,
    visitor,
    driver_id,
    destination,
    pickup_location,
    travel_date,
    pickup_time,
    passenger_count,
    duration_minutes=None,
    pickup_area=None,
    visitor_message="",
):
    """Create a pending booking after locking the driver row to prevent double-booking races."""
    if not visitor.can_book_drivers:
        raise PhoneNotVerifiedForBooking(
            "Verify your phone number before sending a driver booking request."
        )
    if not destination.is_active:
        raise BookingValidationError("That destination is no longer available.")

    max_duration = getattr(settings, "BOOKING_MAX_DURATION_MINUTES", 720)
    if duration_minutes is not None and not 15 <= duration_minutes <= max_duration:
        raise BookingValidationError(f"Trip duration must be between 15 and {max_duration} minutes.")

    initial_duration = duration_minutes or destination.estimated_duration_minutes
    start_at, _ = build_booking_window(travel_date, pickup_time, initial_duration)
    now = timezone.now()
    if start_at < now + _min_notice():
        raise BookingValidationError(
            f"Please choose a pickup time at least {getattr(settings, 'BOOKING_MIN_NOTICE_MINUTES', 15)} minutes from now."
        )

    pickup_clean = " ".join((pickup_location or "").split())
    if len(pickup_clean) < 2:
        raise BookingValidationError("Enter a pickup location (at least 2 characters).")

    expire_stale_bookings(driver_id=driver_id, visitor_id=visitor.pk, now=now)
    with transaction.atomic():
        driver = DriverProfile.objects.select_for_update().select_related("user").get(pk=driver_id)
        expire_stale_bookings(driver_id=driver.pk, visitor_id=visitor.pk, now=now)

        if driver.user_id == visitor.pk:
            raise BookingValidationError("You cannot book yourself as a driver.")
        if not driver.is_publicly_visible:
            raise InvalidBookingTransition("This driver is not currently accepting bookings.")
        driver_dest = DriverDestination.objects.filter(
            driver=driver, destination=destination
        ).first()
        if driver_dest is None:
            raise BookingValidationError("This driver does not serve the selected destination.")
        duration = (
            duration_minutes
            if duration_minutes is not None
            else (driver_dest.estimated_duration_minutes or destination.estimated_duration_minutes)
        )
        if not 15 <= duration <= max_duration:
            raise BookingValidationError(
                f"Trip duration must be between 15 and {max_duration} minutes."
            )
        start_at, end_at = build_booking_window(travel_date, pickup_time, duration)
        if passenger_count < 1 or passenger_count > driver.max_passengers:
            raise BookingValidationError(
                f"This driver can take at most {driver.max_passengers} passenger(s)."
            )

        max_pending = _max_pending_per_visitor()
        active_pending = Booking.objects.filter(
            visitor=visitor, status=Status.PENDING
        ).count()
        if active_pending >= max_pending:
            raise BookingValidationError(
                f"You already have {max_pending} pending booking requests. Wait for a response or cancel one first."
            )

        available, reason = check_driver_slot(driver.pk, start_at, end_at, now=now)
        if not available:
            raise SlotUnavailable(reason)

        booking = Booking.objects.create(
            visitor=visitor,
            driver=driver,
            destination=destination,
            pickup_location=pickup_clean,
            pickup_area=pickup_area,
            travel_date=travel_date,
            pickup_time=pickup_time,
            duration_minutes=duration,
            start_at=start_at,
            end_at=end_at,
            passenger_count=passenger_count,
            visitor_message=(visitor_message or "").strip()[:400],
            status=Status.PENDING,
            expires_at=now + _pending_ttl(),
        )
        notify_booking_event(
            driver.user_id,
            Notification.Kind.BOOKING_REQUESTED,
            "New booking request",
            f"Trip to {destination.name_en} on {travel_date.isoformat()} at {pickup_time:%H:%M} ({passenger_count} passenger(s)).",
            booking,
            link_url="/driver/bookings",
        )
    return booking


def accept_booking(booking_id, driver_user, *, quoted_fare_riel, driver_note=""):
    """Driver accepts a pending booking and proposes/confirms the fare in riel."""
    if not quoted_fare_riel or quoted_fare_riel < 1:
        raise BookingValidationError("Enter a valid fare above 0 riel.")
    now = timezone.now()
    pre_driver_id = DriverProfile.objects.filter(user=driver_user).values_list("pk", flat=True).first()
    if pre_driver_id is not None:
        expire_stale_bookings(driver_id=pre_driver_id, now=now)
    transition_error = None
    with transaction.atomic():
        driver = DriverProfile.objects.select_for_update().get(user=driver_user)
        if driver.approval_status != DriverProfile.ApprovalStatus.APPROVED:
            raise BookingPermissionError("Your driver account must be approved first.")
        expire_stale_bookings(driver_id=driver.pk, now=now)

        booking = (
            Booking.objects.select_for_update()
            .select_related("destination", "driver")
            .get(pk=booking_id)
        )
        if booking.driver_id != driver.pk:
            raise BookingPermissionError("You are not the assigned driver for this booking.")
        if booking.status != Status.PENDING:
            transition_error = InvalidBookingTransition(
                f"Only pending bookings can be accepted (current status: {booking.status})."
            )
        else:
            booking.status = Status.ACCEPTED
            booking.quoted_fare_riel = quoted_fare_riel
            booking.driver_note = (driver_note or "").strip()[:400]
            booking.driver_responded_at = now
            booking.expires_at = now + _accepted_ttl()
            booking.save(
                update_fields=[
                    "status",
                    "quoted_fare_riel",
                    "driver_note",
                    "driver_responded_at",
                    "expires_at",
                    "updated_at",
                ]
            )
            notify_booking_event(
                booking.visitor_id,
                Notification.Kind.BOOKING_RESPONDED,
                "Driver accepted your request",
                f"{driver.display_name} accepted your trip to {booking.destination.name_en} for {quoted_fare_riel:,}៛. Confirm to finalize.",
                booking,
                link_url="/my-bookings",
            )
    if transition_error is not None:
        raise transition_error
    return booking


def reject_booking(booking_id, driver_user, *, reason=""):
    """Driver rejects a pending booking and frees the time slot immediately."""
    now = timezone.now()
    pre_driver_id = DriverProfile.objects.filter(user=driver_user).values_list("pk", flat=True).first()
    if pre_driver_id is not None:
        expire_stale_bookings(driver_id=pre_driver_id, now=now)
    transition_error = None
    with transaction.atomic():
        driver = DriverProfile.objects.select_for_update().get(user=driver_user)
        expire_stale_bookings(driver_id=driver.pk, now=now)

        booking = (
            Booking.objects.select_for_update()
            .select_related("destination", "driver")
            .get(pk=booking_id)
        )
        if booking.driver_id != driver.pk:
            raise BookingPermissionError("You are not the assigned driver for this booking.")
        if booking.status != Status.PENDING:
            transition_error = InvalidBookingTransition(
                f"Only pending bookings can be rejected (current status: {booking.status})."
            )
        else:
            note = (reason or "").strip()[:400]
            booking.status = Status.REJECTED
            booking.driver_note = note
            booking.driver_responded_at = now
            booking.expires_at = None
            booking.save(
                update_fields=["status", "driver_note", "driver_responded_at", "expires_at", "updated_at"]
            )
            suffix = f" Note: {note}" if note else ""
            notify_booking_event(
                booking.visitor_id,
                Notification.Kind.BOOKING_RESPONDED,
                "Driver declined your request",
                f"{driver.display_name} could not accept your trip to {booking.destination.name_en}.{suffix}",
                booking,
                link_url="/my-bookings",
            )
    if transition_error is not None:
        raise transition_error
    return booking


def confirm_booking(booking_id, visitor_user):
    """Visitor confirms an accepted booking, locking in agreed_fare_riel and the time slot."""
    now = timezone.now()
    pre_driver_id = Booking.objects.filter(pk=booking_id).values_list("driver_id", flat=True).first()
    if pre_driver_id is None:
        raise Booking.DoesNotExist
    expire_stale_bookings(driver_id=pre_driver_id, now=now)
    transition_error = None
    with transaction.atomic():
        DriverProfile.objects.select_for_update().get(pk=pre_driver_id)
        expire_stale_bookings(driver_id=pre_driver_id, now=now)

        booking = (
            Booking.objects.select_for_update()
            .select_related("destination", "driver")
            .get(pk=booking_id)
        )
        if booking.visitor_id != visitor_user.pk:
            raise BookingPermissionError("Only the visitor who requested this booking can confirm it.")
        if booking.status != Status.ACCEPTED:
            transition_error = InvalidBookingTransition(
                f"Only accepted bookings can be confirmed (current status: {booking.status})."
            )
        elif booking.quoted_fare_riel is None:
            transition_error = InvalidBookingTransition("This booking does not have a quoted fare yet.")
        else:
            available, reason = check_driver_slot(
                pre_driver_id, booking.start_at, booking.end_at, exclude_booking_id=booking.pk, now=now
            )
            if not available:
                transition_error = SlotUnavailable(reason)
            else:
                booking.status = Status.CONFIRMED
                booking.agreed_fare_riel = booking.quoted_fare_riel
                booking.visitor_confirmed_at = now
                booking.expires_at = None
                booking.save(
                    update_fields=[
                        "status",
                        "agreed_fare_riel",
                        "visitor_confirmed_at",
                        "expires_at",
                        "updated_at",
                    ]
                )
                notify_booking_event(
                    booking.driver.user_id,
                    Notification.Kind.BOOKING_CONFIRMED,
                    "Booking confirmed!",
                    f"Booking #{booking.pk} to {booking.destination.name_en} on {booking.travel_date.isoformat()} at {booking.pickup_time:%H:%M} is confirmed ({booking.agreed_fare_riel:,}៛).",
                    booking,
                    link_url="/driver/bookings",
                )
    if transition_error is not None:
        raise transition_error
    return booking


def cancel_booking(booking_id, actor_user, *, reason=""):
    """Visitor, assigned driver, or moderator cancels a pending/accepted/confirmed booking."""
    now = timezone.now()
    pre_driver_id = Booking.objects.filter(pk=booking_id).values_list("driver_id", flat=True).first()
    if pre_driver_id is None:
        raise Booking.DoesNotExist
    expire_stale_bookings(driver_id=pre_driver_id, now=now)
    transition_error = None
    with transaction.atomic():
        DriverProfile.objects.select_for_update().get(pk=pre_driver_id)
        expire_stale_bookings(driver_id=pre_driver_id, now=now)

        booking = (
            Booking.objects.select_for_update()
            .select_related("destination", "driver")
            .get(pk=booking_id)
        )
        is_visitor = booking.visitor_id == actor_user.pk
        is_driver = booking.driver.user_id == actor_user.pk
        if not (is_visitor or is_driver or actor_user.is_moderator):
            raise BookingPermissionError("You do not have permission to cancel this booking.")
        if booking.status not in Status.values or booking.status not in Booking.BLOCKING_STATUSES:
            transition_error = InvalidBookingTransition(
                f"Cannot cancel a booking that is already {booking.status}."
            )
        else:
            clean_reason = (reason or "").strip()[:300]
            booking.status = Status.CANCELLED
            booking.cancelled_at = now
            booking.cancelled_by = actor_user
            booking.cancellation_reason = clean_reason
            booking.expires_at = None
            booking.save(
                update_fields=[
                    "status",
                    "cancelled_at",
                    "cancelled_by",
                    "cancellation_reason",
                    "expires_at",
                    "updated_at",
                ]
            )

            suffix = f" Reason: {clean_reason}" if clean_reason else ""
            if is_visitor:
                notify_booking_event(
                    booking.driver.user_id,
                    Notification.Kind.BOOKING_CANCELLED,
                    "Booking cancelled by visitor",
                    f"Booking #{booking.pk} to {booking.destination.name_en} was cancelled.{suffix}",
                    booking,
                    link_url="/driver/bookings",
                )
            else:
                notify_booking_event(
                    booking.visitor_id,
                    Notification.Kind.BOOKING_CANCELLED,
                    "Booking cancelled",
                    f"Your booking to {booking.destination.name_en} with {booking.driver.display_name} was cancelled.{suffix}",
                    booking,
                    link_url="/my-bookings",
                )
    if transition_error is not None:
        raise transition_error
    return booking


def complete_booking(booking_id, driver_user):
    """Assigned driver marks a confirmed booking as completed."""
    now = timezone.now()
    with transaction.atomic():
        booking = (
            Booking.objects.select_for_update()
            .select_related("destination", "driver")
            .get(pk=booking_id)
        )
        if booking.driver.user_id != driver_user.pk:
            raise BookingPermissionError("Only the assigned driver can mark this trip completed.")
        if booking.status != Status.CONFIRMED:
            raise InvalidBookingTransition(
                f"Only confirmed bookings can be completed (current status: {booking.status})."
            )

        booking.status = Status.COMPLETED
        booking.completed_at = now
        booking.save(update_fields=["status", "completed_at", "updated_at"])
        notify_booking_event(
            booking.visitor_id,
            Notification.Kind.BOOKING_COMPLETED,
            "Trip completed",
            f"Your trip to {booking.destination.name_en} with {booking.driver.display_name} was marked completed.",
            booking,
            link_url="/my-bookings",
        )
    return booking


def review_driver_profile(driver_id, reviewer, decision, reason=""):
    """Admin approves, rejects, or suspends a driver verification profile."""
    allowed = (
        DriverProfile.ApprovalStatus.APPROVED,
        DriverProfile.ApprovalStatus.REJECTED,
        DriverProfile.ApprovalStatus.SUSPENDED,
    )
    if decision not in allowed:
        raise BookingValidationError("Invalid driver review decision.")

    with transaction.atomic():
        profile = DriverProfile.objects.select_for_update().select_related("user").get(pk=driver_id)
        profile.approval_status = decision
        profile.reviewed_by = reviewer
        profile.reviewed_at = timezone.now()
        profile.review_note = (reason or "").strip()
        profile.save(update_fields=["approval_status", "reviewed_by", "reviewed_at", "review_note", "updated_at"])
        notify_driver_reviewed(profile, decision, reason=profile.review_note)
    return profile


def replace_driver_destinations(driver_user, rows, *, expected_version=None):
    """Atomically replace a driver's active destination links with optimistic version checks.

    - Locks the DriverProfile row (`select_for_update`) to serialize concurrent edits.
    - If `expected_version` is supplied and mismatches `profile.destinations_version`,
      raises `DestinationsVersionConflict` carrying the fresh version and active links.
    - Preserves links to temporarily inactive destinations instead of silently deleting them.
    - Increments `destinations_version` on every successful update.
    """
    with transaction.atomic():
        profile = DriverProfile.objects.select_for_update().get(user=driver_user)
        if expected_version is not None and expected_version != profile.destinations_version:
            current = list(
                DriverDestination.objects.filter(
                    driver=profile, destination__is_active=True
                ).select_related("destination")
            )
            raise DestinationsVersionConflict(profile.destinations_version, current)

        existing_durations = dict(
            DriverDestination.objects.filter(
                driver=profile, destination__is_active=True
            ).values_list("destination_id", "estimated_duration_minutes")
        )
        seen = set()
        entries = []
        for row in rows:
            dest = row["destination"]
            if dest.pk in seen:
                continue
            seen.add(dest.pk)
            if "estimated_duration_minutes" in row:
                custom_duration = row["estimated_duration_minutes"]
            else:
                custom_duration = existing_durations.get(dest.pk)
            entries.append(
                DriverDestination(
                    driver=profile,
                    destination=dest,
                    default_fare_riel=row.get("default_fare_riel"),
                    estimated_duration_minutes=custom_duration,
                )
            )

        DriverDestination.objects.filter(
            driver=profile, destination__is_active=True
        ).delete()
        if entries:
            DriverDestination.objects.bulk_create(entries)

        DriverProfile.objects.filter(pk=profile.pk).update(
            destinations_version=F("destinations_version") + 1
        )
        profile.refresh_from_db(fields=["destinations_version"])

        saved = list(
            DriverDestination.objects.filter(
                driver=profile, destination__is_active=True
            ).select_related("destination")
        )
        return saved, profile.destinations_version


def submit_destination_request(
    driver_user,
    *,
    name_en,
    area,
    address,
    estimated_duration_minutes,
    estimated_fare_riel,
    name_km="",
    description_en="",
    description_km="",
    driver_note="",
    location=None,
    latitude=None,
    longitude=None,
    photo=None,
):
    """Create a pending DestinationRequest for an approved driver with duplicate & cap checks."""
    clean_name_en = " ".join((name_en or "").split())
    clean_name_km = " ".join((name_km or "").split())
    clean_address = " ".join((address or "").split())
    if len(clean_name_en) < 2:
        raise BookingValidationError("Enter a destination name (at least 2 characters).")
    if len(clean_address) < 2:
        raise BookingValidationError("Enter the destination location or address.")

    max_pending = getattr(settings, "DESTINATION_REQUEST_MAX_PENDING_PER_DRIVER", 5)

    with transaction.atomic():
        profile = (
            DriverProfile.objects.select_for_update()
            .select_related("user")
            .get(user=driver_user)
        )
        if (
            profile.approval_status != DriverProfile.ApprovalStatus.APPROVED
            or not profile.user.is_active
        ):
            raise BookingPermissionError(
                "Only approved, active drivers can submit destination requests."
            )

        existing_dest = Destination.objects.filter(
            is_active=True, name_en__iexact=clean_name_en
        ).first()
        if existing_dest is None and clean_name_km:
            existing_dest = Destination.objects.filter(
                is_active=True, name_km__iexact=clean_name_km
            ).first()
        if existing_dest is not None:
            raise BookingValidationError(
                f'"{existing_dest.name_en}" already exists in official destinations. '
                "You can select it directly from your routes."
            )

        if DestinationRequest.objects.filter(
            driver=profile,
            status=DestinationRequest.Status.PENDING,
            name_en__iexact=clean_name_en,
        ).exists():
            raise BookingValidationError(
                "You already have a pending request for this destination."
            )

        pending_count = DestinationRequest.objects.filter(
            driver=profile,
            status=DestinationRequest.Status.PENDING,
        ).count()
        if pending_count >= max_pending:
            raise BookingValidationError(
                f"You already have {max_pending} pending destination requests. "
                "Wait for moderator review or withdraw an existing request first."
            )

        dest_request = DestinationRequest.objects.create(
            driver=profile,
            name_en=clean_name_en,
            name_km=clean_name_km,
            description_en=(description_en or "").strip()[:2000],
            description_km=(description_km or "").strip()[:2000],
            area=area,
            location=location,
            address=clean_address[:255],
            latitude=latitude,
            longitude=longitude,
            photo=photo,
            estimated_fare_riel=estimated_fare_riel,
            estimated_duration_minutes=estimated_duration_minutes,
            driver_note=(driver_note or "").strip()[:400],
            status=DestinationRequest.Status.PENDING,
        )
        notify_destination_request(dest_request)

    return dest_request


def cancel_destination_request(request_id, driver_user):
    """Allow an approved driver to withdraw their own still-pending destination request."""
    with transaction.atomic():
        profile = DriverProfile.objects.select_for_update().get(user=driver_user)
        if profile.approval_status != DriverProfile.ApprovalStatus.APPROVED:
            raise BookingPermissionError(
                "Your driver account must be approved by an admin first."
            )
        dest_request = DestinationRequest.objects.select_for_update().get(pk=request_id)
        if dest_request.driver_id != profile.pk:
            raise BookingPermissionError(
                "You do not have permission to modify this destination request."
            )
        if dest_request.status != DestinationRequest.Status.PENDING:
            raise InvalidBookingTransition(
                f"Only pending requests can be withdrawn (current status: {dest_request.status})."
            )
        dest_request.delete()


_STOP_TOKENS = frozenset({"the", "of", "in", "at", "and", "to", "a", "an", "battambang"})


def _name_tokens(value):
    tokens = re.findall(r"[a-z0-9]+", (value or "").lower())
    filtered = {t for t in tokens if len(t) >= 3 and t not in _STOP_TOKENS}
    return filtered or {t for t in tokens if len(t) >= 2}


def _haversine_meters(lat1, lng1, lat2, lng2):
    r = 6_371_000.0
    p1 = math.radians(float(lat1))
    p2 = math.radians(float(lat2))
    dp = math.radians(float(lat2) - float(lat1))
    dl = math.radians(float(lng2) - float(lng1))
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def find_potential_duplicate_destinations(dest_request, *, destinations=None, limit=5):
    """Return existing Destination records that closely match a driver suggestion.

    Checks exact/near English or Khmer names and geographic proximity (<= 500 m)
    so moderators can link to an existing official destination instead of creating
    a duplicate record.
    """
    candidates = (
        destinations
        if destinations is not None
        else Destination.objects.select_related("area", "location").all()
    )

    req_en = " ".join((dest_request.name_en or "").split()).lower()
    req_km = " ".join((dest_request.name_km or "").split()).lower()
    req_tokens = _name_tokens(req_en)
    req_lat = dest_request.latitude
    req_lng = dest_request.longitude

    matches = []
    for dest in candidates:
        reasons = []
        score = 0
        distance_meters = None

        cand_en = " ".join((dest.name_en or "").split()).lower()
        cand_km = " ".join((dest.name_km or "").split()).lower()

        if req_en and cand_en == req_en:
            reasons.append("exact_name")
            score += 100
        elif req_km and cand_km and cand_km == req_km:
            reasons.append("exact_name")
            score += 100
        else:
            name_similar = False
            if len(req_en) >= 4 and len(cand_en) >= 4 and (req_en in cand_en or cand_en in req_en):
                name_similar = True
            elif req_km and cand_km and len(req_km) >= 3 and len(cand_km) >= 3 and (
                req_km in cand_km or cand_km in req_km
            ):
                name_similar = True
            else:
                cand_tokens = _name_tokens(cand_en)
                if req_tokens and cand_tokens:
                    overlap = req_tokens & cand_tokens
                    union = req_tokens | cand_tokens
                    if overlap and (len(overlap) >= 2 or (len(overlap) / len(union)) >= 0.45):
                        name_similar = True
            if name_similar:
                reasons.append("similar_name")
                score += 65 if dest.area_id == dest_request.area_id else 55

        cand_lat = dest.latitude if dest.latitude is not None else (
            dest.location.latitude if dest.location_id else None
        )
        cand_lng = dest.longitude if dest.longitude is not None else (
            dest.location.longitude if dest.location_id else None
        )
        if (
            req_lat is not None
            and req_lng is not None
            and cand_lat is not None
            and cand_lng is not None
        ):
            dist = _haversine_meters(req_lat, req_lng, cand_lat, cand_lng)
            if dist <= 500.0:
                reasons.append("nearby_coords")
                distance_meters = int(round(dist))
                score += 50

        if score > 0:
            matches.append((score, 1 if dest.is_active else 0, dest.name_en.lower(), dest, reasons, distance_meters))

    matches.sort(key=lambda row: (-row[0], -row[1], row[2]))
    return [
        {
            "destination": row[3],
            "match_reasons": row[4],
            "distance_meters": row[5],
        }
        for row in matches[:limit]
    ]


def approve_destination_request(
    request_id,
    reviewer,
    *,
    mode="create_new",
    existing_destination=None,
    overrides=None,
    review_note="",
):
    """Moderator approves a pending DestinationRequest.

    - Preserves all driver-submitted fields on DestinationRequest immutably; any moderator
      edits before creation are applied to the new Destination and recorded in
      `approved_overrides`.
    - Supports `mode="link_existing"` to link the driver to an existing official
      Destination without modifying or overwriting that Destination record.
    - Atomically links the driver via DriverDestination and increments
      `DriverProfile.destinations_version` to prevent stale route sync overwrites.
    """
    if not getattr(reviewer, "is_moderator", False):
        raise BookingPermissionError("Only moderators can approve destination requests.")

    if mode not in ("create_new", "link_existing"):
        raise BookingValidationError("Invalid approval mode.")

    overrides = overrides or {}
    clean_note = (review_note or "").strip()[:400]

    with transaction.atomic():
        dest_request = (
            DestinationRequest.objects.select_for_update(of=("self",))
            .select_related("driver", "driver__user", "area", "location")
            .get(pk=request_id)
        )
        if dest_request.status != DestinationRequest.Status.PENDING:
            raise InvalidBookingTransition(
                f"Only pending destination requests can be approved (current status: {dest_request.status})."
            )

        driver = DriverProfile.objects.select_for_update().get(pk=dest_request.driver_id)

        if mode == "link_existing":
            if existing_destination is None:
                raise BookingValidationError("Select an existing destination to link.")
            destination = Destination.objects.get(pk=existing_destination.pk)
            if not destination.is_active:
                raise BookingValidationError(
                    "Cannot link to an inactive destination. Activate it first or create a new destination."
                )
            resolution_type = DestinationRequest.ResolutionType.LINKED_EXISTING
            recorded_overrides = {}
        else:
            raw_name_en = overrides["name_en"] if "name_en" in overrides else dest_request.name_en
            final_name_en = " ".join((raw_name_en or "").split())
            if len(final_name_en) < 2:
                raise BookingValidationError("Destination English name must be at least 2 characters.")

            raw_name_km = overrides["name_km"] if "name_km" in overrides else dest_request.name_km
            final_name_km = " ".join((raw_name_km or "").split())

            raw_desc_en = (
                overrides["description_en"]
                if "description_en" in overrides
                else dest_request.description_en
            )
            final_desc_en = (raw_desc_en or "").strip()[:2000]

            raw_desc_km = (
                overrides["description_km"]
                if "description_km" in overrides
                else dest_request.description_km
            )
            final_desc_km = (raw_desc_km or "").strip()[:2000]

            final_area = (
                overrides["area"]
                if "area" in overrides and overrides["area"] is not None
                else dest_request.area
            )
            final_location = (
                overrides["location"] if "location" in overrides else dest_request.location
            )

            raw_address = overrides["address"] if "address" in overrides else dest_request.address
            final_address = " ".join((raw_address or "").split())[:255]

            final_lat = overrides["latitude"] if "latitude" in overrides else dest_request.latitude
            final_lng = overrides["longitude"] if "longitude" in overrides else dest_request.longitude
            if (final_lat is None) != (final_lng is None):
                raise BookingValidationError(
                    "Provide both latitude and longitude, or leave both empty."
                )

            final_duration = (
                overrides["estimated_duration_minutes"]
                if "estimated_duration_minutes" in overrides
                and overrides["estimated_duration_minutes"] is not None
                else dest_request.estimated_duration_minutes
            )
            final_fare = (
                overrides["suggested_fare_riel"]
                if "suggested_fare_riel" in overrides
                else dest_request.estimated_fare_riel
            )
            final_active = (
                bool(overrides["is_active"])
                if "is_active" in overrides and overrides["is_active"] is not None
                else True
            )

            # Never overwrite an existing destination record accidentally.
            dup_en = Destination.objects.filter(name_en__iexact=final_name_en).first()
            if dup_en is not None:
                raise BookingValidationError(
                    f'A destination named "{dup_en.name_en}" already exists. '
                    "Edit the name or choose 'Link to existing destination' instead."
                )
            if final_name_km:
                dup_km = Destination.objects.filter(name_km__iexact=final_name_km).first()
                if dup_km is not None:
                    raise BookingValidationError(
                        f'A destination with Khmer name "{dup_km.name_km}" already exists. '
                        "Edit the Khmer name or choose 'Link to existing destination' instead."
                    )

            recorded_overrides = {}
            if final_name_en != dest_request.name_en:
                recorded_overrides["name_en"] = final_name_en
            if final_name_km != dest_request.name_km:
                recorded_overrides["name_km"] = final_name_km
            if final_desc_en != dest_request.description_en:
                recorded_overrides["description_en"] = final_desc_en
            if final_desc_km != dest_request.description_km:
                recorded_overrides["description_km"] = final_desc_km
            if final_area.pk != dest_request.area_id:
                recorded_overrides["area"] = final_area.pk
            if (final_location.pk if final_location else None) != dest_request.location_id:
                recorded_overrides["location"] = final_location.pk if final_location else None
            if final_address != dest_request.address:
                recorded_overrides["address"] = final_address
            if final_lat != dest_request.latitude:
                recorded_overrides["latitude"] = str(final_lat) if final_lat is not None else None
            if final_lng != dest_request.longitude:
                recorded_overrides["longitude"] = str(final_lng) if final_lng is not None else None
            if final_duration != dest_request.estimated_duration_minutes:
                recorded_overrides["estimated_duration_minutes"] = final_duration
            if final_fare != dest_request.estimated_fare_riel:
                recorded_overrides["suggested_fare_riel"] = final_fare
            if not final_active:
                recorded_overrides["is_active"] = False

            uploaded_photo = overrides.get("photo")
            clear_photo = bool(overrides.get("clear_photo", False))
            if uploaded_photo:
                recorded_overrides["photo"] = "replaced"
            elif clear_photo and dest_request.photo:
                recorded_overrides["photo"] = "removed"

            try:
                destination = Destination.objects.create(
                    name_en=final_name_en,
                    name_km=final_name_km,
                    description_en=final_desc_en,
                    description_km=final_desc_km,
                    area=final_area,
                    location=final_location,
                    address=final_address,
                    latitude=final_lat,
                    longitude=final_lng,
                    estimated_duration_minutes=final_duration,
                    suggested_fare_riel=final_fare,
                    is_active=final_active,
                    photo=uploaded_photo if uploaded_photo else None,
                )
            except IntegrityError:
                raise BookingValidationError(
                    "A destination with that name already exists. Link to the existing destination or choose a different name."
                )

            if not uploaded_photo and not clear_photo and dest_request.photo:
                try:
                    with dest_request.photo.open("rb") as src:
                        raw_bytes = src.read()
                    filename = os.path.basename(dest_request.photo.name) or f"dest_{destination.pk}.jpg"
                    destination.photo.save(filename, ContentFile(raw_bytes), save=True)
                except (OSError, ValueError):
                    pass

            resolution_type = DestinationRequest.ResolutionType.CREATED_NEW

        DriverDestination.objects.get_or_create(
            driver=driver,
            destination=destination,
            defaults={
                "default_fare_riel": dest_request.estimated_fare_riel,
                "estimated_duration_minutes": dest_request.estimated_duration_minutes,
            },
        )
        DriverProfile.objects.filter(pk=driver.pk).update(
            destinations_version=F("destinations_version") + 1
        )

        dest_request.status = DestinationRequest.Status.APPROVED
        dest_request.resolution_type = resolution_type
        dest_request.resolved_destination = destination
        dest_request.approved_overrides = recorded_overrides
        dest_request.reviewed_by = reviewer
        dest_request.reviewed_at = timezone.now()
        dest_request.review_note = clean_note
        dest_request.save(
            update_fields=[
                "status",
                "resolution_type",
                "resolved_destination",
                "approved_overrides",
                "reviewed_by",
                "reviewed_at",
                "review_note",
                "updated_at",
            ]
        )

        mark_destination_request_notifications_read(dest_request.pk)
        notify_destination_request_reviewed(
            dest_request, reviewer, "approved", reason=clean_note
        )

    return dest_request


def reject_destination_request(request_id, reviewer, *, reason=""):
    """Moderator rejects a pending DestinationRequest with an optional reason visible to the driver."""
    if not getattr(reviewer, "is_moderator", False):
        raise BookingPermissionError("Only moderators can reject destination requests.")

    clean_reason = (reason or "").strip()[:400]

    with transaction.atomic():
        dest_request = (
            DestinationRequest.objects.select_for_update(of=("self",))
            .select_related("driver", "driver__user")
            .get(pk=request_id)
        )
        if dest_request.status != DestinationRequest.Status.PENDING:
            raise InvalidBookingTransition(
                f"Only pending destination requests can be rejected (current status: {dest_request.status})."
            )

        dest_request.status = DestinationRequest.Status.REJECTED
        dest_request.reviewed_by = reviewer
        dest_request.reviewed_at = timezone.now()
        dest_request.review_note = clean_reason
        dest_request.save(
            update_fields=[
                "status",
                "reviewed_by",
                "reviewed_at",
                "review_note",
                "updated_at",
            ]
        )

        mark_destination_request_notifications_read(dest_request.pk)
        notify_destination_request_reviewed(
            dest_request, reviewer, "rejected", reason=clean_reason
        )

    return dest_request

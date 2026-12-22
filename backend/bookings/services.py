from datetime import datetime, timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from accounts.models import Notification
from accounts.notifications import notify_booking_event, notify_driver_reviewed

from .models import Booking, DriverBlockedSlot, DriverDestination, DriverProfile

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

    duration = duration_minutes or destination.estimated_duration_minutes
    max_duration = getattr(settings, "BOOKING_MAX_DURATION_MINUTES", 720)
    if not 15 <= duration <= max_duration:
        raise BookingValidationError(f"Trip duration must be between 15 and {max_duration} minutes.")

    start_at, end_at = build_booking_window(travel_date, pickup_time, duration)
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
        if not DriverDestination.objects.filter(driver=driver, destination=destination).exists():
            raise BookingValidationError("This driver does not serve the selected destination.")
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

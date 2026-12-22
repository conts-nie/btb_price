from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone

from .models import Notification

User = get_user_model()

PENDING_NOTIFICATION_KINDS = (
    Notification.Kind.SUBMISSION_PENDING,
    Notification.Kind.SUBMISSION_FLAGGED,
)


def _active_moderators(exclude_user_id=None):
    qs = User.objects.filter(is_active=True).filter(
        Q(is_staff=True) | Q(is_superuser=True) | Q(role=User.Role.ADMIN)
    )
    if exclude_user_id is not None:
        qs = qs.exclude(pk=exclude_user_id)
    return qs


def notify_new_submission(submission):
    """Notify every active staff/moderator when a new pending price submission arrives."""
    existing_recipient_ids = set(
        Notification.objects.filter(
            kind__in=PENDING_NOTIFICATION_KINDS,
            metadata__submission_id=submission.pk,
        ).values_list("recipient_id", flat=True)
    )
    moderators = [
        mod for mod in _active_moderators() if mod.pk not in existing_recipient_ids
    ]
    if not moderators:
        return []

    is_flagged = bool(submission.is_outlier or submission.is_duplicate)
    kind = (
        Notification.Kind.SUBMISSION_FLAGGED
        if is_flagged
        else Notification.Kind.SUBMISSION_PENDING
    )
    item_name = submission.display_name
    item_name_km = submission.item.name_km if submission.item_id else ""
    location_name = submission.location.name if submission.location_id else ""
    actor_username = submission.user.username if submission.user_id else ""
    price_str = f"{submission.price_riel:,}៛"

    if is_flagged:
        title = "Flagged price submission"
        message = f"{actor_username} submitted {item_name} ({price_str}) at {location_name} — needs review."
        link_url = "/manage/review?filter=flagged"
    else:
        title = "New price submission"
        message = f"{actor_username} submitted {item_name} ({price_str}) at {location_name}."
        link_url = "/manage/review"

    metadata = {
        "submission_id": submission.pk,
        "actor_username": actor_username,
        "item_name": item_name,
        "item_name_km": item_name_km,
        "location_name": location_name,
        "price_riel": submission.price_riel,
        "flag_note": submission.flag_note or "",
    }
    records = [
        Notification(
            recipient=mod,
            kind=kind,
            title=title,
            message=message[:300],
            metadata=metadata,
            link_url=link_url,
        )
        for mod in moderators
    ]
    return Notification.objects.bulk_create(records)


def mark_submission_notifications_read(submission_id):
    """Mark pending/flagged notifications for a submission read for all staff/moderators."""
    return Notification.objects.filter(
        kind__in=PENDING_NOTIFICATION_KINDS,
        is_read=False,
        metadata__submission_id=submission_id,
    ).update(is_read=True, read_at=timezone.now())


def backfill_pending_submission_notifications():
    """Create missing notifications for currently pending PriceSubmissions (idempotent)."""
    from prices.models import PriceSubmission

    pending = (
        PriceSubmission.objects.filter(status=PriceSubmission.Status.PENDING)
        .select_related("item", "location", "user")
        .order_by("created_at")
    )
    pending_count = 0
    created_count = 0
    for submission in pending:
        pending_count += 1
        created_count += len(notify_new_submission(submission))
    return pending_count, created_count


def cleanup_stale_submission_notifications():
    """Mark read any unread pending/flagged notification whose submission is no longer pending."""
    from prices.models import PriceSubmission

    pending_ids = set(
        PriceSubmission.objects.filter(status=PriceSubmission.Status.PENDING).values_list(
            "id", flat=True
        )
    )
    stale_ids = [
        notif.id
        for notif in Notification.objects.filter(
            kind__in=PENDING_NOTIFICATION_KINDS,
            is_read=False,
        ).only("id", "metadata")
        if (notif.metadata or {}).get("submission_id") not in pending_ids
    ]
    if not stale_ids:
        return 0
    return Notification.objects.filter(pk__in=stale_ids).update(
        is_read=True, read_at=timezone.now()
    )


def notify_submission_reviewed(submission, reviewer, decision, reason=""):
    """Notify the submitter when a moderator approves or rejects their submission."""
    if not submission.user_id or (reviewer and submission.user_id == reviewer.pk):
        return None

    item_name = submission.display_name
    item_name_km = submission.item.name_km if submission.item_id else ""
    location_name = submission.location.name if submission.location_id else ""
    price_str = f"{submission.price_riel:,}៛"

    if decision == "approved":
        kind = Notification.Kind.SUBMISSION_APPROVED
        title = "Price submission approved"
        message = f"Your price for {item_name} ({price_str}) at {location_name} was approved."
        link_url = f"/items/{submission.item_id}" if submission.item_id else "/my-prices"
    else:
        kind = Notification.Kind.SUBMISSION_REJECTED
        title = "Price submission rejected"
        suffix = f" Reason: {reason}" if reason else ""
        message = f"Your price for {item_name} ({price_str}) at {location_name} was rejected.{suffix}"
        link_url = "/my-prices"

    return Notification.objects.create(
        recipient_id=submission.user_id,
        kind=kind,
        title=title,
        message=message[:300],
        metadata={
            "submission_id": submission.pk,
            "actor_username": reviewer.username if reviewer else "",
            "item_name": item_name,
            "item_name_km": item_name_km,
            "location_name": location_name,
            "price_riel": submission.price_riel,
            "reason": reason or "",
        },
        link_url=link_url,
    )


def notify_new_comment(comment):
    """Notify active moderators and the submission owner when a comment is posted."""
    submission = comment.submission
    item_name = submission.display_name
    item_name_km = submission.item.name_km if submission.item_id else ""
    actor_username = comment.user.username if comment.user_id else ""
    preview = (comment.text or "").strip()[:120]

    records = []
    notified_ids = {comment.user_id}

    for mod in _active_moderators(exclude_user_id=comment.user_id):
        notified_ids.add(mod.pk)
        records.append(
            Notification(
                recipient=mod,
                kind=Notification.Kind.NEW_COMMENT,
                title="New community comment",
                message=f'{actor_username} commented on {item_name}: "{preview}"'[:300],
                metadata={
                    "submission_id": submission.pk,
                    "comment_id": comment.pk,
                    "actor_username": actor_username,
                    "item_name": item_name,
                    "item_name_km": item_name_km,
                    "comment_preview": preview,
                    "audience": "moderator",
                },
                link_url="/manage/comments",
            )
        )

    if submission.user_id and submission.user_id not in notified_ids:
        records.append(
            Notification(
                recipient_id=submission.user_id,
                kind=Notification.Kind.NEW_COMMENT,
                title="New comment on your price",
                message=f'{actor_username} commented on {item_name}: "{preview}"'[:300],
                metadata={
                    "submission_id": submission.pk,
                    "comment_id": comment.pk,
                    "actor_username": actor_username,
                    "item_name": item_name,
                    "item_name_km": item_name_km,
                    "comment_preview": preview,
                    "audience": "owner",
                },
                link_url=f"/items/{submission.item_id}" if submission.item_id else "/my-prices",
            )
        )

    if not records:
        return []
    return Notification.objects.bulk_create(records)


def notify_driver_application(profile):
    """Notify all active moderators when a driver submits an application for review."""
    moderators = list(_active_moderators(exclude_user_id=profile.user_id))
    if not moderators:
        return []
    records = [
        Notification(
            recipient=mod,
            kind=Notification.Kind.DRIVER_APPLICATION,
            title="New driver application",
            message=f"{profile.display_name} ({profile.vehicle_plate}) submitted a driver verification request."[:300],
            metadata={
                "driver_id": profile.pk,
                "display_name": profile.display_name,
                "vehicle_plate": profile.vehicle_plate,
            },
            link_url="/manage/drivers",
        )
        for mod in moderators
    ]
    return Notification.objects.bulk_create(records)


def notify_driver_reviewed(profile, decision, reason=""):
    """Notify a driver when an admin approves, rejects, or suspends their profile."""
    if decision == "approved":
        title = "Driver profile approved"
        message = "Your driver profile is approved. Visitors can now find and book you."
    elif decision == "suspended":
        title = "Driver profile suspended"
        suffix = f" Reason: {reason}" if reason else ""
        message = f"Your driver profile has been suspended.{suffix}"
    else:
        title = "Driver application rejected"
        suffix = f" Reason: {reason}" if reason else ""
        message = f"Your driver application was rejected.{suffix}"

    return Notification.objects.create(
        recipient_id=profile.user_id,
        kind=Notification.Kind.DRIVER_REVIEWED,
        title=title,
        message=message[:300],
        metadata={
            "driver_id": profile.pk,
            "approval_status": decision,
            "reason": reason or "",
        },
        link_url="/driver/profile",
    )


def notify_booking_event(recipient_id, kind, title, message, booking, link_url="/my-bookings"):
    """Create a booking lifecycle notification for a visitor or driver."""
    if not recipient_id:
        return None
    return Notification.objects.create(
        recipient_id=recipient_id,
        kind=kind,
        title=title[:160],
        message=message[:300],
        metadata={
            "booking_id": booking.pk,
            "status": booking.status,
            "destination_id": booking.destination_id,
            "driver_id": booking.driver_id,
            "travel_date": booking.travel_date.isoformat() if booking.travel_date else "",
            "pickup_time": booking.pickup_time.strftime("%H:%M") if booking.pickup_time else "",
            "quoted_fare_riel": booking.quoted_fare_riel,
            "agreed_fare_riel": booking.agreed_fare_riel,
        },
        link_url=link_url,
    )


def notify_destination_request(dest_request):
    """Notify all active moderators when an approved driver suggests a new destination."""
    moderators = list(_active_moderators(exclude_user_id=dest_request.driver.user_id))
    if not moderators:
        return []
    driver_name = dest_request.driver.display_name
    records = [
        Notification(
            recipient=mod,
            kind=Notification.Kind.DESTINATION_REQUESTED,
            title="New destination suggestion",
            message=f"{driver_name} suggested a new destination: {dest_request.name_en}."[:300],
            metadata={
                "destination_request_id": dest_request.pk,
                "driver_id": dest_request.driver_id,
                "driver_name": driver_name,
                "name_en": dest_request.name_en,
                "name_km": dest_request.name_km,
            },
            link_url="/manage/destinations?tab=requests",
        )
        for mod in moderators
    ]
    return Notification.objects.bulk_create(records)


def mark_destination_request_notifications_read(request_id):
    """Mark pending destination-request notifications read for all moderators once reviewed."""
    return Notification.objects.filter(
        kind=Notification.Kind.DESTINATION_REQUESTED,
        is_read=False,
        metadata__destination_request_id=request_id,
    ).update(is_read=True, read_at=timezone.now())


def notify_destination_request_reviewed(dest_request, reviewer, decision, reason=""):
    """Notify the submitting driver when a moderator approves or rejects their suggestion."""
    recipient_id = dest_request.driver.user_id if dest_request.driver_id else None
    if not recipient_id:
        return None

    clean_reason = (reason or "").strip()
    resolved_name = (
        dest_request.resolved_destination.name_en
        if dest_request.resolved_destination_id
        else dest_request.name_en
    )

    if decision == "approved":
        title = "Destination suggestion approved"
        if (
            dest_request.resolution_type == "linked_existing"
            and dest_request.resolved_destination_id
        ):
            message = (
                f'Your suggestion "{dest_request.name_en}" was approved and linked to '
                f'"{resolved_name}". It is now in your routes.'
            )
        else:
            message = f'"{resolved_name}" was approved and added to your routes.'
        if clean_reason:
            message = f"{message} Note: {clean_reason}"
    else:
        title = "Destination suggestion rejected"
        suffix = f" Reason: {clean_reason}" if clean_reason else ""
        message = f'Your destination suggestion "{dest_request.name_en}" was rejected.{suffix}'

    return Notification.objects.create(
        recipient_id=recipient_id,
        kind=Notification.Kind.DESTINATION_REQUEST_REVIEWED,
        title=title[:160],
        message=message[:300],
        metadata={
            "destination_request_id": dest_request.pk,
            "status": decision,
            "resolution_type": dest_request.resolution_type or "",
            "resolved_destination_id": dest_request.resolved_destination_id,
            "name_en": dest_request.name_en,
            "resolved_name_en": resolved_name,
            "actor_username": reviewer.username if reviewer else "",
            "reason": clean_reason,
        },
        link_url="/driver/destination-requests",
    )

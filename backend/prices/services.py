from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Count, Max
from django.utils import timezone

from accounts.notifications import (
    mark_submission_notifications_read,
    notify_new_submission,
    notify_submission_reviewed,
)
from catalog.models import Item, Location

from .models import ModerationReview, PriceConfirmation, PriceSubmission, SubmissionPhoto
from .quality import evaluate_flags, recheck_pending_duplicates_for

HOURLY_SUBMISSION_LIMIT = 30


class PhoneNotVerified(Exception):
    """Someone without a verified phone number tried to submit a price."""


class AlreadyReviewed(Exception):
    """The price was approved or rejected before this decision."""

    def __init__(self, status):
        super().__init__(status)
        self.status = status


class ItemRequired(Exception):
    """A price cannot be approved until it is linked to an item."""


class PlaceNotApproved(Exception):
    """The price is at a user-added place that has not been approved yet."""


class Flagged(Exception):
    """The automatic checks flagged this price and the moderator has not confirmed it."""

    def __init__(self, note=""):
        super().__init__(note)
        self.note = note


class NotCurrentPrice(Exception):
    """Only an active current approved price can be re-verified."""


def clean_text(value):
    return " ".join((value or "").split())


def clean_description(value):
    if value is None:
        return ""
    return str(value).replace("\r\n", "\n").replace("\r", "\n").strip()


def clean_target(category, item, suggested_name):
    """Checks the 'what was bought' part. Returns (category, item, suggested_name, errors)."""
    errors = {}
    suggested_name = clean_text(suggested_name)
    if item is not None:
        if category is not None and item.category_id != category.id:
            errors["item"] = "This item is not in that category."
        category = item.category
        suggested_name = ""
    else:
        if category is None:
            errors["category"] = "Choose a category."
        if not 2 <= len(suggested_name) <= 150:
            errors["suggested_name"] = "Choose an item, or type what you bought (2 to 150 characters)."
    return category, item, suggested_name, errors


def clean_place(location, area, new_name):
    """Checks the 'where' part. Returns (location, area, new_name, errors)."""
    errors = {}
    new_name = clean_text(new_name)
    if location is not None:
        return location, None, "", errors
    if not 2 <= len(new_name) <= 150:
        errors["new_place_name"] = "Choose an existing place, or type the name of a new one (2 to 150 characters)."
    if area is None:
        errors["new_place_area"] = "Choose the area for the new place."
    return None, area, new_name, errors


def find_or_create_place(area, name, latitude=None, longitude=None, address=""):
    """Reuses a place with the same name in the same area, otherwise adds it as not approved.

    A map pin and optional address are saved with a new place.
    An existing place only gets the pin/address if it has none yet.
    """
    address = clean_text(address)[:255]
    existing = Location.objects.filter(area=area, name__iexact=name).first()
    if existing:
        update_fields = []
        has_pin = existing.latitude is not None and existing.longitude is not None
        if not has_pin and latitude is not None and longitude is not None:
            existing.latitude = latitude
            existing.longitude = longitude
            update_fields.extend(["latitude", "longitude"])
        if not existing.address and address:
            existing.address = address
            update_fields.append("address")
        if update_fields:
            existing.save(update_fields=update_fields)
        return existing
    return Location.objects.create(
        area=area,
        name=name,
        address=address,
        latitude=latitude,
        longitude=longitude,
        is_approved=False,
    )


def recent_submission_count(user):
    since = timezone.now() - timedelta(hours=1)
    return PriceSubmission.objects.filter(user=user, created_at__gte=since).count()


@transaction.atomic
def create_submission(
    user, price_riel, price_date, category=None, item=None, suggested_name="",
    location=None, new_place_area=None, new_place_name="", photo=None, photo_type="receipt",
    new_place_latitude=None, new_place_longitude=None, new_place_address="", description="",
):
    if not user.can_submit_prices:
        raise PhoneNotVerified
    if location is None:
        location = find_or_create_place(
            new_place_area,
            new_place_name,
            new_place_latitude,
            new_place_longitude,
            address=new_place_address,
        )
    submission = PriceSubmission.objects.create(
        category=category,
        item=item,
        suggested_name=suggested_name,
        location=location,
        user=user,
        price_riel=price_riel,
        price_date=price_date,
        description=clean_description(description),
        source=PriceSubmission.Source.TEAM if user.is_moderator else PriceSubmission.Source.USER,
        status=PriceSubmission.Status.PENDING,
        price_status=PriceSubmission.PriceStatus.PENDING,
    )
    if photo:
        SubmissionPhoto.objects.create(
            submission=submission,
            image=photo,
            photo_type=photo_type or SubmissionPhoto.PhotoType.RECEIPT,
        )
    submission = evaluate_flags(submission)
    notify_new_submission(submission)
    return submission


def review_submission(
    submission_id, reviewer, decision, reason="", approve_place=False, confirm_flagged=False
):
    """Approve or reject a pending price and record who decided. Used by the API and the admin.

    When approving, locks the parent Item before the submission inside a transaction so
    concurrent approvals for the same (item, location) serialize safely: the previous
    `current` price becomes `outdated` (never overwritten or deleted) and the newly
    approved record becomes `current`.
    """
    with transaction.atomic():
        locked_item_id = None
        if decision == PriceSubmission.Status.APPROVED:
            locked_item_id = (
                PriceSubmission.objects.filter(pk=submission_id)
                .values_list("item_id", flat=True)
                .first()
            )
            if locked_item_id is not None:
                Item.objects.select_for_update().get(pk=locked_item_id)

        submission = PriceSubmission.objects.select_for_update().get(pk=submission_id)
        if submission.status != PriceSubmission.Status.PENDING:
            raise AlreadyReviewed(submission.status)

        now = timezone.now()
        if decision == PriceSubmission.Status.APPROVED:
            if submission.item_id is None:
                raise ItemRequired
            if submission.item_id != locked_item_id:
                Item.objects.select_for_update().get(pk=submission.item_id)
            location = submission.location
            if not location.is_approved:
                if not approve_place:
                    raise PlaceNotApproved
                location.is_approved = True
                location.save(update_fields=["is_approved"])
            if submission.is_outlier or submission.is_duplicate:
                if not confirm_flagged:
                    raise Flagged(submission.flag_note)
                submission.is_outlier = False
                submission.is_duplicate = False
                submission.flag_note = ""
                reason = reason or "Flag checked and confirmed by the moderator."

            # Preserve prior approved prices as historical `outdated` records.
            PriceSubmission.objects.select_for_update().filter(
                item_id=submission.item_id,
                location_id=submission.location_id,
                price_status=PriceSubmission.PriceStatus.CURRENT,
            ).exclude(pk=submission.pk).update(
                price_status=PriceSubmission.PriceStatus.OUTDATED
            )
            submission.price_status = PriceSubmission.PriceStatus.CURRENT
            submission.verified_by = reviewer
            submission.verified_at = now
        else:
            submission.price_status = PriceSubmission.PriceStatus.REJECTED

        submission.status = decision
        submission.save(
            update_fields=[
                "status",
                "price_status",
                "verified_by",
                "verified_at",
                "is_outlier",
                "is_duplicate",
                "flag_note",
            ]
        )
        ModerationReview.objects.create(
            submission=submission, reviewer=reviewer, decision=decision, reason=reason
        )
        if decision == PriceSubmission.Status.REJECTED:
            recheck_pending_duplicates_for(submission)
        mark_submission_notifications_read(submission.pk)
        notify_submission_reviewed(submission, reviewer, decision, reason)
    return submission


def reverify_price(submission_id, reviewer, reason=""):
    """Refresh verification metadata on a current approved price without altering its amount."""
    with transaction.atomic():
        submission = PriceSubmission.objects.select_for_update().get(pk=submission_id)
        if (
            submission.status != PriceSubmission.Status.APPROVED
            or submission.price_status != PriceSubmission.PriceStatus.CURRENT
        ):
            raise NotCurrentPrice
        submission.verified_by = reviewer
        submission.verified_at = timezone.now()
        submission.save(update_fields=["verified_by", "verified_at"])
        ModerationReview.objects.create(
            submission=submission,
            reviewer=reviewer,
            decision=ModerationReview.Decision.APPROVED,
            reason=reason or "Re-verified current price.",
        )
    return submission


def confirm_price(submission_id, user):
    """Record a single user confirmation on a visible current price.

    Returns (created, confirmation_count, last_confirmed_at).
    Never modifies the price amount, status, or admin verification date.
    """
    with transaction.atomic():
        submission = PriceSubmission.objects.get(
            pk=submission_id,
            status=PriceSubmission.Status.APPROVED,
            price_status=PriceSubmission.PriceStatus.CURRENT,
            is_outlier=False,
            is_duplicate=False,
            is_hidden_by_owner=False,
        )
        try:
            with transaction.atomic():
                _, created = PriceConfirmation.objects.get_or_create(
                    submission=submission, user=user
                )
        except IntegrityError:
            created = False
        agg = PriceConfirmation.objects.filter(submission=submission).aggregate(
            count=Count("id"), latest=Max("confirmed_at")
        )
    return created, agg["count"] or 0, agg["latest"]
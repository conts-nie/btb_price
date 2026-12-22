import os

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q

from catalog.models import Area, Location


class PrivateDocumentStorage(FileSystemStorage):
    """Stores sensitive driver ID photos under settings.PRIVATE_MEDIA_ROOT (outside MEDIA_ROOT)."""

    @property
    def base_location(self):
        return str(getattr(settings, "PRIVATE_MEDIA_ROOT", settings.BASE_DIR / "private_media"))

    @property
    def location(self):
        return os.path.abspath(self.base_location)


def get_private_storage():
    """Return private storage callable so migrations stay portable across machines."""
    return PrivateDocumentStorage()


class Destination(models.Model):
    """A Battambang attraction or destination served by tuk-tuk drivers."""

    name_en = models.CharField(max_length=150, unique=True)
    name_km = models.CharField(max_length=150, blank=True)
    description_en = models.TextField(blank=True)
    description_km = models.TextField(blank=True)
    area = models.ForeignKey(Area, on_delete=models.PROTECT, related_name="destinations")
    location = models.ForeignKey(
        Location, on_delete=models.SET_NULL, null=True, blank=True, related_name="destinations"
    )
    photo = models.ImageField(upload_to="destinations/", null=True, blank=True)
    estimated_duration_minutes = models.PositiveSmallIntegerField(
        default=120, validators=[MinValueValidator(15), MaxValueValidator(720)]
    )
    suggested_fare_riel = models.PositiveIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1)]
    )
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name_en"]

    def __str__(self):
        return self.name_en


class DriverProfile(models.Model):
    """Tuk-tuk driver verification profile and public listing details (1-to-1 with User)."""

    class VehicleType(models.TextChoices):
        TUK_TUK = "tuk_tuk", "Tuk-tuk"
        PASSAPP = "passapp", "PassApp"
        REMORQUE = "remorque", "Remorque"

    class ApprovalStatus(models.TextChoices):
        PENDING = "pending", "Pending review"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        SUSPENDED = "suspended", "Suspended"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="driver_profile"
    )
    display_name = models.CharField(max_length=100)
    avatar = models.ImageField(upload_to="drivers/avatars/", null=True, blank=True)
    bio = models.CharField(max_length=400, blank=True)
    languages_spoken = models.CharField(max_length=120, blank=True)
    vehicle_type = models.CharField(
        max_length=30, choices=VehicleType.choices, default=VehicleType.TUK_TUK
    )
    vehicle_plate = models.CharField(max_length=30)
    vehicle_photo = models.ImageField(upload_to="drivers/vehicles/", null=True, blank=True)
    max_passengers = models.PositiveSmallIntegerField(
        default=4, validators=[MinValueValidator(1), MaxValueValidator(6)]
    )

    # Private verification fields — never exposed in public serializers.
    national_id_number = models.CharField(max_length=50)
    license_number = models.CharField(max_length=50, blank=True)
    id_document_photo = models.ImageField(
        upload_to="driver_docs/", storage=get_private_storage, null=True, blank=True
    )

    approval_status = models.CharField(
        max_length=15, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING, db_index=True
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_drivers",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.TextField(blank=True)

    # Simple pause switch; does not replace per-slot date/time availability checks.
    is_accepting_bookings = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(max_passengers__gte=1, max_passengers__lte=6),
                name="driver_max_passengers_1_to_6",
            ),
        ]

    @property
    def is_publicly_visible(self):
        return bool(
            self.approval_status == self.ApprovalStatus.APPROVED
            and self.is_accepting_bookings
            and self.user.is_active
        )

    def __str__(self):
        return f"{self.display_name} ({self.vehicle_plate}) — {self.approval_status}"


class DriverDestination(models.Model):
    """Links an approved driver to a destination they serve and an optional default fare."""

    driver = models.ForeignKey(
        DriverProfile, on_delete=models.CASCADE, related_name="driver_destinations"
    )
    destination = models.ForeignKey(
        Destination, on_delete=models.CASCADE, related_name="driver_destinations"
    )
    default_fare_riel = models.PositiveIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1)]
    )

    class Meta:
        ordering = ["destination__name_en"]
        constraints = [
            models.UniqueConstraint(
                fields=["driver", "destination"],
                name="unique_driver_destination",
            ),
        ]

    def __str__(self):
        return f"{self.driver.display_name} -> {self.destination.name_en}"


class DriverBlockedSlot(models.Model):
    """A date/time interval blocked off by a driver (break, day off, maintenance)."""

    driver = models.ForeignKey(
        DriverProfile, on_delete=models.CASCADE, related_name="blocked_slots"
    )
    start_at = models.DateTimeField()
    end_at = models.DateTimeField()
    reason = models.CharField(max_length=150, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["start_at"]
        indexes = [
            models.Index(fields=["driver", "start_at", "end_at"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(end_at__gt=F("start_at")),
                name="blocked_slot_end_after_start",
            ),
        ]

    def __str__(self):
        return f"{self.driver.display_name} blocked {self.start_at:%Y-%m-%d %H:%M}"


class Booking(models.Model):
    """A visitor's tuk-tuk booking request with explicit time window and 7-state lifecycle."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        REJECTED = "rejected", "Rejected"
        CONFIRMED = "confirmed", "Confirmed"
        CANCELLED = "cancelled", "Cancelled"
        COMPLETED = "completed", "Completed"
        EXPIRED = "expired", "Expired"

    BLOCKING_STATUSES = (Status.PENDING, Status.ACCEPTED, Status.CONFIRMED)

    visitor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="visitor_bookings"
    )
    driver = models.ForeignKey(
        DriverProfile, on_delete=models.PROTECT, related_name="bookings"
    )
    destination = models.ForeignKey(
        Destination, on_delete=models.PROTECT, related_name="bookings"
    )
    pickup_location = models.CharField(max_length=255)
    pickup_area = models.ForeignKey(
        Area, on_delete=models.SET_NULL, null=True, blank=True, related_name="pickup_bookings"
    )
    travel_date = models.DateField()
    pickup_time = models.TimeField()
    duration_minutes = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(15), MaxValueValidator(720)]
    )
    start_at = models.DateTimeField(db_index=True)
    end_at = models.DateTimeField(db_index=True)
    passenger_count = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(6)]
    )
    visitor_message = models.CharField(max_length=400, blank=True)

    status = models.CharField(
        max_length=15, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    quoted_fare_riel = models.PositiveIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1)]
    )
    agreed_fare_riel = models.PositiveIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1)]
    )
    driver_note = models.CharField(max_length=400, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    driver_responded_at = models.DateTimeField(null=True, blank=True)
    visitor_confirmed_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cancelled_bookings",
    )
    cancellation_reason = models.CharField(max_length=300, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["driver", "status", "start_at", "end_at"]),
            models.Index(fields=["visitor", "-created_at"]),
            models.Index(fields=["status", "expires_at"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(end_at__gt=F("start_at")),
                name="booking_end_after_start",
            ),
            models.CheckConstraint(
                condition=Q(passenger_count__gte=1),
                name="booking_min_one_passenger",
            ),
        ]

    def __str__(self):
        return f"Booking #{self.pk}: {self.destination.name_en} with {self.driver.display_name} ({self.status})"

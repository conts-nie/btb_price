import hashlib
import hmac
import secrets

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q

from .validators import UsernameWithSpacesValidator


class User(AbstractUser):
    class Role(models.TextChoices):
        CONTRIBUTOR = "contributor", "Contributor"
        DRIVER = "driver", "Tuk-tuk driver"
        ADMIN = "admin", "Admin / moderator"

    username = models.CharField(
        "username",
        max_length=150,
        unique=True,
        help_text="Required. 150 characters or fewer. Letters, numbers, spaces and @/./+/-/_ only.",
        validators=[UsernameWithSpacesValidator()],
        error_messages={"unique": "A user with that username already exists."},
    )
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.CONTRIBUTOR)
    phone = models.CharField(max_length=20, blank=True)
    phone_verified = models.BooleanField(default=False)
    telegram_user_id = models.BigIntegerField(null=True, blank=True, unique=True)
    language = models.CharField(max_length=2, default="en")
    points = models.PositiveIntegerField(default=0)

    class Meta(AbstractUser.Meta):
        constraints = [
            models.UniqueConstraint(
                fields=["phone"],
                condition=Q(phone_verified=True) & ~Q(phone=""),
                name="unique_verified_phone",
            )
        ]

    @property
    def is_moderator(self):
        return self.is_superuser or self.role == self.Role.ADMIN

    @property
    def can_submit_prices(self):
        return self.phone_verified or self.is_moderator

    @property
    def can_book_drivers(self):
        return self.phone_verified or self.is_moderator

    @property
    def is_driver(self):
        return self.role == self.Role.DRIVER

    @property
    def is_approved_driver(self):
        profile = getattr(self, "driver_profile", None)
        return bool(profile is not None and profile.approval_status == "approved")

    def save(self, *args, **kwargs):
        if self.is_superuser:
            self.role = self.Role.ADMIN
        super().save(*args, **kwargs)


def new_token():
    return secrets.token_urlsafe(16)


class PhoneVerification(models.Model):
    class Purpose(models.TextChoices):
        REGISTER = "register", "Registration"
        CHANGE = "change", "Phone change / verify existing account"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="phone_verifications",
        null=True,
        blank=True,
    )
    purpose = models.CharField(
        max_length=10,
        choices=Purpose.choices,
        default=Purpose.CHANGE,
    )
    phone = models.CharField(max_length=20)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    token = models.CharField(max_length=64, unique=True, default=new_token)
    telegram_user_id = models.BigIntegerField(null=True, blank=True)
    code_hash = models.CharField(max_length=64, blank=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["phone", "created_at"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(purpose="register") | Q(user__isnull=False),
                name="phone_verification_register_or_user",
            ),
        ]

    def hash_code(self, code):
        message = f"{self.token}:{code}".encode()
        return hmac.new(settings.SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()

    def set_code(self, code):
        self.code_hash = self.hash_code(code)
        self.save(update_fields=["code_hash"])

    def code_matches(self, code):
        return bool(self.code_hash) and hmac.compare_digest(self.code_hash, self.hash_code(code))


class Notification(models.Model):
    class Kind(models.TextChoices):
        SUBMISSION_PENDING = "submission_pending", "New price submission"
        SUBMISSION_FLAGGED = "submission_flagged", "Flagged price submission"
        SUBMISSION_APPROVED = "submission_approved", "Price submission approved"
        SUBMISSION_REJECTED = "submission_rejected", "Price submission rejected"
        NEW_COMMENT = "new_comment", "New comment"
        DRIVER_APPLICATION = "driver_application", "New driver application"
        DRIVER_REVIEWED = "driver_reviewed", "Driver application reviewed"
        DESTINATION_REQUESTED = "destination_requested", "New destination request"
        DESTINATION_REQUEST_REVIEWED = (
            "destination_request_reviewed",
            "Destination request reviewed",
        )
        BOOKING_REQUESTED = "booking_requested", "New booking request"
        BOOKING_RESPONDED = "booking_responded", "Driver responded to booking"
        BOOKING_CONFIRMED = "booking_confirmed", "Booking confirmed"
        BOOKING_CANCELLED = "booking_cancelled", "Booking cancelled"
        BOOKING_COMPLETED = "booking_completed", "Booking completed"
        BOOKING_EXPIRED = "booking_expired", "Booking expired"
        GENERAL = "general", "General"

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    kind = models.CharField(max_length=40, choices=Kind.choices, default=Kind.GENERAL)
    title = models.CharField(max_length=160)
    message = models.CharField(max_length=300, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    link_url = models.CharField(max_length=255, blank=True)
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["recipient", "is_read", "-created_at"]),
        ]

    def __str__(self):
        state = "read" if self.is_read else "unread"
        return f"{self.recipient} — {self.title} ({state})"

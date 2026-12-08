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

    def save(self, *args, **kwargs):
        if self.is_superuser:
            self.role = self.Role.ADMIN
        super().save(*args, **kwargs)


def new_token():
    return secrets.token_urlsafe(16)


class PhoneVerification(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="phone_verifications"
    )
    phone = models.CharField(max_length=20)
    token = models.CharField(max_length=64, unique=True, default=new_token)
    telegram_user_id = models.BigIntegerField(null=True, blank=True)
    code_hash = models.CharField(max_length=64, blank=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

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

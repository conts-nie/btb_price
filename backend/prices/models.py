from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from catalog.models import Category, Item, Location


class PriceSubmission(models.Model):
    class Source(models.TextChoices):
        USER = "user", "User"
        TEAM = "team", "Team"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    class PriceStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        CURRENT = "current", "Current"
        OUTDATED = "outdated", "Outdated"
        REJECTED = "rejected", "Rejected"

    category = models.ForeignKey(
        Category, on_delete=models.PROTECT, null=True, blank=True, related_name="price_submissions"
    )
    # Empty until a moderator links the price to an item (when the user typed a new name).
    item = models.ForeignKey(Item, on_delete=models.PROTECT, null=True, blank=True, related_name="submissions")
    suggested_name = models.CharField(max_length=150, blank=True)
    location = models.ForeignKey(Location, on_delete=models.PROTECT, related_name="submissions")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="submissions")
    price_riel = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    price_date = models.DateField()
    description = models.CharField(max_length=300, blank=True, default="")
    source = models.CharField(max_length=10, choices=Source.choices, default=Source.USER)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    price_status = models.CharField(
        max_length=10, choices=PriceStatus.choices, default=PriceStatus.PENDING
    )
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="verified_prices",
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    is_outlier = models.BooleanField(default=False)
    is_duplicate = models.BooleanField(default=False)
    is_hidden_by_owner = models.BooleanField(default=False)
    flag_note = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["item", "location", "status"]),
            models.Index(fields=["status", "-created_at"]),
            models.Index(fields=["item", "status", "price_date"]),
            models.Index(fields=["price_status", "verified_at"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(item__isnull=False) | ~Q(suggested_name=""),
                name="item_or_suggested_name",
            ),
            models.UniqueConstraint(
                fields=["item", "location"],
                condition=Q(price_status="current", item__isnull=False),
                name="one_current_price_per_item_location",
            ),
        ]

    @property
    def display_name(self):
        return self.item.name_en if self.item_id else self.suggested_name

    def save(self, *args, **kwargs):
        if self.item_id and self.category_id != self.item.category_id:
            self.category_id = self.item.category_id
            update_fields = kwargs.get("update_fields")
            if update_fields is not None:
                kwargs["update_fields"] = {*update_fields, "category"}
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.display_name}: {self.price_riel}៛ at {self.location.name} ({self.status})"


class SubmissionPhoto(models.Model):
    class PhotoType(models.TextChoices):
        RECEIPT = "receipt", "Receipt"
        MENU = "menu", "Menu"
        OTHER = "other", "Other"

    submission = models.ForeignKey(PriceSubmission, on_delete=models.CASCADE, related_name="photos")
    image = models.ImageField(upload_to="receipts/%Y/%m/")
    photo_type = models.CharField(max_length=10, choices=PhotoType.choices, default=PhotoType.RECEIPT)
    uploaded_at = models.DateTimeField(auto_now_add=True)


class ModerationReview(models.Model):
    class Decision(models.TextChoices):
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    submission = models.ForeignKey(PriceSubmission, on_delete=models.CASCADE, related_name="reviews")
    reviewer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="reviews")
    decision = models.CharField(max_length=10, choices=Decision.choices)
    reason = models.TextField(blank=True)
    reviewed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-reviewed_at"]


class PriceLike(models.Model):
    submission = models.ForeignKey(PriceSubmission, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="price_likes")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["submission", "user"], name="one_like_per_user"),
        ]


class PriceComment(models.Model):
    submission = models.ForeignKey(PriceSubmission, on_delete=models.CASCADE, related_name="comments")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="price_comments")
    text = models.CharField(max_length=300)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class PriceConfirmation(models.Model):
    submission = models.ForeignKey(
        PriceSubmission, on_delete=models.CASCADE, related_name="confirmations"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="price_confirmations"
    )
    confirmed_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-confirmed_at"]
        indexes = [
            models.Index(fields=["submission", "-confirmed_at"]),
            models.Index(fields=["user", "-confirmed_at"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["submission", "user"],
                name="one_confirmation_per_user_price",
            ),
        ]

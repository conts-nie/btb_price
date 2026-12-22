from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q


class Category(models.Model):
    name_en = models.CharField(max_length=100, unique=True)
    name_km = models.CharField(max_length=100, blank=True)

    class Meta:
        verbose_name_plural = "categories"
        ordering = ["name_en"]

    def __str__(self):
        return self.name_en


class Unit(models.Model):
    name_en = models.CharField(max_length=50, unique=True)
    name_km = models.CharField(max_length=50, blank=True)

    class Meta:
        ordering = ["name_en"]

    def __str__(self):
        return self.name_en


class Item(models.Model):
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="items")
    unit = models.ForeignKey(Unit, on_delete=models.PROTECT, related_name="items")
    name_en = models.CharField(max_length=150)
    name_km = models.CharField(max_length=150, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name_en"]
        constraints = [
            models.UniqueConstraint(fields=["category", "name_en"], name="unique_item_per_category")
        ]

    def __str__(self):
        return f"{self.name_en} ({self.unit})"


class Area(models.Model):
    class AreaType(models.TextChoices):
        CITY = "city", "City"
        DISTRICT = "district", "District"
        MARKET_AREA = "market_area", "Market area"

    name = models.CharField(max_length=100, unique=True)
    type = models.CharField(max_length=20, choices=AreaType.choices, default=AreaType.MARKET_AREA)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Location(models.Model):
    area = models.ForeignKey(Area, on_delete=models.PROTECT, related_name="locations")
    name = models.CharField(max_length=150)
    address = models.CharField(max_length=255, blank=True)
    google_place_id = models.CharField(max_length=255, null=True, blank=True, unique=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    is_approved = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.area})"
    @property
    def directions_url(self):
        """Opens Google Maps with directions. Empty until coordinates are set."""
        if self.latitude is None or self.longitude is None:
            return ""
        url = f"https://www.google.com/maps/dir/?api=1&destination={self.latitude},{self.longitude}"
        if self.google_place_id:
            url += f"&destination_place_id={self.google_place_id}"
        return url


class ItemRating(models.Model):
    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="ratings")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="item_ratings"
    )
    stars = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=["item"])]
        constraints = [
            models.UniqueConstraint(fields=["item", "user"], name="one_rating_per_user_item"),
            models.CheckConstraint(
                condition=Q(stars__gte=1, stars__lte=5),
                name="item_rating_stars_1_to_5",
            ),
        ]

    def __str__(self):
        return f"{self.item.name_en}: {self.stars}★ by {self.user}"
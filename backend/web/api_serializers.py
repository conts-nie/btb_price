from django.contrib.auth import get_user_model
from rest_framework import serializers

from catalog.models import Area, Category, Item, Location, Unit
from prices.models import PriceComment
from prices.serializers import ALLOWED_PHOTO_TYPES, MAX_PHOTO_BYTES

from .models import Banner

User = get_user_model()


class BannerSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Banner
        fields = (
            "id", "title", "subtitle", "image", "image_url",
            "link_url", "button_text", "sort_order", "is_active", "created_at",
        )
        read_only_fields = ("id", "image_url", "created_at")

    def get_image_url(self, obj):
        if not obj.image:
            return ""
        request = self.context.get("request")
        return request.build_absolute_uri(obj.image.url) if request else obj.image.url

    def validate_image(self, image):
        if image.size > MAX_PHOTO_BYTES:
            raise serializers.ValidationError("The image must be 5 MB or smaller.")
        if getattr(image, "content_type", None) not in ALLOWED_PHOTO_TYPES:
            raise serializers.ValidationError("Only JPG, PNG, or WebP images are allowed.")
        return image

    def validate_link_url(self, value):
        url = (value or "").strip()
        if not url:
            return ""
        on_site = url.startswith("/") and not url.startswith("//")
        if not (on_site or url.startswith(("https://", "http://"))):
            raise serializers.ValidationError(
                "Start the link with / for a page on this site, or with https:// for another site."
            )
        return url


class ManageCategorySerializer(serializers.ModelSerializer):
    item_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ("id", "name_en", "name_km", "item_count")


class ManageUnitSerializer(serializers.ModelSerializer):
    class Meta:
        model = Unit
        fields = ("id", "name_en", "name_km")


class ManageItemSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name_en", read_only=True)
    unit_name = serializers.CharField(source="unit.name_en", read_only=True)

    class Meta:
        model = Item
        fields = (
            "id", "name_en", "name_km", "category", "category_name",
            "unit", "unit_name", "is_active",
        )


class ManageAreaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Area
        fields = ("id", "name", "type")


class ManageLocationSerializer(serializers.ModelSerializer):
    area_name = serializers.CharField(source="area.name", read_only=True)
    directions_url = serializers.CharField(read_only=True)

    class Meta:
        model = Location
        fields = (
            "id", "name", "address", "area", "area_name",
            "google_place_id", "latitude", "longitude", "is_approved", "directions_url",
        )


class ManageUserSerializer(serializers.ModelSerializer):
    is_moderator = serializers.BooleanField(read_only=True)
    submission_total = serializers.IntegerField(read_only=True, default=0)
    approved_total = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = User
        fields = (
            "id", "username", "email", "phone", "phone_verified",
            "role", "is_active", "is_superuser", "is_moderator",
            "points", "date_joined", "submission_total", "approved_total",
        )
        read_only_fields = fields


class ManageCommentSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="user.username", read_only=True)
    item_name = serializers.SerializerMethodField()
    location_name = serializers.CharField(source="submission.location.name", read_only=True)
    price_riel = serializers.IntegerField(source="submission.price_riel", read_only=True)

    class Meta:
        model = PriceComment
        fields = (
            "id", "submission", "author_name", "item_name",
            "location_name", "price_riel", "text", "created_at",
        )
        read_only_fields = fields

    def get_item_name(self, obj):
        return obj.submission.display_name

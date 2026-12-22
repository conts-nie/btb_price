from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from catalog.models import Area, Category, Item, Location, Unit

from .freshness import calculate_freshness
from .models import PriceComment, PriceConfirmation, PriceSubmission, SubmissionPhoto
from .services import PhoneNotVerified, clean_description, clean_place, clean_target, create_submission

MAX_PHOTO_BYTES = 5 * 1024 * 1024
ALLOWED_PHOTO_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_PRICE_RIEL = 10_000_000
MAX_AGE_DAYS = 60
MAX_DESCRIPTION_LENGTH = 300


def validate_description_text(value):
    cleaned = clean_description(value)
    if len(cleaned) > MAX_DESCRIPTION_LENGTH:
        raise serializers.ValidationError(
            f"Description must be {MAX_DESCRIPTION_LENGTH} characters or fewer."
        )
    return cleaned


class SubmitPriceSerializer(serializers.Serializer):
    category = serializers.PrimaryKeyRelatedField(queryset=Category.objects.all(), required=False, allow_null=True)
    item = serializers.PrimaryKeyRelatedField(
        queryset=Item.objects.filter(is_active=True), required=False, allow_null=True
    )
    suggested_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    location = serializers.PrimaryKeyRelatedField(
        queryset=Location.objects.filter(is_approved=True), required=False, allow_null=True
    )
    new_place_area = serializers.PrimaryKeyRelatedField(queryset=Area.objects.all(), required=False, allow_null=True)
    new_place_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    new_place_address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    new_place_latitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True,
        min_value=Decimal("-90"), max_value=Decimal("90"),
    )
    new_place_longitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True,
        min_value=Decimal("-180"), max_value=Decimal("180"),
    )
    price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))
    currency = serializers.ChoiceField(choices=["KHR", "USD"], default="KHR")
    price_date = serializers.DateField()
    description = serializers.CharField(
        required=False, allow_blank=True, allow_null=True, default="", trim_whitespace=False
    )
    photo = serializers.ImageField(required=False)
    photo_type = serializers.ChoiceField(
        choices=SubmissionPhoto.PhotoType.choices, default="receipt", required=False
    )

    def validate_description(self, value):
        return validate_description_text(value)

    def validate_price_date(self, value):
        today = timezone.localdate()
        if value > today:
            raise serializers.ValidationError("The date cannot be in the future.")
        if value < today - timedelta(days=MAX_AGE_DAYS):
            raise serializers.ValidationError(f"The date cannot be older than {MAX_AGE_DAYS} days.")
        return value

    def validate_photo(self, photo):
        if photo.size > MAX_PHOTO_BYTES:
            raise serializers.ValidationError("The photo must be 5 MB or smaller.")
        if getattr(photo, "content_type", None) not in ALLOWED_PHOTO_TYPES:
            raise serializers.ValidationError("Only JPG, PNG, or WebP photos are allowed.")
        return photo

    def validate(self, attrs):
        category, item, name, errors = clean_target(
            attrs.get("category"), attrs.get("item"), attrs.get("suggested_name")
        )
        location, area, new_name, place_errors = clean_place(
            attrs.get("location"), attrs.get("new_place_area"), attrs.get("new_place_name")
        )
        errors.update(place_errors)
        if location is None and (
            attrs.get("new_place_latitude") is None or attrs.get("new_place_longitude") is None
        ):
            errors["new_place_latitude"] = "Please select the place location on the map."

        price = attrs["price"]
        if attrs["currency"] == "USD":
            price = price * settings.USD_TO_KHR
        riel = int(price.quantize(Decimal("1")))
        if riel < 1 or riel > MAX_PRICE_RIEL:
            errors["price"] = f"The price must be between 1 and {MAX_PRICE_RIEL:,} riel."

        if errors:
            raise serializers.ValidationError(errors)
        attrs.update(
            category=category, item=item, suggested_name=name, location=location,
            new_place_area=area, new_place_name=new_name, price_riel=riel,
        )
        return attrs

    def create(self, validated_data):
        try:
            return create_submission(
                user=self.context["request"].user,
                price_riel=validated_data["price_riel"],
                price_date=validated_data["price_date"],
                category=validated_data["category"],
                item=validated_data["item"],
                suggested_name=validated_data["suggested_name"],
                location=validated_data["location"],
                new_place_area=validated_data["new_place_area"],
                new_place_name=validated_data["new_place_name"],
                new_place_latitude=validated_data.get("new_place_latitude"),
                new_place_longitude=validated_data.get("new_place_longitude"),
                new_place_address=validated_data.get("new_place_address", ""),
                description=validated_data.get("description", ""),
                photo=validated_data.get("photo"),
                photo_type=validated_data.get("photo_type", "receipt"),
            )
        except PhoneNotVerified:
            raise PermissionDenied("Verify your phone number before submitting prices.")


class PriceSubmissionSerializer(serializers.ModelSerializer):
    item_name = serializers.SerializerMethodField()
    category_name = serializers.SerializerMethodField()
    location_name = serializers.CharField(source="location.name", read_only=True)
    photos = serializers.SerializerMethodField()
    review_reason = serializers.SerializerMethodField()

    class Meta:
        model = PriceSubmission
        fields = (
            "id", "category", "category_name", "item", "item_name", "suggested_name",
            "location", "location_name", "price_riel", "price_date", "description", "source",
            "status", "price_status", "verified_at", "is_hidden_by_owner", "review_reason",
            "created_at", "photos",
        )
        read_only_fields = fields

    def get_item_name(self, obj):
        return obj.display_name

    def get_category_name(self, obj):
        category = obj.item.category if obj.item_id else obj.category
        return category.name_en if category else ""

    def get_photos(self, obj):
        request = self.context.get("request")
        return [
            request.build_absolute_uri(photo.image.url) if request else photo.image.url
            for photo in obj.photos.all()
        ]

    def get_review_reason(self, obj):
        review = next(iter(obj.reviews.all()), None)
        return review.reason if review else ""


class QueueSerializer(PriceSubmissionSerializer):
    submitted_by = serializers.CharField(source="user.username", read_only=True)
    location_approved = serializers.BooleanField(source="location.is_approved", read_only=True)
    location_area_name = serializers.CharField(source="location.area.name", read_only=True)
    location_address = serializers.CharField(source="location.address", read_only=True)
    location_latitude = serializers.DecimalField(
        source="location.latitude", max_digits=9, decimal_places=6, read_only=True
    )
    location_longitude = serializers.DecimalField(
        source="location.longitude", max_digits=9, decimal_places=6, read_only=True
    )
    directions_url = serializers.CharField(source="location.directions_url", read_only=True)
    reviewed_by = serializers.SerializerMethodField()
    reviewed_at = serializers.SerializerMethodField()
    verified_by = serializers.SerializerMethodField()
    freshness = serializers.SerializerMethodField()
    confirmation_count = serializers.SerializerMethodField()
    last_confirmed_at = serializers.SerializerMethodField()

    class Meta(PriceSubmissionSerializer.Meta):
        fields = PriceSubmissionSerializer.Meta.fields + (
            "submitted_by",
            "location_approved",
            "location_area_name",
            "location_address",
            "location_latitude",
            "location_longitude",
            "directions_url",
            "is_outlier",
            "is_duplicate",
            "flag_note",
            "reviewed_by",
            "reviewed_at",
            "verified_by",
            "freshness",
            "confirmation_count",
            "last_confirmed_at",
        )
        read_only_fields = fields

    def get_reviewed_by(self, obj):
        review = next(iter(obj.reviews.all()), None)
        return review.reviewer.username if review and review.reviewer_id else ""

    def get_reviewed_at(self, obj):
        review = next(iter(obj.reviews.all()), None)
        return review.reviewed_at.isoformat() if review and review.reviewed_at else None

    def get_verified_by(self, obj):
        return obj.verified_by.username if obj.verified_by_id else ""

    def get_freshness(self, obj):
        if obj.status != PriceSubmission.Status.APPROVED:
            return None
        return calculate_freshness(obj.verified_at or obj.created_at)

    def get_confirmation_count(self, obj):
        if hasattr(obj, "confirmation_count"):
            return int(obj.confirmation_count or 0)
        return obj.confirmations.count()

    def get_last_confirmed_at(self, obj):
        if hasattr(obj, "last_confirmed_at"):
            val = obj.last_confirmed_at
            return val.isoformat() if val else None
        latest = obj.confirmations.order_by("-confirmed_at").values_list("confirmed_at", flat=True).first()
        return latest.isoformat() if latest else None


class RejectSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500)


class EditSubmissionSerializer(serializers.ModelSerializer):
    category = serializers.PrimaryKeyRelatedField(queryset=Category.objects.all(), required=False, allow_null=True)
    item = serializers.PrimaryKeyRelatedField(queryset=Item.objects.filter(is_active=True), required=False, allow_null=True)
    location = serializers.PrimaryKeyRelatedField(queryset=Location.objects.all(), required=False)
    new_item_name_en = serializers.CharField(max_length=150, required=False, allow_blank=True, write_only=True)
    new_item_name_km = serializers.CharField(max_length=150, required=False, allow_blank=True, write_only=True)
    new_item_unit = serializers.PrimaryKeyRelatedField(
        queryset=Unit.objects.all(), required=False, allow_null=True, write_only=True
    )
    description = serializers.CharField(
        required=False, allow_blank=True, allow_null=True, trim_whitespace=False
    )

    class Meta:
        model = PriceSubmission
        fields = (
            "category", "item", "location", "price_riel", "price_date", "description",
            "new_item_name_en", "new_item_name_km", "new_item_unit",
        )

    def validate_description(self, value):
        return validate_description_text(value)

    def validate_price_riel(self, value):
        if value < 1 or value > MAX_PRICE_RIEL:
            raise serializers.ValidationError(
                f"The price must be between 1 and {MAX_PRICE_RIEL:,} riel."
            )
        return value

    def validate_price_date(self, value):
        today = timezone.localdate()
        if value > today or value < today - timedelta(days=MAX_AGE_DAYS):
            raise serializers.ValidationError("The date must be within the last 60 days.")
        return value

    def validate(self, attrs):
        new_name = " ".join((attrs.get("new_item_name_en") or "").split())
        attrs["new_item_name_en"] = new_name
        if new_name:
            if not attrs.get("new_item_unit"):
                raise serializers.ValidationError({"new_item_unit": "Choose a unit for the new item."})
            target_category = attrs.get("category") or (self.instance.category if self.instance else None)
            if target_category is None:
                raise serializers.ValidationError({"category": "Choose a category for the new item."})
        return attrs


class PublicPriceSerializer(serializers.ModelSerializer):
    """What the public may see of an approved price. No usernames."""

    location_name = serializers.CharField(source="location.name", read_only=True)
    area_name = serializers.CharField(source="location.area.name", read_only=True)
    location_address = serializers.CharField(source="location.address", read_only=True)
    location_latitude = serializers.DecimalField(
        source="location.latitude", max_digits=9, decimal_places=6, read_only=True
    )
    location_longitude = serializers.DecimalField(
        source="location.longitude", max_digits=9, decimal_places=6, read_only=True
    )
    directions_url = serializers.CharField(source="location.directions_url", read_only=True)
    photos = serializers.SerializerMethodField()
    like_count = serializers.SerializerMethodField()
    comment_count = serializers.SerializerMethodField()
    liked_by_me = serializers.SerializerMethodField()
    freshness = serializers.SerializerMethodField()
    confirmation_count = serializers.SerializerMethodField()
    confirmed_by_me = serializers.SerializerMethodField()
    last_confirmed_at = serializers.SerializerMethodField()

    class Meta:
        model = PriceSubmission
        fields = (
            "id", "price_riel", "price_date", "description", "created_at", "source",
            "price_status", "verified_at", "freshness",
            "location", "location_name", "area_name",
            "location_address", "location_latitude", "location_longitude", "directions_url",
            "photos", "like_count", "comment_count", "liked_by_me",
            "confirmation_count", "confirmed_by_me", "last_confirmed_at",
        )
        read_only_fields = fields

    def get_photos(self, obj):
        request = self.context.get("request")
        return [
            request.build_absolute_uri(photo.image.url) if request else photo.image.url
            for photo in obj.photos.all()
        ]

    def get_like_count(self, obj):
        if hasattr(obj, "like_count"):
            return obj.like_count
        return obj.likes.count()

    def get_comment_count(self, obj):
        if hasattr(obj, "comment_count"):
            return obj.comment_count
        return obj.comments.count()

    def get_liked_by_me(self, obj):
        liked_ids = self.context.get("liked_ids")
        if liked_ids is not None:
            return obj.pk in liked_ids
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return obj.likes.filter(user=request.user).exists()
        return False

    def get_freshness(self, obj):
        return calculate_freshness(obj.verified_at or obj.created_at)

    def get_confirmation_count(self, obj):
        if hasattr(obj, "confirmation_count"):
            return int(obj.confirmation_count or 0)
        return obj.confirmations.count()

    def get_confirmed_by_me(self, obj):
        confirmed_ids = self.context.get("confirmed_ids")
        if confirmed_ids is not None:
            return obj.pk in confirmed_ids
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            return obj.confirmations.filter(user=request.user).exists()
        return False

    def get_last_confirmed_at(self, obj):
        if hasattr(obj, "last_confirmed_at"):
            val = obj.last_confirmed_at
            return val.isoformat() if val else None
        latest = obj.confirmations.order_by("-confirmed_at").values_list("confirmed_at", flat=True).first()
        return latest.isoformat() if latest else None


class LatestPriceSerializer(PublicPriceSerializer):
    item_name = serializers.CharField(source="item.name_en", read_only=True)
    item_name_km = serializers.CharField(source="item.name_km", read_only=True)
    category = serializers.IntegerField(source="item.category_id", read_only=True)
    category_name = serializers.CharField(source="item.category.name_en", read_only=True)
    category_name_km = serializers.CharField(source="item.category.name_km", read_only=True)
    unit_name = serializers.CharField(source="item.unit.name_en", read_only=True)
    unit_name_km = serializers.CharField(source="item.unit.name_km", read_only=True)

    class Meta(PublicPriceSerializer.Meta):
        fields = PublicPriceSerializer.Meta.fields + (
            "item", "item_name", "item_name_km",
            "category", "category_name", "category_name_km",
            "unit_name", "unit_name_km",
        )
        read_only_fields = fields


class PriceCommentSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="user.username", read_only=True)
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = PriceComment
        fields = ("id", "submission", "author_name", "is_mine", "text", "created_at")
        read_only_fields = ("id", "submission", "author_name", "is_mine", "created_at")

    def validate_text(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Write a short comment before sending.")
        return cleaned

    def get_is_mine(self, obj):
        request = self.context.get("request")
        return bool(request and request.user.is_authenticated and obj.user_id == request.user.pk)


class PriceHistoryRecordSerializer(serializers.ModelSerializer):
    """Compact public historical price record (no usernames)."""

    location_name = serializers.CharField(source="location.name", read_only=True)
    area_name = serializers.CharField(source="location.area.name", read_only=True)
    freshness = serializers.SerializerMethodField()
    confirmation_count = serializers.SerializerMethodField()
    confirmed_by_me = serializers.SerializerMethodField()
    last_confirmed_at = serializers.SerializerMethodField()

    class Meta:
        model = PriceSubmission
        fields = (
            "id", "item", "location", "location_name", "area_name",
            "price_riel", "price_date", "created_at", "verified_at",
            "price_status", "freshness",
            "confirmation_count", "confirmed_by_me", "last_confirmed_at",
            "source", "description",
        )
        read_only_fields = fields

    def get_freshness(self, obj):
        return calculate_freshness(obj.verified_at or obj.created_at)

    def get_confirmation_count(self, obj):
        if hasattr(obj, "confirmation_count"):
            return int(obj.confirmation_count or 0)
        return obj.confirmations.count()

    def get_confirmed_by_me(self, obj):
        confirmed_ids = self.context.get("confirmed_ids")
        if confirmed_ids is not None:
            return obj.pk in confirmed_ids
        return False

    def get_last_confirmed_at(self, obj):
        val = getattr(obj, "last_confirmed_at", None)
        return val.isoformat() if val else None


class AdminPriceRecordSerializer(serializers.ModelSerializer):
    """Moderator-only price record with submitter, verifier, lifecycle status, and freshness."""

    item_name = serializers.SerializerMethodField()
    location_name = serializers.CharField(source="location.name", read_only=True)
    area_name = serializers.CharField(source="location.area.name", read_only=True)
    submitted_by = serializers.CharField(source="user.username", read_only=True)
    verified_by = serializers.SerializerMethodField()
    freshness = serializers.SerializerMethodField()
    confirmation_count = serializers.SerializerMethodField()
    last_confirmed_at = serializers.SerializerMethodField()

    class Meta:
        model = PriceSubmission
        fields = (
            "id", "item", "item_name", "location", "location_name", "area_name",
            "price_riel", "price_date", "created_at", "source",
            "status", "price_status", "is_hidden_by_owner",
            "submitted_by", "verified_by", "verified_at",
            "freshness", "confirmation_count", "last_confirmed_at",
        )
        read_only_fields = fields

    def get_item_name(self, obj):
        return obj.display_name

    def get_verified_by(self, obj):
        return obj.verified_by.username if obj.verified_by_id else ""

    def get_freshness(self, obj):
        if obj.status != PriceSubmission.Status.APPROVED:
            return None
        return calculate_freshness(obj.verified_at or obj.created_at)

    def get_confirmation_count(self, obj):
        if hasattr(obj, "confirmation_count"):
            return int(obj.confirmation_count or 0)
        return obj.confirmations.count()

    def get_last_confirmed_at(self, obj):
        val = getattr(obj, "last_confirmed_at", None)
        return val.isoformat() if val else None


class AdminConfirmationSerializer(serializers.ModelSerializer):
    """Moderator-only visitor confirmation activity record."""

    item = serializers.IntegerField(source="submission.item_id", read_only=True)
    item_name = serializers.SerializerMethodField()
    location = serializers.IntegerField(source="submission.location_id", read_only=True)
    location_name = serializers.CharField(source="submission.location.name", read_only=True)
    price_riel = serializers.IntegerField(source="submission.price_riel", read_only=True)
    price_status = serializers.CharField(source="submission.price_status", read_only=True)
    confirmed_by = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = PriceConfirmation
        fields = (
            "id", "submission", "item", "item_name", "location", "location_name",
            "price_riel", "price_status", "confirmed_by", "confirmed_at",
        )
        read_only_fields = fields

    def get_item_name(self, obj):
        return obj.submission.display_name
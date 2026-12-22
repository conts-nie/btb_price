from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from catalog.models import Area, Location

from .models import (
    Booking,
    Destination,
    DestinationRequest,
    DriverBlockedSlot,
    DriverDestination,
    DriverProfile,
)

MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_FARE_RIEL = 10_000_000
MAX_PRICE_USD = Decimal("2500.00")


def validate_uploaded_image(photo):
    if photo.size > MAX_IMAGE_BYTES:
        raise serializers.ValidationError("The image must be 5 MB or smaller.")
    content_type = getattr(photo, "content_type", None)
    if content_type and content_type not in ALLOWED_IMAGE_TYPES:
        raise serializers.ValidationError("Only JPG, PNG, or WebP images are allowed.")
    return photo


def _abs_url(request, field):
    if not field:
        return None
    url = field.url
    return request.build_absolute_uri(url) if request else url


class DestinationSerializer(serializers.ModelSerializer):
    area_name = serializers.CharField(source="area.name", read_only=True)
    latitude = serializers.SerializerMethodField()
    longitude = serializers.SerializerMethodField()
    directions_url = serializers.SerializerMethodField()
    photo_url = serializers.SerializerMethodField()
    driver_count = serializers.SerializerMethodField()

    class Meta:
        model = Destination
        fields = (
            "id", "name_en", "name_km", "description_en", "description_km",
            "area", "area_name", "location", "address", "latitude", "longitude", "directions_url",
            "photo_url", "estimated_duration_minutes", "suggested_fare_riel",
            "is_active", "driver_count",
        )
        read_only_fields = fields

    def get_latitude(self, obj):
        if obj.latitude is not None:
            return str(obj.latitude)
        return str(obj.location.latitude) if obj.location_id and obj.location.latitude is not None else None

    def get_longitude(self, obj):
        if obj.longitude is not None:
            return str(obj.longitude)
        return str(obj.location.longitude) if obj.location_id and obj.location.longitude is not None else None

    def get_directions_url(self, obj):
        if obj.latitude is not None and obj.longitude is not None:
            return f"https://www.google.com/maps/dir/?api=1&destination={obj.latitude},{obj.longitude}"
        return obj.location.directions_url if obj.location_id else ""

    def get_photo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.photo)

    def get_directions_url(self, obj):
        if obj.latitude is not None and obj.longitude is not None:
            return f"https://www.google.com/maps/dir/?api=1&destination={obj.latitude},{obj.longitude}"
        return obj.location.directions_url if obj.location_id else ""

    def get_driver_count(self, obj):
        if hasattr(obj, "driver_count"):
            return int(obj.driver_count or 0)
        return obj.driver_destinations.filter(
            driver__approval_status=DriverProfile.ApprovalStatus.APPROVED,
            driver__is_accepting_bookings=True,
            driver__user__is_active=True,
        ).count()


class ManageDestinationSerializer(serializers.ModelSerializer):
    area = serializers.PrimaryKeyRelatedField(queryset=Area.objects.all())
    area_name = serializers.CharField(source="area.name", read_only=True)
    location = serializers.PrimaryKeyRelatedField(
        queryset=Location.objects.all(), required=False, allow_null=True
    )
    location_name = serializers.SerializerMethodField(read_only=True)
    address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=Decimal("-90"),
        max_value=Decimal("90"),
        required=False,
        allow_null=True,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=Decimal("-180"),
        max_value=Decimal("180"),
        required=False,
        allow_null=True,
    )
    photo = serializers.ImageField(required=False, allow_null=True, write_only=True)
    clear_photo = serializers.BooleanField(required=False, default=False, write_only=True)
    photo_url = serializers.SerializerMethodField(read_only=True)
    directions_url = serializers.SerializerMethodField(read_only=True)
    driver_count = serializers.SerializerMethodField(read_only=True)
    booking_count = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Destination
        fields = (
            "id", "name_en", "name_km", "description_en", "description_km",
            "area", "area_name", "location", "location_name",
            "address", "latitude", "longitude", "directions_url",
            "photo", "clear_photo", "photo_url",
            "estimated_duration_minutes", "suggested_fare_riel", "is_active",
            "driver_count", "booking_count", "created_at",
        )
        read_only_fields = (
            "id", "area_name", "location_name", "directions_url", "photo_url",
            "driver_count", "booking_count", "created_at",
        )

    def to_internal_value(self, data):
        if hasattr(data, "copy"):
            mutable = data.copy()
        elif isinstance(data, dict):
            mutable = dict(data)
        else:
            mutable = data

        if hasattr(mutable, "__setitem__"):
            for nullable_field in ("location", "suggested_fare_riel", "latitude", "longitude"):
                if nullable_field in mutable and mutable.get(nullable_field) == "":
                    mutable[nullable_field] = None
        return super().to_internal_value(mutable)

    def validate(self, attrs):
        lat = attrs["latitude"] if "latitude" in attrs else (self.instance.latitude if self.instance else None)
        lng = attrs["longitude"] if "longitude" in attrs else (self.instance.longitude if self.instance else None)
        if (lat is None) != (lng is None):
            raise serializers.ValidationError(
                {"latitude": ["Provide both latitude and longitude, or leave both empty."]}
            )
        return attrs

    def validate_name_en(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise serializers.ValidationError("Destination English name is required.")
        qs = Destination.objects.filter(name_en__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "A destination with this English name already exists."
            )
        return cleaned

    def validate_name_km(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            return ""
        qs = Destination.objects.filter(name_km__iexact=cleaned)
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(
                "A destination with this Khmer name already exists."
            )
        return cleaned

    def validate_photo(self, value):
        return validate_uploaded_image(value) if value else value

    def create(self, validated_data):
        validated_data.pop("clear_photo", False)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        clear_photo = validated_data.pop("clear_photo", False)
        if clear_photo and not validated_data.get("photo"):
            validated_data["photo"] = None
        return super().update(instance, validated_data)

    def get_location_name(self, obj):
        return obj.location.name if obj.location_id else ""

    def get_photo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.photo)

    def get_directions_url(self, obj):
        if obj.latitude is not None and obj.longitude is not None:
            return f"https://www.google.com/maps/dir/?api=1&destination={obj.latitude},{obj.longitude}"
        return obj.location.directions_url if obj.location_id else ""

    def get_driver_count(self, obj):
        if hasattr(obj, "driver_count"):
            return int(obj.driver_count or 0)
        return obj.driver_destinations.count()

    def get_booking_count(self, obj):
        if hasattr(obj, "booking_count"):
            return int(obj.booking_count or 0)
        return obj.bookings.count()


class DriverDestinationItemSerializer(serializers.ModelSerializer):
    destination_name_en = serializers.CharField(source="destination.name_en", read_only=True)
    destination_name_km = serializers.CharField(source="destination.name_km", read_only=True)
    estimated_duration_minutes = serializers.SerializerMethodField()
    custom_duration_minutes = serializers.IntegerField(
        source="estimated_duration_minutes", read_only=True
    )

    class Meta:
        model = DriverDestination
        fields = (
            "destination", "destination_name_en", "destination_name_km",
            "estimated_duration_minutes", "custom_duration_minutes", "default_fare_riel",
        )

    def get_estimated_duration_minutes(self, obj):
        if obj.estimated_duration_minutes is not None:
            return obj.estimated_duration_minutes
        return obj.destination.estimated_duration_minutes


class SetDriverDestinationEntrySerializer(serializers.Serializer):
    destination = serializers.PrimaryKeyRelatedField(queryset=Destination.objects.filter(is_active=True))
    default_fare_riel = serializers.IntegerField(
        min_value=1, max_value=MAX_FARE_RIEL, required=False, allow_null=True
    )
    estimated_duration_minutes = serializers.IntegerField(
        min_value=15, max_value=720, required=False, allow_null=True
    )


class PublicDriverSerializer(serializers.ModelSerializer):
    """Publicly visible driver details. Never exposes phone, email, or ID/license fields."""

    avatar_url = serializers.SerializerMethodField()
    vehicle_photo_url = serializers.SerializerMethodField()
    destinations = DriverDestinationItemSerializer(source="driver_destinations", many=True, read_only=True)
    default_fare_riel = serializers.SerializerMethodField()
    estimated_duration_minutes = serializers.SerializerMethodField()
    is_available = serializers.SerializerMethodField()
    busy_reason = serializers.SerializerMethodField()

    class Meta:
        model = DriverProfile
        fields = (
            "id", "display_name", "avatar_url", "bio", "languages_spoken",
            "vehicle_type", "vehicle_plate", "vehicle_photo_url", "max_passengers",
            "is_accepting_bookings", "default_fare_riel", "estimated_duration_minutes",
            "is_available", "busy_reason", "destinations",
        )
        read_only_fields = fields

    def get_avatar_url(self, obj):
        return _abs_url(self.context.get("request"), obj.avatar)

    def get_vehicle_photo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.vehicle_photo)

    def get_default_fare_riel(self, obj):
        fare_map = self.context.get("fare_map")
        if fare_map is not None:
            return fare_map.get(obj.pk)
        return None

    def get_estimated_duration_minutes(self, obj):
        duration_map = self.context.get("duration_map")
        if duration_map is not None:
            return duration_map.get(obj.pk)
        return None

    def get_is_available(self, obj):
        avail_map = self.context.get("availability_map")
        if avail_map is None:
            return None
        return avail_map.get(obj.pk, (True, ""))[0]

    def get_busy_reason(self, obj):
        avail_map = self.context.get("availability_map")
        if avail_map is None:
            return ""
        return avail_map.get(obj.pk, (True, ""))[1]


class PrivateDriverProfileSerializer(serializers.ModelSerializer):
    """Driver's own profile (and admin review serializer). Includes private verification fields."""

    username = serializers.CharField(source="user.username", read_only=True)
    phone = serializers.CharField(source="user.phone", read_only=True)
    phone_verified = serializers.BooleanField(source="user.phone_verified", read_only=True)
    avatar_url = serializers.SerializerMethodField()
    vehicle_photo_url = serializers.SerializerMethodField()
    has_id_document = serializers.SerializerMethodField()
    id_document_url = serializers.SerializerMethodField()
    reviewed_by_username = serializers.SerializerMethodField()
    destinations = DriverDestinationItemSerializer(source="driver_destinations", many=True, read_only=True)

    class Meta:
        model = DriverProfile
        fields = (
            "id", "user", "username", "phone", "phone_verified",
            "display_name", "avatar_url", "bio", "languages_spoken",
            "vehicle_type", "vehicle_plate", "vehicle_photo_url", "max_passengers",
            "national_id_number", "license_number", "has_id_document", "id_document_url",
            "approval_status", "reviewed_by_username", "reviewed_at", "review_note",
            "is_accepting_bookings", "destinations_version", "destinations",
            "created_at", "updated_at",
        )
        read_only_fields = fields

    def get_avatar_url(self, obj):
        return _abs_url(self.context.get("request"), obj.avatar)

    def get_vehicle_photo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.vehicle_photo)

    def get_has_id_document(self, obj):
        return bool(obj.id_document_photo)

    def get_id_document_url(self, obj):
        if not obj.id_document_photo:
            return None
        path = f"/api/bookings/drivers/{obj.pk}/document/"
        request = self.context.get("request")
        return request.build_absolute_uri(path) if request else path

    def get_reviewed_by_username(self, obj):
        return obj.reviewed_by.username if obj.reviewed_by_id else ""


class DriverApplySerializer(serializers.ModelSerializer):
    avatar = serializers.ImageField(required=False, allow_null=True)
    vehicle_photo = serializers.ImageField(required=False, allow_null=True)
    id_document_photo = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = DriverProfile
        fields = (
            "display_name", "bio", "languages_spoken",
            "vehicle_type", "vehicle_plate", "max_passengers",
            "national_id_number", "license_number",
            "avatar", "vehicle_photo", "id_document_photo",
        )

    def validate_avatar(self, value):
        return validate_uploaded_image(value) if value else value

    def validate_vehicle_photo(self, value):
        return validate_uploaded_image(value) if value else value

    def validate_id_document_photo(self, value):
        return validate_uploaded_image(value) if value else value


class DriverProfileUpdateSerializer(serializers.ModelSerializer):
    """Editable public profile fields; never allows changing approval_status or ID docs silently."""

    avatar = serializers.ImageField(required=False, allow_null=True)
    vehicle_photo = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = DriverProfile
        fields = (
            "display_name", "bio", "languages_spoken",
            "vehicle_type", "vehicle_plate", "max_passengers",
            "is_accepting_bookings", "avatar", "vehicle_photo",
        )

    def validate_avatar(self, value):
        return validate_uploaded_image(value) if value else value

    def validate_vehicle_photo(self, value):
        return validate_uploaded_image(value) if value else value


class CreateDestinationRequestSerializer(serializers.Serializer):
    """Validates driver-submitted destination suggestions.

    Status is always forced server-side and GPS coordinates are managed by
    admins via the map picker rather than entered manually by drivers.
    """

    name_en = serializers.CharField(max_length=150)
    name_km = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    area = serializers.PrimaryKeyRelatedField(queryset=Area.objects.all())
    location = serializers.PrimaryKeyRelatedField(
        queryset=Location.objects.all(), required=False, allow_null=True, default=None
    )
    address = serializers.CharField(max_length=255)
    estimated_duration_minutes = serializers.IntegerField(min_value=15, max_value=720)
    estimated_price_usd = serializers.DecimalField(
        max_digits=8,
        decimal_places=2,
        min_value=Decimal("0.01"),
        max_value=MAX_PRICE_USD,
    )
    description_en = serializers.CharField(
        max_length=2000, required=False, allow_blank=True, default=""
    )
    description_km = serializers.CharField(
        max_length=2000, required=False, allow_blank=True, default=""
    )
    driver_note = serializers.CharField(
        max_length=400, required=False, allow_blank=True, default=""
    )
    photo = serializers.ImageField(required=False, allow_null=True, default=None)

    def to_internal_value(self, data):
        if hasattr(data, "copy"):
            mutable = data.copy()
        elif isinstance(data, dict):
            mutable = dict(data)
        else:
            mutable = data

        if hasattr(mutable, "__setitem__"):
            if "location" in mutable and mutable.get("location") == "":
                mutable["location"] = None
        return super().to_internal_value(mutable)

    def validate_name_en(self, value):
        cleaned = " ".join((value or "").split())
        if len(cleaned) < 2:
            raise serializers.ValidationError("Destination name must be at least 2 characters.")
        return cleaned

    def validate_address(self, value):
        cleaned = " ".join((value or "").split())
        if len(cleaned) < 2:
            raise serializers.ValidationError("Destination location must be at least 2 characters.")
        return cleaned

    def validate_photo(self, value):
        return validate_uploaded_image(value) if value else value

    def validate(self, attrs):
        usd_rate = Decimal(str(getattr(settings, "USD_TO_KHR", 4000)))
        riel = int((attrs["estimated_price_usd"] * usd_rate).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
        if riel < 1 or riel > MAX_FARE_RIEL:
            raise serializers.ValidationError(
                {"estimated_price_usd": [f"Price must convert to between 1 and {MAX_FARE_RIEL:,} riel."]}
            )
        attrs["estimated_fare_riel"] = riel
        return attrs


class DriverDestinationRequestSerializer(serializers.ModelSerializer):
    """Read-only view of a driver's own submitted destination suggestion."""

    area_name = serializers.CharField(source="area.name", read_only=True)
    photo_url = serializers.SerializerMethodField()
    estimated_price_usd = serializers.SerializerMethodField()
    resolved_destination_name_en = serializers.SerializerMethodField()
    resolved_destination_name_km = serializers.SerializerMethodField()

    class Meta:
        model = DestinationRequest
        fields = (
            "id",
            "name_en",
            "name_km",
            "description_en",
            "description_km",
            "area",
            "area_name",
            "location",
            "address",
            "latitude",
            "longitude",
            "photo_url",
            "estimated_fare_riel",
            "estimated_price_usd",
            "estimated_duration_minutes",
            "driver_note",
            "status",
            "resolution_type",
            "resolved_destination",
            "resolved_destination_name_en",
            "resolved_destination_name_km",
            "review_note",
            "reviewed_at",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_photo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.photo)

    def get_directions_url(self, obj):
        if obj.latitude is not None and obj.longitude is not None:
            return f"https://www.google.com/maps/dir/?api=1&destination={obj.latitude},{obj.longitude}"
        return obj.location.directions_url if obj.location_id else ""

    def get_estimated_price_usd(self, obj):
        if obj.estimated_fare_riel is None:
            return None
        usd_rate = Decimal(str(getattr(settings, "USD_TO_KHR", 4000)))
        val = (Decimal(obj.estimated_fare_riel) / usd_rate).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        return str(val)

    def get_resolved_destination_name_en(self, obj):
        return obj.resolved_destination.name_en if obj.resolved_destination_id else ""

    def get_resolved_destination_name_km(self, obj):
        return obj.resolved_destination.name_km if obj.resolved_destination_id else ""


class ManageDestinationRequestSerializer(DriverDestinationRequestSerializer):
    """Moderator view of a driver destination request, including driver details and duplicate candidates."""

    driver_name = serializers.CharField(source="driver.display_name", read_only=True)
    driver_username = serializers.CharField(source="driver.user.username", read_only=True)
    driver_phone = serializers.CharField(source="driver.user.phone", read_only=True)
    driver_vehicle_type = serializers.CharField(source="driver.vehicle_type", read_only=True)
    driver_vehicle_plate = serializers.CharField(source="driver.vehicle_plate", read_only=True)
    driver_approval_status = serializers.CharField(source="driver.approval_status", read_only=True)
    location_name = serializers.SerializerMethodField()
    reviewed_by_username = serializers.SerializerMethodField()
    potential_duplicates = serializers.SerializerMethodField()

    class Meta(DriverDestinationRequestSerializer.Meta):
        fields = DriverDestinationRequestSerializer.Meta.fields + (
            "driver",
            "driver_name",
            "driver_username",
            "driver_phone",
            "driver_vehicle_type",
            "driver_vehicle_plate",
            "driver_approval_status",
            "location_name",
            "approved_overrides",
            "reviewed_by_username",
            "potential_duplicates",
        )
        read_only_fields = fields

    def get_location_name(self, obj):
        return obj.location.name if obj.location_id else ""

    def get_reviewed_by_username(self, obj):
        return obj.reviewed_by.username if obj.reviewed_by_id else ""

    def get_potential_duplicates(self, obj):
        if obj.status != DestinationRequest.Status.PENDING:
            return []
        from .services import find_potential_duplicate_destinations

        all_destinations = self.context.get("all_destinations")
        matches = find_potential_duplicate_destinations(
            obj, destinations=all_destinations, limit=5
        )
        return [
            {
                "id": m["destination"].pk,
                "name_en": m["destination"].name_en,
                "name_km": m["destination"].name_km,
                "area": m["destination"].area_id,
                "area_name": m["destination"].area.name if m["destination"].area_id else "",
                "address": m["destination"].address,
                "is_active": m["destination"].is_active,
                "match_reasons": m["match_reasons"],
                "distance_meters": m["distance_meters"],
            }
            for m in matches
        ]


class ApproveDestinationRequestSerializer(serializers.Serializer):
    """Validates moderator edits & resolution choices when approving a destination request."""

    mode = serializers.ChoiceField(
        choices=("create_new", "link_existing"), default="create_new"
    )
    existing_destination = serializers.PrimaryKeyRelatedField(
        queryset=Destination.objects.all(), required=False, allow_null=True
    )
    review_note = serializers.CharField(max_length=400, required=False, allow_blank=True, default="")

    # Optional moderator overrides applied to the newly created Destination (never mutates driver's snapshot)
    name_en = serializers.CharField(max_length=150, required=False)
    name_km = serializers.CharField(max_length=150, required=False, allow_blank=True)
    description_en = serializers.CharField(max_length=2000, required=False, allow_blank=True)
    description_km = serializers.CharField(max_length=2000, required=False, allow_blank=True)
    area = serializers.PrimaryKeyRelatedField(queryset=Area.objects.all(), required=False)
    location = serializers.PrimaryKeyRelatedField(
        queryset=Location.objects.all(), required=False, allow_null=True
    )
    address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=Decimal("-90"),
        max_value=Decimal("90"),
        required=False,
        allow_null=True,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=Decimal("-180"),
        max_value=Decimal("180"),
        required=False,
        allow_null=True,
    )
    estimated_duration_minutes = serializers.IntegerField(
        min_value=15, max_value=720, required=False
    )
    suggested_fare_riel = serializers.IntegerField(
        min_value=1, max_value=MAX_FARE_RIEL, required=False, allow_null=True
    )
    is_active = serializers.BooleanField(required=False, default=True)
    photo = serializers.ImageField(required=False, allow_null=True)
    clear_photo = serializers.BooleanField(required=False, default=False)

    def to_internal_value(self, data):
        if hasattr(data, "copy"):
            mutable = data.copy()
        elif isinstance(data, dict):
            mutable = dict(data)
        else:
            mutable = data

        if hasattr(mutable, "__setitem__"):
            for nullable_field in (
                "existing_destination",
                "location",
                "latitude",
                "longitude",
                "suggested_fare_riel",
            ):
                if nullable_field in mutable and mutable.get(nullable_field) == "":
                    mutable[nullable_field] = None
        return super().to_internal_value(mutable)

    def validate_name_en(self, value):
        cleaned = " ".join((value or "").split())
        if len(cleaned) < 2:
            raise serializers.ValidationError("Destination English name must be at least 2 characters.")
        return cleaned

    def validate_photo(self, value):
        return validate_uploaded_image(value) if value else value

    def validate(self, attrs):
        mode = attrs.get("mode", "create_new")
        if mode == "link_existing":
            if not attrs.get("existing_destination"):
                raise serializers.ValidationError(
                    {"existing_destination": ["Select an existing destination to link."]}
                )
        else:
            has_lat = "latitude" in attrs
            has_lng = "longitude" in attrs
            if has_lat or has_lng:
                lat = attrs.get("latitude")
                lng = attrs.get("longitude")
                if (lat is None) != (lng is None):
                    raise serializers.ValidationError(
                        {"latitude": ["Provide both latitude and longitude, or leave both empty."]}
                    )
        return attrs


class RejectDestinationRequestSerializer(serializers.Serializer):
    """Optional rejection reason (accepts either `reason` or `review_note`)."""

    reason = serializers.CharField(max_length=400, required=False, allow_blank=True, default="")
    review_note = serializers.CharField(max_length=400, required=False, allow_blank=True, default="")

    def get_clean_reason(self):
        note = (self.validated_data.get("review_note") or "").strip()
        reason = (self.validated_data.get("reason") or "").strip()
        return note or reason


class DriverBlockedSlotSerializer(serializers.ModelSerializer):
    class Meta:
        model = DriverBlockedSlot
        fields = ("id", "start_at", "end_at", "reason", "created_at")
        read_only_fields = ("id", "created_at")

    def validate(self, attrs):
        start_at = attrs.get("start_at")
        end_at = attrs.get("end_at")
        if start_at and end_at and end_at <= start_at:
            raise serializers.ValidationError({"end_at": "End time must be after start time."})
        if end_at and end_at <= timezone.now():
            raise serializers.ValidationError({"end_at": "Blocked slot must be in the future."})
        return attrs


class CreateBookingSerializer(serializers.Serializer):
    driver = serializers.IntegerField(min_value=1)
    destination = serializers.PrimaryKeyRelatedField(queryset=Destination.objects.filter(is_active=True))
    pickup_location = serializers.CharField(max_length=255)
    pickup_area = serializers.PrimaryKeyRelatedField(
        queryset=Area.objects.all(), required=False, allow_null=True
    )
    travel_date = serializers.DateField()
    pickup_time = serializers.TimeField()
    duration_minutes = serializers.IntegerField(min_value=15, max_value=720, required=False, allow_null=True)
    passenger_count = serializers.IntegerField(min_value=1, max_value=6)
    visitor_message = serializers.CharField(max_length=400, required=False, allow_blank=True, default="")


class AcceptBookingSerializer(serializers.Serializer):
    quoted_fare_riel = serializers.IntegerField(min_value=1, max_value=MAX_FARE_RIEL)
    driver_note = serializers.CharField(max_length=400, required=False, allow_blank=True, default="")


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=400, required=False, allow_blank=True, default="")


class RequiredReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=400)

    def validate_reason(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Please write a short reason.")
        return cleaned


class BookingSerializer(serializers.ModelSerializer):
    """Booking serializer that reveals phone numbers ONLY while status == 'confirmed' (or to admins)."""

    destination_name_en = serializers.CharField(source="destination.name_en", read_only=True)
    destination_name_km = serializers.CharField(source="destination.name_km", read_only=True)
    driver_name = serializers.CharField(source="driver.display_name", read_only=True)
    driver_vehicle_type = serializers.CharField(source="driver.vehicle_type", read_only=True)
    driver_vehicle_plate = serializers.CharField(source="driver.vehicle_plate", read_only=True)
    driver_avatar_url = serializers.SerializerMethodField()
    visitor_name = serializers.SerializerMethodField()
    pickup_area_name = serializers.SerializerMethodField()
    driver_phone = serializers.SerializerMethodField()
    visitor_phone = serializers.SerializerMethodField()
    cancelled_by_role = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = (
            "id", "status", "destination", "destination_name_en", "destination_name_km",
            "driver", "driver_name", "driver_vehicle_type", "driver_vehicle_plate", "driver_avatar_url",
            "visitor", "visitor_name",
            "pickup_location", "pickup_area", "pickup_area_name",
            "travel_date", "pickup_time", "duration_minutes", "start_at", "end_at",
            "passenger_count", "visitor_message",
            "quoted_fare_riel", "agreed_fare_riel", "driver_note",
            "driver_phone", "visitor_phone",
            "expires_at", "driver_responded_at", "visitor_confirmed_at",
            "completed_at", "cancelled_at", "cancelled_by_role", "cancellation_reason",
            "created_at", "updated_at",
        )
        read_only_fields = fields

    def _can_see_phones(self, obj):
        if obj.status == Booking.Status.CONFIRMED:
            return True
        request = self.context.get("request")
        return bool(request and request.user.is_authenticated and request.user.is_moderator)

    def get_driver_avatar_url(self, obj):
        return _abs_url(self.context.get("request"), obj.driver.avatar)

    def get_visitor_name(self, obj):
        full = obj.visitor.get_full_name().strip() if obj.visitor_id else ""
        return full or (obj.visitor.username if obj.visitor_id else "")

    def get_pickup_area_name(self, obj):
        return obj.pickup_area.name if obj.pickup_area_id else ""

    def get_driver_phone(self, obj):
        return obj.driver.user.phone if self._can_see_phones(obj) else ""

    def get_visitor_phone(self, obj):
        return obj.visitor.phone if self._can_see_phones(obj) else ""

    def get_cancelled_by_role(self, obj):
        if not obj.cancelled_by_id:
            return ""
        if obj.cancelled_by_id == obj.visitor_id:
            return "visitor"
        if obj.cancelled_by_id == obj.driver.user_id:
            return "driver"
        return "admin"

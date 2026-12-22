from django.utils import timezone
from rest_framework import serializers

from catalog.models import Area, Location

from .models import Booking, Destination, DriverBlockedSlot, DriverDestination, DriverProfile

MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_FARE_RIEL = 10_000_000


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
            "area", "area_name", "location", "latitude", "longitude", "directions_url",
            "photo_url", "estimated_duration_minutes", "suggested_fare_riel",
            "is_active", "driver_count",
        )
        read_only_fields = fields

    def get_latitude(self, obj):
        return str(obj.location.latitude) if obj.location_id and obj.location.latitude is not None else None

    def get_longitude(self, obj):
        return str(obj.location.longitude) if obj.location_id and obj.location.longitude is not None else None

    def get_directions_url(self, obj):
        return obj.location.directions_url if obj.location_id else ""

    def get_photo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.photo)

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
    location = serializers.PrimaryKeyRelatedField(
        queryset=Location.objects.all(), required=False, allow_null=True
    )
    photo = serializers.ImageField(required=False, allow_null=True, write_only=True)
    photo_url = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Destination
        fields = (
            "id", "name_en", "name_km", "description_en", "description_km",
            "area", "location", "photo", "photo_url",
            "estimated_duration_minutes", "suggested_fare_riel", "is_active", "created_at",
        )
        read_only_fields = ("id", "photo_url", "created_at")

    def validate_photo(self, value):
        return validate_uploaded_image(value) if value else value

    def get_photo_url(self, obj):
        return _abs_url(self.context.get("request"), obj.photo)


class DriverDestinationItemSerializer(serializers.ModelSerializer):
    destination_name_en = serializers.CharField(source="destination.name_en", read_only=True)
    destination_name_km = serializers.CharField(source="destination.name_km", read_only=True)
    estimated_duration_minutes = serializers.IntegerField(
        source="destination.estimated_duration_minutes", read_only=True
    )

    class Meta:
        model = DriverDestination
        fields = (
            "destination", "destination_name_en", "destination_name_km",
            "estimated_duration_minutes", "default_fare_riel",
        )


class SetDriverDestinationEntrySerializer(serializers.Serializer):
    destination = serializers.PrimaryKeyRelatedField(queryset=Destination.objects.filter(is_active=True))
    default_fare_riel = serializers.IntegerField(
        min_value=1, max_value=MAX_FARE_RIEL, required=False, allow_null=True
    )


class PublicDriverSerializer(serializers.ModelSerializer):
    """Publicly visible driver details. Never exposes phone, email, or ID/license fields."""

    avatar_url = serializers.SerializerMethodField()
    vehicle_photo_url = serializers.SerializerMethodField()
    destinations = DriverDestinationItemSerializer(source="driver_destinations", many=True, read_only=True)
    default_fare_riel = serializers.SerializerMethodField()
    is_available = serializers.SerializerMethodField()
    busy_reason = serializers.SerializerMethodField()

    class Meta:
        model = DriverProfile
        fields = (
            "id", "display_name", "avatar_url", "bio", "languages_spoken",
            "vehicle_type", "vehicle_plate", "vehicle_photo_url", "max_passengers",
            "is_accepting_bookings", "default_fare_riel", "is_available", "busy_reason",
            "destinations",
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
            "is_accepting_bookings", "destinations", "created_at", "updated_at",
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

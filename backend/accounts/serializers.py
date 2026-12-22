from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import Notification
from .validators import UsernameWithSpacesValidator
from .verification import normalize_phone

User = get_user_model()


class RegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
        validators=[validate_password],
    )
    phone = serializers.CharField(max_length=25)
    email = serializers.EmailField(required=False, allow_blank=True, default="")
    language = serializers.CharField(required=False, allow_blank=True, default="en")

    def validate_username(self, value):
        cleaned = " ".join((value or "").split())
        if not cleaned:
            raise serializers.ValidationError("Username is required.")
        try:
            UsernameWithSpacesValidator()(cleaned)
        except DjangoValidationError as err:
            raise serializers.ValidationError(list(err.messages))
        if not any(ch.isalpha() for ch in cleaned):
            raise serializers.ValidationError("Username must contain at least one letter.")
        if User.objects.filter(username__iexact=cleaned).exists():
            raise serializers.ValidationError("A user with that username already exists.")
        return cleaned

    def validate_phone(self, value):
        try:
            phone = normalize_phone(value)
        except ValueError as error:
            raise serializers.ValidationError(str(error))
        if User.objects.filter(phone=phone, phone_verified=True).exists():
            raise serializers.ValidationError("This phone number is already linked to another account.")
        return phone

    def validate_email(self, value):
        value = (value or "").strip()
        if value and User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("This email is already registered.")
        return value

    def validate_language(self, value):
        cleaned = (value or "").strip() or "en"
        if cleaned not in ("en", "km"):
            raise serializers.ValidationError("Language must be 'en' or 'km'.")
        return cleaned


class UserSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(required=False, allow_blank=True, max_length=150)
    is_moderator = serializers.BooleanField(read_only=True)
    can_submit_prices = serializers.BooleanField(read_only=True)
    can_book_drivers = serializers.BooleanField(read_only=True)
    is_driver = serializers.BooleanField(read_only=True)
    is_approved_driver = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id", "username", "first_name", "last_name", "full_name",
            "email", "phone", "phone_verified", "language",
            "role", "points", "is_active", "is_moderator", "can_submit_prices",
            "can_book_drivers", "is_driver", "is_approved_driver",
            "is_superuser", "date_joined", "last_login",
        )
        read_only_fields = (
            "id", "phone", "phone_verified", "role", "points",
            "is_active", "is_moderator", "can_submit_prices",
            "can_book_drivers", "is_driver", "is_approved_driver",
            "is_superuser", "date_joined", "last_login",
        )

    def get_is_approved_driver(self, obj):
        try:
            profile = obj.driver_profile
        except Exception:
            return False
        return bool(profile is not None and profile.approval_status == "approved")

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["full_name"] = instance.get_full_name().strip()
        return data

    def validate_username(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Username is required.")
        try:
            UsernameWithSpacesValidator()(cleaned)
        except DjangoValidationError as err:
            raise serializers.ValidationError(list(err.messages))
        if self.instance and User.objects.filter(username__iexact=cleaned).exclude(pk=self.instance.pk).exists():
            raise serializers.ValidationError("A user with that username already exists.")
        return cleaned

    def validate_email(self, value):
        value = (value or "").strip()
        if value and self.instance and User.objects.filter(email__iexact=value).exclude(pk=self.instance.pk).exists():
            raise serializers.ValidationError("This email is already registered.")
        return value

    def validate_language(self, value):
        if value not in ("en", "km"):
            raise serializers.ValidationError("Language must be 'en' or 'km'.")
        return value

    def update(self, instance, validated_data):
        if "full_name" in validated_data:
            full_name = (validated_data.pop("full_name") or "").strip()
            if full_name:
                parts = full_name.split(" ", 1)
                validated_data["first_name"] = parts[0][:150]
                validated_data["last_name"] = (parts[1] if len(parts) > 1 else "")[:150]
            else:
                validated_data["first_name"] = ""
                validated_data["last_name"] = ""
        return super().update(instance, validated_data)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_current_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect.")
        return value

    def validate(self, attrs):
        user = self.context["request"].user
        new_password = attrs.get("new_password", "")
        confirm_password = attrs.get("confirm_password", "")
        current_password = attrs.get("current_password", "")

        if new_password != confirm_password:
            raise serializers.ValidationError({"confirm_password": ["New passwords do not match."]})
        if new_password == current_password:
            raise serializers.ValidationError(
                {"new_password": ["New password must be different from your current password."]}
            )
        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as err:
            raise serializers.ValidationError({"new_password": list(err.messages)})
        return attrs


class StartPhoneVerificationSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=25, required=False, allow_blank=True)

    def validate_phone(self, value):
        raw = (value or "").strip()
        if not raw:
            return ""
        try:
            phone = normalize_phone(raw)
        except ValueError as error:
            raise serializers.ValidationError(str(error))
        user = self.context["request"].user
        if User.objects.filter(phone=phone, phone_verified=True).exclude(pk=user.pk).exists():
            raise serializers.ValidationError("This phone number is already linked to another account.")
        return phone


class ConfirmPhoneVerificationSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=12)

    def validate_code(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Enter the verification code from Telegram.")
        return cleaned


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = (
            "id",
            "kind",
            "title",
            "message",
            "metadata",
            "link_url",
            "is_read",
            "read_at",
            "created_at",
        )
        read_only_fields = fields


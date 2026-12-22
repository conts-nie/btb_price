from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.utils import timezone

from .models import Notification, PhoneVerification, User


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        ("Price guide", {"fields": ("role", "phone", "phone_verified", "telegram_user_id", "language", "points")}),
    )
    list_display = ("username", "phone", "phone_verified", "role", "is_active")
    list_filter = UserAdmin.list_filter + ("phone_verified", "role")
    search_fields = UserAdmin.search_fields + ("phone",)


@admin.register(PhoneVerification)
class PhoneVerificationAdmin(admin.ModelAdmin):
    list_display = ("phone", "purpose", "user", "created_at", "used_at", "expires_at", "is_expired")
    list_filter = ("purpose", "created_at", "used_at")
    search_fields = ("phone", "user__username", "ip_address")
    exclude = ("code_hash",)
    readonly_fields = (
        "user",
        "purpose",
        "phone",
        "ip_address",
        "token",
        "telegram_user_id",
        "attempts",
        "created_at",
        "expires_at",
        "used_at",
    )

    @admin.display(boolean=True, description="Expired")
    def is_expired(self, obj):
        return bool(obj.used_at is None and obj.expires_at < timezone.now())

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("recipient", "kind", "title", "is_read", "created_at")
    list_filter = ("kind", "is_read", "created_at")
    search_fields = ("recipient__username", "title", "message")
    raw_id_fields = ("recipient",)
    readonly_fields = ("created_at", "read_at")

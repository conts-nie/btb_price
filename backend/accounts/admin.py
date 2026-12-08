from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import Notification, User


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        ("Price guide", {"fields": ("role", "phone", "phone_verified", "telegram_user_id", "language", "points")}),
    )
    list_display = ("username", "phone", "phone_verified", "role", "is_active")
    list_filter = UserAdmin.list_filter + ("phone_verified", "role")
    search_fields = UserAdmin.search_fields + ("phone",)


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("recipient", "kind", "title", "is_read", "created_at")
    list_filter = ("kind", "is_read", "created_at")
    search_fields = ("recipient__username", "title", "message")
    raw_id_fields = ("recipient",)
    readonly_fields = ("created_at", "read_at")

from django.contrib import admin

from .models import (
    Booking,
    Destination,
    DestinationRequest,
    DriverBlockedSlot,
    DriverDestination,
    DriverProfile,
)


@admin.register(Destination)
class DestinationAdmin(admin.ModelAdmin):
    list_display = (
        "name_en",
        "name_km",
        "area",
        "estimated_duration_minutes",
        "suggested_fare_riel",
        "is_active",
    )
    list_filter = ("is_active", "area")
    search_fields = ("name_en", "name_km", "description_en")


class DriverDestinationInline(admin.TabularInline):
    model = DriverDestination
    fields = ("destination", "default_fare_riel", "estimated_duration_minutes")
    extra = 1


@admin.register(DestinationRequest)
class DestinationRequestAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "name_en",
        "name_km",
        "driver",
        "area",
        "estimated_fare_riel",
        "estimated_duration_minutes",
        "status",
        "resolution_type",
        "resolved_destination",
        "created_at",
    )
    list_filter = ("status", "resolution_type", "area")
    search_fields = ("name_en", "name_km", "driver__display_name", "address")
    readonly_fields = (
        "approved_overrides",
        "reviewed_by",
        "reviewed_at",
        "created_at",
        "updated_at",
    )


@admin.register(DriverProfile)
class DriverProfileAdmin(admin.ModelAdmin):
    inlines = [DriverDestinationInline]
    list_display = (
        "display_name",
        "user",
        "vehicle_type",
        "vehicle_plate",
        "max_passengers",
        "approval_status",
        "is_accepting_bookings",
        "created_at",
    )
    list_filter = ("approval_status", "vehicle_type", "is_accepting_bookings")
    search_fields = ("display_name", "user__username", "user__phone", "vehicle_plate")
    readonly_fields = (
        "destinations_version",
        "reviewed_by",
        "reviewed_at",
        "created_at",
        "updated_at",
    )


@admin.register(DriverBlockedSlot)
class DriverBlockedSlotAdmin(admin.ModelAdmin):
    list_display = ("driver", "start_at", "end_at", "reason")
    list_filter = ("start_at",)
    search_fields = ("driver__display_name", "reason")


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "destination",
        "driver",
        "visitor",
        "travel_date",
        "pickup_time",
        "passenger_count",
        "status",
        "quoted_fare_riel",
        "agreed_fare_riel",
        "created_at",
    )
    list_filter = ("status", "travel_date", "destination")
    search_fields = (
        "destination__name_en",
        "driver__display_name",
        "visitor__username",
        "pickup_location",
    )
    readonly_fields = (
        "start_at",
        "end_at",
        "driver_responded_at",
        "visitor_confirmed_at",
        "completed_at",
        "cancelled_at",
        "cancelled_by",
        "created_at",
        "updated_at",
    )

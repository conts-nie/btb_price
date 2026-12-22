from django.contrib import admin, messages

from .models import Area, Category, Item, ItemRating, Location, Unit

admin.site.register(Category)
admin.site.register(Unit)
admin.site.register(Area)


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = ("name_en", "name_km", "category", "unit", "is_active")
    list_filter = ("category", "is_active")
    search_fields = ("name_en", "name_km")


@admin.register(Location)
class LocationAdmin(admin.ModelAdmin):
    list_display = ("name", "area", "is_approved", "has_coordinates")
    list_filter = ("is_approved", "area")
    search_fields = ("name", "address")
    actions = ["approve_places"]

    @admin.display(boolean=True, description="On the map?")
    def has_coordinates(self, obj):
        return obj.latitude is not None and obj.longitude is not None

    @admin.action(description="Approve selected places")
    def approve_places(self, request, queryset):
        updated = queryset.filter(is_approved=False).update(is_approved=True)
        self.message_user(request, f"{updated} place(s) approved.", messages.SUCCESS)


@admin.register(ItemRating)
class ItemRatingAdmin(admin.ModelAdmin):
    list_display = ("item", "user", "stars", "created_at", "updated_at")
    list_filter = ("stars", "created_at")
    search_fields = ("item__name_en", "item__name_km", "user__username")
    list_select_related = ("item", "user")
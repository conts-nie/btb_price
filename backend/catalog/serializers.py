from django.conf import settings
from django.core.files.storage import default_storage
from rest_framework import serializers

from .models import Area, Category, Item, Location, Unit


class CategorySerializer(serializers.ModelSerializer):
    item_count = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = ("id", "name_en", "name_km", "item_count")

    def get_item_count(self, obj):
        if hasattr(obj, "item_count"):
            return obj.item_count
        return obj.items.filter(is_active=True).count()


class UnitSerializer(serializers.ModelSerializer):
    class Meta:
        model = Unit
        fields = ("id", "name_en", "name_km")


class AreaSerializer(serializers.ModelSerializer):
    class Meta:
        model = Area
        fields = ("id", "name", "type")


class LocationSerializer(serializers.ModelSerializer):
    area_name = serializers.CharField(source="area.name", read_only=True)
    directions_url = serializers.CharField(read_only=True)

    class Meta:
        model = Location
        fields = (
            "id", "name", "address", "area", "area_name",
            "latitude", "longitude", "directions_url",
        )


class ItemListSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name_en", read_only=True)
    category_name_km = serializers.CharField(source="category.name_km", read_only=True)
    unit = serializers.IntegerField(source="unit_id", read_only=True)
    unit_name = serializers.CharField(source="unit.name_en", read_only=True)
    unit_name_km = serializers.CharField(source="unit.name_km", read_only=True)
    report_count = serializers.IntegerField(read_only=True)
    min_price = serializers.IntegerField(read_only=True)
    max_price = serializers.IntegerField(read_only=True)
    average_price = serializers.SerializerMethodField()
    reliable = serializers.SerializerMethodField()
    latest_price_date = serializers.DateField(read_only=True, default=None)
    latest_photo = serializers.SerializerMethodField()

    class Meta:
        model = Item
        fields = (
            "id", "name_en", "name_km",
            "category", "category_name", "category_name_km",
            "unit", "unit_name", "unit_name_km",
            "report_count", "min_price", "max_price", "average_price",
            "reliable", "latest_price_date", "latest_photo",
        )

    def get_average_price(self, obj):
        return round(obj.avg_price) if obj.avg_price is not None else None

    def get_reliable(self, obj):
        return obj.report_count >= settings.MIN_REPORTS_FOR_SUMMARY

    def get_latest_photo(self, obj):
        path = getattr(obj, "latest_photo_path", None)
        if not path:
            return None
        url = default_storage.url(path)
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url
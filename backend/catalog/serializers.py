from django.conf import settings
from django.core.files.storage import default_storage
from django.utils import timezone
from rest_framework import serializers

from prices.freshness import calculate_freshness

from .models import Area, Category, Item, Location, Unit
from .queries import is_top_rated_rating, round_rating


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
    latest_verified_at = serializers.SerializerMethodField()
    freshness = serializers.SerializerMethodField()
    days_since_latest = serializers.SerializerMethodField()
    is_stale = serializers.SerializerMethodField()
    latest_photo = serializers.SerializerMethodField()
    description = serializers.SerializerMethodField()
    rating_avg = serializers.SerializerMethodField()
    rating_count = serializers.SerializerMethodField()
    my_rating = serializers.SerializerMethodField()
    is_top_rated = serializers.SerializerMethodField()

    class Meta:
        model = Item
        fields = (
            "id", "name_en", "name_km",
            "category", "category_name", "category_name_km",
            "unit", "unit_name", "unit_name_km",
            "report_count", "min_price", "max_price", "average_price",
            "reliable", "latest_price_date", "latest_verified_at", "freshness",
            "days_since_latest", "is_stale",
            "latest_photo", "description",
            "rating_avg", "rating_count", "my_rating", "is_top_rated",
        )

    def get_average_price(self, obj):
        return round(obj.avg_price) if obj.avg_price is not None else None

    def get_latest_verified_at(self, obj):
        val = getattr(obj, "latest_verified_at", None)
        return val.isoformat() if val else None

    def get_freshness(self, obj):
        val = getattr(obj, "latest_verified_at", None)
        if val is None:
            return None
        return calculate_freshness(val)

    def get_days_since_latest(self, obj):
        latest = getattr(obj, "latest_price_date", None)
        if latest is None:
            return None
        return max(0, (timezone.localdate() - latest).days)

    def get_is_stale(self, obj):
        days = self.get_days_since_latest(obj)
        if days is None:
            return False
        return days > getattr(settings, "PRICE_STALE_DAYS", 30)

    def get_reliable(self, obj):
        return obj.report_count >= settings.MIN_REPORTS_FOR_SUMMARY and not self.get_is_stale(obj)

    def get_latest_photo(self, obj):
        path = getattr(obj, "latest_photo_path", None)
        if not path:
            return None
        url = default_storage.url(path)
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url

    def get_description(self, obj):
        return getattr(obj, "latest_description", None) or ""

    def get_rating_avg(self, obj):
        return round_rating(getattr(obj, "rating_avg", None))

    def get_rating_count(self, obj):
        count = getattr(obj, "rating_count", None)
        return int(count) if count is not None else 0

    def get_my_rating(self, obj):
        rating = getattr(obj, "my_rating", None)
        return int(rating) if rating is not None else None

    def get_is_top_rated(self, obj):
        return is_top_rated_rating(
            getattr(obj, "rating_avg", None),
            self.get_rating_count(obj),
        )


class ItemRatingSerializer(serializers.Serializer):
    stars = serializers.IntegerField(min_value=1, max_value=5)
from django.core.management.base import BaseCommand

from catalog.models import Area, Category, Item, Location, Unit

CATEGORIES = ["Food", "Transport", "Groceries", "Services"]

UNITS = ["plate", "bowl", "cup", "bottle", "ride", "trip", "day", "kg", "piece", "visit"]

AREAS = [
    ("Battambang City", "city"),
    ("Psar Nath area", "market_area"),
    ("Old Market area", "market_area"),
    ("Riverside area", "market_area"),
]

# (category, item name, unit)
ITEMS = [
    ("Food", "Fried rice", "plate"),
    ("Food", "Pork and rice", "plate"),
    ("Food", "Num banh chok", "bowl"),
    ("Food", "Iced coffee", "cup"),
    ("Food", "Sugarcane juice", "cup"),
    ("Food", "Bottled water 500ml", "bottle"),
    ("Transport", "Tuk-tuk within the city", "ride"),
    ("Transport", "Tuk-tuk to the bamboo train", "trip"),
    ("Transport", "Motorbike taxi within the city", "ride"),
    ("Transport", "Motorbike rental", "day"),
    ("Groceries", "Rice", "kg"),
    ("Groceries", "Pork", "kg"),
    ("Groceries", "Eggs", "piece"),
    ("Services", "Haircut", "visit"),
    ("Services", "Laundry", "kg"),
]

# Placeholders: replace with real places you visit while collecting prices.
LOCATIONS = [
    ("Psar Nath area", "Psar Nath (central market)"),
    ("Old Market area", "Old Market food stalls"),
    ("Riverside area", "Riverside cafe row"),
    ("Battambang City", "Tuk-tuk stand (city center)"),
]


class Command(BaseCommand):
    help = "Load starter categories, units, areas, items and placeholder locations."

    def handle(self, *args, **options):
        for name in CATEGORIES:
            Category.objects.get_or_create(name_en=name)
        for name in UNITS:
            Unit.objects.get_or_create(name_en=name)
        for name, area_type in AREAS:
            Area.objects.get_or_create(name=name, defaults={"type": area_type})
        for category, name, unit in ITEMS:
            Item.objects.get_or_create(
                category=Category.objects.get(name_en=category),
                name_en=name,
                defaults={"unit": Unit.objects.get(name_en=unit)},
            )
        for area, name in LOCATIONS:
            Location.objects.get_or_create(
                name=name, defaults={"area": Area.objects.get(name=area)}
            )

        self.stdout.write(self.style.SUCCESS(
            f"Done: {Category.objects.count()} categories, {Unit.objects.count()} units, "
            f"{Area.objects.count()} areas, {Item.objects.count()} items, "
            f"{Location.objects.count()} locations."
        ))
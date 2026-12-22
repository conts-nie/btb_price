from django.core.management.base import BaseCommand

from bookings.models import Destination
from catalog.models import Area

STARTER_DESTINATIONS = [
    {
        "name_en": "Bamboo Train (Norry)",
        "name_km": "ឡូរីឬស្សី (ណូរី)",
        "area": "Battambang City",
        "area_type": Area.AreaType.CITY,
        "duration": 120,
        "fare": 40000,
        "desc_en": "Iconic open-air bamboo rail ride through Battambang countryside.",
        "desc_km": "ជិះឡូរីឬស្សីដ៏ល្បីល្បាញកាត់តាមជនបទខេត្តបាត់ដំបង។",
    },
    {
        "name_en": "Phnom Sampeau & Bat Cave",
        "name_km": "ភ្នំសំពៅ និងល្អាងប្រចៀវ",
        "area": "Banan",
        "area_type": Area.AreaType.DISTRICT,
        "duration": 180,
        "fare": 60000,
        "desc_en": "Hilltop pagodas, panoramic views, and the sunset bat cave exodus.",
        "desc_km": "វត្តលើកំពូលភ្នំ ទេសភាពដ៏ស្រស់ស្អាត និងហ្វូងប្រចៀវហើរចេញពេលល្ងាច។",
    },
    {
        "name_en": "Wat Banan Temple",
        "name_km": "ប្រាសាទវត្តបាណន់",
        "area": "Banan",
        "area_type": Area.AreaType.DISTRICT,
        "duration": 180,
        "fare": 70000,
        "desc_en": "11th-century hilltop Angkorian-era temple with five sandstone towers.",
        "desc_km": "ប្រាសាទបុរាណសតវត្សទី១១ លើកំពូលភ្នំ មានកំពូលប្រាំធ្វើពីថ្មភក់។",
    },
    {
        "name_en": "Wat Ek Phnom",
        "name_km": "ប្រាសាទវត្តឯកភ្នំ",
        "area": "Ek Phnom",
        "area_type": Area.AreaType.DISTRICT,
        "duration": 150,
        "fare": 50000,
        "desc_en": "Ancient ruined temple and giant seated Buddha statue north of the city.",
        "desc_km": "ប្រាសាទបុរាណ និងព្រះពុទ្ធរូបធំនៅភាគខាងជើងក្រុងបាត់ដំបង។",
    },
    {
        "name_en": "Phare Ponleu Selpak Circus",
        "name_km": "សៀកហ្វារពន្លឺសិល្បៈ",
        "area": "Battambang City",
        "area_type": Area.AreaType.CITY,
        "duration": 120,
        "fare": 25000,
        "desc_en": "Renowned Cambodian youth circus, theater, music, and visual arts campus.",
        "desc_km": "សាលាសៀក ល្ខោន តន្ត្រី និងសិល្បៈដ៏ល្បីល្បាញរបស់យុវជនកម្ពុជា។",
    },
    {
        "name_en": "Battambang Provincial Museum",
        "name_km": "សារមន្ទីរខេត្តបាត់ដំបង",
        "area": "Riverside area",
        "area_type": Area.AreaType.MARKET_AREA,
        "duration": 90,
        "fare": 15000,
        "desc_en": "Collection of pre-Angkorian and Angkorian stone carvings along the Sangkae River.",
        "desc_km": "ទីកន្លែងរក្សាទុកចម្លាក់ថ្មបុរាណសម័យមុនអង្គរ និងសម័យអង្គរតាមដងស្ទឹងសង្កែ។",
    },
]


class Command(BaseCommand):
    help = "Seed starter Battambang tourist attractions and destinations (idempotent)."

    def handle(self, *args, **options):
        created_count = 0
        for item in STARTER_DESTINATIONS:
            area, _ = Area.objects.get_or_create(
                name=item["area"], defaults={"type": item["area_type"]}
            )
            _, created = Destination.objects.get_or_create(
                name_en=item["name_en"],
                defaults={
                    "name_km": item["name_km"],
                    "area": area,
                    "estimated_duration_minutes": item["duration"],
                    "suggested_fare_riel": item["fare"],
                    "description_en": item["desc_en"],
                    "description_km": item["desc_km"],
                    "is_active": True,
                },
            )
            if created:
                created_count += 1
        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded destinations: {created_count} created ({Destination.objects.count()} total)."
            )
        )

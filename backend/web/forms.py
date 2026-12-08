from datetime import timedelta
from decimal import Decimal

from django import forms
from django.contrib.auth import get_user_model
from django.contrib.auth.forms import AuthenticationForm, UserCreationForm
from django.utils import timezone

from accounts.verification import normalize_phone
from catalog.models import Area, Category, Item, Location
from prices.models import SubmissionPhoto
from prices.serializers import (
    ALLOWED_PHOTO_TYPES,
    MAX_AGE_DAYS,
    MAX_PHOTO_BYTES,
    MAX_PRICE_RIEL,
)
from prices.services import clean_place, clean_target
from prices.stats import parse_quoted_price

User = get_user_model()

# A pin must fall inside the Battambang area (a generous box).
PIN_LAT_RANGE = (12.3, 13.8)
PIN_LNG_RANGE = (102.3, 104.3)


class BootstrapMixin:
    """Gives every field the Bootstrap look."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for field in self.fields.values():
            widget = field.widget
            if isinstance(widget, forms.CheckboxInput):
                css = "form-check-input"
            elif isinstance(widget, (forms.Select, forms.SelectMultiple)):
                css = "form-select"
            else:
                css = "form-control"
            widget.attrs["class"] = f"{widget.attrs.get('class', '')} {css}".strip()


def check_username(value):
    """Spaces are fine. A username needs at least one letter so it never looks like a phone number."""
    if not any(character.isalpha() for character in value):
        raise forms.ValidationError(
            "Username must include at least one letter, so it cannot be mistaken for a phone number."
        )


def clean_phone_value(raw, user=None):
    try:
        phone = normalize_phone(raw)
    except ValueError as error:
        raise forms.ValidationError(str(error))
    taken = User.objects.filter(phone=phone, phone_verified=True)
    if user is not None and user.pk:
        taken = taken.exclude(pk=user.pk)
    if taken.exists():
        raise forms.ValidationError("This phone number is already linked to another account.")
    return phone


def phone_widget():
    return forms.TextInput(
        attrs={"inputmode": "tel", "placeholder": "e.g. 012 345 678", "autocomplete": "tel"}
    )


class StyledAuthenticationForm(BootstrapMixin, AuthenticationForm):
    pass


class RegisterForm(BootstrapMixin, UserCreationForm):
    phone = forms.CharField(
        label="Phone number",
        max_length=25,
        help_text="We send a code to the Telegram account that uses this number.",
        widget=phone_widget(),
    )
    email = forms.EmailField(label="Email (optional)", required=False)

    class Meta(UserCreationForm.Meta):
        model = User
        fields = ("username", "phone", "email")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["username"].help_text = "Letters, numbers and . _ - are allowed. Spaces are fine, for example Muri Fredd."

    def clean_username(self):
        # "muri   fredd" becomes "muri fredd".
        username = " ".join((self.cleaned_data.get("username") or "").split())
        check_username(username)
        self.cleaned_data["username"] = username
        parent = getattr(super(), "clean_username", None)
        return parent() if parent else username

    def clean_phone(self):
        return clean_phone_value(self.cleaned_data["phone"])

    def clean_email(self):
        email = (self.cleaned_data.get("email") or "").strip()
        if email and User.objects.filter(email__iexact=email).exists():
            raise forms.ValidationError("This email is already registered.")
        return email


class PhoneForm(BootstrapMixin, forms.Form):
    phone = forms.CharField(label="Phone number", max_length=25, widget=phone_widget())

    def __init__(self, *args, user=None, **kwargs):
        self.user = user
        super().__init__(*args, **kwargs)

    def clean_phone(self):
        return clean_phone_value(self.cleaned_data["phone"], self.user)


class EmailForm(BootstrapMixin, forms.ModelForm):
    email = forms.EmailField(label="Email (optional)", required=False)

    class Meta:
        model = User
        fields = ("email",)

    def clean_email(self):
        email = (self.cleaned_data.get("email") or "").strip()
        if email and User.objects.filter(email__iexact=email).exclude(pk=self.instance.pk).exists():
            raise forms.ValidationError("This email is already registered.")
        return email


class ItemSelect(forms.Select):
    """A select that tags each item with its category, so the page can filter the list."""

    category_by_item = {}

    def create_option(self, name, value, label, selected, index, subindex=None, attrs=None):
        option = super().create_option(name, value, label, selected, index, subindex, attrs)
        category = self.category_by_item.get(str(value))
        if category:
            option["attrs"]["data-category"] = str(category)
        return option


class SubmitPriceForm(BootstrapMixin, forms.Form):
    category = forms.ModelChoiceField(
        queryset=Category.objects.none(), required=False, empty_label="Choose a category"
    )
    item = forms.ModelChoiceField(
        queryset=Item.objects.none(), required=False, empty_label="Choose an item", widget=ItemSelect
    )
    not_listed = forms.BooleanField(required=False, label="My item is not in the list")
    suggested_name = forms.CharField(
        required=False,
        max_length=150,
        label="Name of what you bought",
        widget=forms.TextInput(attrs={"placeholder": "e.g. Fried noodles with egg"}),
    )
    location = forms.ModelChoiceField(
        queryset=Location.objects.none(), required=False, empty_label="Choose a place"
    )
    new_place = forms.BooleanField(required=False, label="My place is not in the list")
    new_place_area = forms.ModelChoiceField(
        queryset=Area.objects.none(), required=False, empty_label="Choose the area", label="Area"
    )
    new_place_name = forms.CharField(
        required=False,
        max_length=150,
        label="Name of the place",
        widget=forms.TextInput(attrs={"placeholder": "e.g. Mom's noodle stall"}),
    )
    new_place_lat = forms.DecimalField(
        required=False, max_digits=9, decimal_places=6, widget=forms.HiddenInput
    )
    new_place_lng = forms.DecimalField(
        required=False, max_digits=9, decimal_places=6, widget=forms.HiddenInput
    )
    price = forms.DecimalField(
        min_value=Decimal("0.01"),
        max_digits=12,
        decimal_places=2,
        widget=forms.TextInput(attrs={"inputmode": "decimal", "placeholder": "e.g. 6000", "autocomplete": "off"}),
    )
    currency = forms.ChoiceField(choices=[("KHR", "៛ Riel"), ("USD", "$ Dollar")], initial="KHR")
    price_date = forms.DateField(
        label="Date you saw this price",
        widget=forms.DateInput(attrs={"type": "date"}, format="%Y-%m-%d"),
    )
    photo = forms.ImageField(
        required=False,
        label="Photo of the receipt or menu (optional)",
        widget=forms.FileInput(attrs={"accept": "image/jpeg,image/png,image/webp"}),
    )
    photo_type = forms.ChoiceField(
        choices=SubmissionPhoto.PhotoType.choices, initial="receipt", required=False, label="Photo shows"
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["category"].queryset = Category.objects.all()
        items = Item.objects.filter(is_active=True).select_related("category", "unit")
        item_field = self.fields["item"]
        item_field.queryset = items
        item_field.label_from_instance = lambda obj: f"{obj.name_en} · {obj.category.name_en} (per {obj.unit.name_en})"
        item_field.widget.category_by_item = {str(item.pk): item.category_id for item in items}
        location_field = self.fields["location"]
        location_field.queryset = Location.objects.filter(is_approved=True).select_related("area")
        location_field.label_from_instance = lambda obj: f"{obj.name} · {obj.area.name}"
        self.fields["new_place_area"].queryset = Area.objects.all()

        today = timezone.localdate()
        date_field = self.fields["price_date"]
        date_field.initial = today
        date_field.widget.attrs.update({
            "max": today.isoformat(),
            "min": (today - timedelta(days=MAX_AGE_DAYS)).isoformat(),
        })

    def clean_price_date(self):
        value = self.cleaned_data["price_date"]
        today = timezone.localdate()
        if value > today:
            raise forms.ValidationError("The date cannot be in the future.")
        if value < today - timedelta(days=MAX_AGE_DAYS):
            raise forms.ValidationError(f"The date cannot be older than {MAX_AGE_DAYS} days.")
        return value

    def clean_photo(self):
        photo = self.cleaned_data.get("photo")
        if not photo:
            return photo
        if photo.size > MAX_PHOTO_BYTES:
            raise forms.ValidationError("The photo must be 5 MB or smaller.")
        if getattr(photo, "content_type", None) not in ALLOWED_PHOTO_TYPES:
            raise forms.ValidationError("Only JPG, PNG, or WebP photos are allowed.")
        return photo

    def _clean_pin(self, name, low, high):
        value = self.cleaned_data.get(name)
        if value is not None and not low <= float(value) <= high:
            raise forms.ValidationError("The pin must be inside the Battambang area.")
        return value

    def clean_new_place_lat(self):
        return self._clean_pin("new_place_lat", *PIN_LAT_RANGE)

    def clean_new_place_lng(self):
        return self._clean_pin("new_place_lng", *PIN_LNG_RANGE)

    def clean(self):
        cleaned = super().clean()

        # What was bought: a listed item, or a typed name that a moderator will review.
        typing = cleaned.get("not_listed")
        item = None if typing else cleaned.get("item")
        target = None
        if item is None and not typing:
            if "item" not in self.errors:
                self.add_error("item", "Choose an item, or tick the box if it is not in the list.")
        else:
            target = clean_target(cleaned.get("category"), item, cleaned.get("suggested_name"))
            for field, message in target[3].items():
                self.add_error(field, message)

        # Where: a listed place, or a new one that a moderator will approve.
        adding_place = cleaned.get("new_place")
        location = None if adding_place else cleaned.get("location")
        place = None
        if location is None and not adding_place:
            if "location" not in self.errors:
                self.add_error("location", "Choose a place, or tick the box if it is not in the list.")
        else:
            place = clean_place(location, cleaned.get("new_place_area"), cleaned.get("new_place_name"))
            for field, message in place[3].items():
                self.add_error(field, message)

        # Map pin: only for a new place, and both coordinates or neither.
        lat, lng = cleaned.get("new_place_lat"), cleaned.get("new_place_lng")
        pin_ok = "new_place_lat" not in self.errors and "new_place_lng" not in self.errors
        if adding_place and pin_ok and (lat is None) != (lng is None):
            self.add_error("new_place_lat", "Drop the pin on the map again.")
        if not adding_place or lat is None or lng is None:
            cleaned["new_place_lat"] = None
            cleaned["new_place_lng"] = None

        # Price
        price, currency = cleaned.get("price"), cleaned.get("currency")
        if price is not None and currency:
            try:
                riel = parse_quoted_price(price, currency)
            except ValueError as error:
                self.add_error("price", str(error))
            else:
                if riel > MAX_PRICE_RIEL:
                    self.add_error("price", f"The price must be between 1 and {MAX_PRICE_RIEL:,} riel.")
                else:
                    cleaned["price_riel"] = riel

        if not self.errors and target and place:
            cleaned["category"], cleaned["item"], cleaned["suggested_name"] = target[:3]
            cleaned["location"], cleaned["new_place_area"], cleaned["new_place_name"] = place[:3]
        return cleaned
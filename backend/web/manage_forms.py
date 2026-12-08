from datetime import timedelta

from django import forms
from django.db.models import Q
from django.utils import timezone

from catalog.models import Item, Location, Unit
from prices.models import PriceSubmission
from prices.serializers import MAX_AGE_DAYS, MAX_PRICE_RIEL


class SubmissionEditForm(forms.ModelForm):
    new_item_name_en = forms.CharField(
        required=False,
        max_length=150,
        label="New item name (English)",
        help_text="Fill this in only if the item does not exist yet.",
    )
    new_item_name_km = forms.CharField(
        required=False, max_length=150, label="New item name (Khmer)"
    )
    new_item_unit = forms.ModelChoiceField(
        queryset=Unit.objects.all(), required=False, label="Unit for the new item"
    )
    decision = forms.ChoiceField(
        required=False,
        label="Decision",
        choices=[
            ("", "Save changes only (keep pending)"),
            ("approve", "Approve"),
            ("reject", "Reject"),
        ],
    )
    confirm_flagged = forms.BooleanField(
        required=False,
        label="I checked this price and it is correct",
        help_text="Needed to approve a price flagged by the automatic checks.",
    )
    reason = forms.CharField(
        required=False,
        label="Reason",
        widget=forms.Textarea(attrs={"rows": 3}),
        help_text="Required when rejecting. The contributor sees this reason.",
    )

    class Meta:
        model = PriceSubmission
        fields = ("category", "item", "location", "price_riel", "price_date")
        widgets = {"price_date": forms.DateInput(attrs={"type": "date"}, format="%Y-%m-%d")}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)

        item_field = self.fields["item"]
        item_field.queryset = Item.objects.filter(is_active=True).select_related(
            "category", "unit"
        )
        item_field.label_from_instance = lambda obj: f"{obj.name_en} · {obj.category.name_en}"

        location_field = self.fields["location"]
        location_field.queryset = Location.objects.filter(
            Q(is_approved=True) | Q(pk=self.instance.location_id)
        ).select_related("area")
        location_field.label_from_instance = lambda obj: (
            f"{obj.name} · {obj.area.name}"
            + ("" if obj.is_approved else " (new, not approved)")
        )

        for field in self.fields.values():
            widget = field.widget
            if isinstance(widget, forms.CheckboxInput):
                widget.attrs["class"] = "form-check-input"
            elif isinstance(widget, forms.Select):
                widget.attrs["class"] = "form-select"
            else:
                widget.attrs["class"] = "form-control"

    def clean_price_riel(self):
        value = self.cleaned_data["price_riel"]
        if "price_riel" in self.changed_data and not 1 <= value <= MAX_PRICE_RIEL:
            raise forms.ValidationError(
                f"The price must be between 1 and {MAX_PRICE_RIEL:,} riel."
            )
        return value

    def clean_price_date(self):
        value = self.cleaned_data["price_date"]
        today = timezone.localdate()
        if (
            "price_date" in self.changed_data
            and not today - timedelta(days=MAX_AGE_DAYS) <= value <= today
        ):
            raise forms.ValidationError(
                f"The date must be within the last {MAX_AGE_DAYS} days."
            )
        return value

    def clean(self):
        cleaned = super().clean()
        item = cleaned.get("item")
        category = cleaned.get("category")
        new_name = " ".join((cleaned.get("new_item_name_en") or "").split())
        decision = cleaned.get("decision")

        if item and new_name:
            self.add_error(
                "new_item_name_en",
                "Choose an existing item or create a new one, not both.",
            )
        elif new_name:
            if not cleaned.get("new_item_unit"):
                self.add_error("new_item_unit", "Choose the unit for the new item.")
            if not category:
                self.add_error("category", "Choose the category for the new item.")

        if not item and not new_name and decision == "approve":
            self.add_error(
                "item",
                "Choose an item, or fill in the new item fields, before approving.",
            )

        if decision == "reject" and not (cleaned.get("reason") or "").strip():
            self.add_error("reason", "Write a reason so the contributor knows why.")
        return cleaned
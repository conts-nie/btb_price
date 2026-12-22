from datetime import timedelta

from django import forms
from django.contrib import admin, messages
from django.contrib.admin import helpers
from django.db.models import Count, Q
from django.template.response import TemplateResponse
from django.urls import reverse
from django.utils import timezone
from django.utils.html import format_html, format_html_join
from django.utils.safestring import mark_safe

from catalog.models import Item, Location, Unit

from .freshness import calculate_freshness
from .models import ModerationReview, PriceConfirmation, PriceSubmission, SubmissionPhoto
from .quality import evaluate_flags
from .serializers import MAX_AGE_DAYS, MAX_DESCRIPTION_LENGTH, MAX_PRICE_RIEL
from .services import (
    AlreadyReviewed, Flagged, ItemRequired, PlaceNotApproved, clean_description, review_submission,
)
from .stats import approved_prices, fair_price, summarize

admin.site.site_header = "Battambang Price Guide · Moderation"
admin.site.site_title = "Price Guide admin"
admin.site.index_title = "Review prices and manage data"

Status = PriceSubmission.Status
STATUS_COLORS = {"pending": "#b58900", "approved": "#2e9e5b", "rejected": "#d64533"}
PRICE_STATUS_COLORS = {
    "pending": "#b58900",
    "current": "#2e9e5b",
    "outdated": "#6c757d",
    "rejected": "#d64533",
}
FRESHNESS_COLORS = {
    "recently_verified": "#2e9e5b",
    "getting_old": "#b58900",
    "needs_rechecking": "#d97706",
    "possibly_outdated": "#d64533",
}
FAIR_TEXT = {
    "cheap": "Cheaper than usual",
    "normal": "Normal price",
    "overpriced": "Above the usual range",
    "unknown": "Not enough approved prices to judge",
}


class PhotoInline(admin.TabularInline):
    model = SubmissionPhoto
    extra = 1
    fields = ("image", "photo_type")


class StatusFilter(admin.SimpleListFilter):
    """Opens on Pending, because that is what a moderator needs first."""

    title = "status"
    parameter_name = "status"

    def lookups(self, request, model_admin):
        return [*Status.choices, ("all", "All")]

    def queryset(self, request, queryset):
        value = self.value()
        if value in (None, ""):
            return queryset.filter(status=Status.PENDING)
        if value == "all":
            return queryset
        return queryset.filter(status=value)

    def choices(self, changelist):
        current = self.value() or "pending"
        for value, label in self.lookup_choices:
            yield {
                "selected": current == value,
                "query_string": changelist.get_query_string({self.parameter_name: value}),
                "display": label,
            }


class NeedsFilter(admin.SimpleListFilter):
    title = "needs attention"
    parameter_name = "needs"

    def lookups(self, request, model_admin):
        return [
            ("item", "New item suggested"),
            ("place", "New place added"),
            ("flagged", "Flagged by automatic checks"),
        ]

    def queryset(self, request, queryset):
        if self.value() == "item":
            return queryset.filter(item__isnull=True)
        if self.value() == "place":
            return queryset.filter(location__is_approved=False)
        if self.value() == "flagged":
            return queryset.filter(Q(is_outlier=True) | Q(is_duplicate=True))
        return queryset


class ReviewForm(forms.ModelForm):
    new_item_name_en = forms.CharField(
        required=False, max_length=150, label="New item name (English)",
        help_text="Fill this in only if the item does not exist yet. It is created when you save.",
    )
    new_item_name_km = forms.CharField(required=False, max_length=150, label="New item name (Khmer)")
    new_item_unit = forms.ModelChoiceField(
        queryset=Unit.objects.all(), required=False, label="Unit for the new item"
    )
    decision = forms.ChoiceField(required=False, label="Decision")
    confirm_flagged = forms.BooleanField(
        required=False,
        label="I checked this price and it is correct",
        help_text="Only needed to approve a price flagged by the automatic checks.",
    )
    reason = forms.CharField(
        required=False,
        widget=forms.Textarea(attrs={"rows": 3}),
        help_text="Required when rejecting. The contributor sees this reason.",
    )

    class Meta:
        model = PriceSubmission
        fields = ("category", "item", "location", "price_riel", "price_date", "description")
        widgets = {
            "description": forms.Textarea(attrs={"rows": 3, "maxlength": MAX_DESCRIPTION_LENGTH}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.adding = not self.instance.pk
        if "item" in self.fields:
            item_field = self.fields["item"]
            item_field.queryset = Item.objects.filter(is_active=True).select_related("category", "unit")
            item_field.label_from_instance = lambda obj: f"{obj.name_en} · {obj.category.name_en}"
        if "location" in self.fields:
            location_field = self.fields["location"]
            location_field.queryset = Location.objects.filter(
                Q(is_approved=True) | Q(pk=self.instance.location_id)
            ).select_related("area")
            location_field.label_from_instance = lambda obj: (
                f"{obj.name} · {obj.area.name}" + ("" if obj.is_approved else " (new, not approved)")
            )
        choices = [("", "Leave pending")]
        if self.adding:
            choices.append(("approve", "Approve now"))
            self.fields["decision"].initial = "approve"
        else:
            choices += [("approve", "Approve"), ("reject", "Reject")]
        self.fields["decision"].choices = choices

    def clean_price_riel(self):
        value = self.cleaned_data["price_riel"]
        if "price_riel" in self.changed_data and not 1 <= value <= MAX_PRICE_RIEL:
            raise forms.ValidationError(f"The price must be between 1 and {MAX_PRICE_RIEL:,} riel.")
        return value

    def clean_price_date(self):
        value = self.cleaned_data["price_date"]
        today = timezone.localdate()
        if "price_date" in self.changed_data and not today - timedelta(days=MAX_AGE_DAYS) <= value <= today:
            raise forms.ValidationError(f"The date must be within the last {MAX_AGE_DAYS} days.")
        return value

    def clean_description(self):
        cleaned = clean_description(self.cleaned_data.get("description", ""))
        if len(cleaned) > MAX_DESCRIPTION_LENGTH:
            raise forms.ValidationError(
                f"Description must be {MAX_DESCRIPTION_LENGTH} characters or fewer."
            )
        return cleaned

    def clean(self):
        cleaned = super().clean()
        item = cleaned.get("item")
        category = cleaned.get("category")
        new_name = " ".join((cleaned.get("new_item_name_en") or "").split())
        decision = cleaned.get("decision")

        if item and new_name:
            self.add_error("new_item_name_en", "Choose an existing item or create a new one, not both.")
        elif new_name:
            if not cleaned.get("new_item_unit"):
                self.add_error("new_item_unit", "Choose the unit for the new item.")
            if not category:
                self.add_error("category", "Choose the category for the new item.")

        if not item and not new_name:
            if self.adding:
                self.add_error("item", "Choose an item, or fill in the new item fields.")
            elif decision == "approve":
                self.add_error("item", "Choose an item, or fill in the new item fields, before approving.")

        if decision == "reject" and not (cleaned.get("reason") or "").strip():
            self.add_error("reason", "Write a reason so the contributor knows why.")
        return cleaned


@admin.register(PriceSubmission)
class PriceSubmissionAdmin(admin.ModelAdmin):
    form = ReviewForm
    inlines = [PhotoInline]
    actions = ["approve_selected", "reject_selected"]
    ordering = ("created_at",)
    list_per_page = 25
    list_select_related = ("item", "location", "user", "verified_by")
    list_display = (
        "what", "price", "place", "price_date", "source", "user",
        "checks", "photo_count", "status_badge", "price_status_badge", "freshness_badge",
    )
    list_filter = (
        StatusFilter, NeedsFilter, "price_status", "source", "is_outlier", "is_duplicate",
        "is_hidden_by_owner", "location__area",
    )
    search_fields = ("item__name_en", "suggested_name", "description", "location__name", "user__username")

    # ----- queue columns -----
    def get_queryset(self, request):
        return super().get_queryset(request).annotate(photo_total=Count("photos", distinct=True))

    @admin.display(description="Item", ordering="item__name_en")
    def what(self, obj):
        if obj.item_id:
            return obj.item.name_en
        return format_html("<em>New: {}</em>", obj.suggested_name)

    @admin.display(description="Place", ordering="location__name")
    def place(self, obj):
        if obj.location.is_approved:
            return obj.location.name
        return format_html("{} <em>(new)</em>", obj.location.name)

    @admin.display(description="Price", ordering="price_riel")
    def price(self, obj):
        return f"{obj.price_riel:,}៛"

    @admin.display(description="Checks", ordering="is_outlier")
    def checks(self, obj):
        labels = []
        if obj.is_outlier:
            labels.append("Outlier")
        if obj.is_duplicate:
            labels.append("Duplicate")
        if obj.is_hidden_by_owner:
            labels.append("Hidden by user")
        if not labels:
            return "OK"
        return format_html('<b style="color:#d64533">{}</b>', ", ".join(labels))

    @admin.display(description="Photos", ordering="photo_total")
    def photo_count(self, obj):
        return obj.photo_total

    @admin.display(description="Status", ordering="status")
    def status_badge(self, obj):
        return format_html(
            '<b style="color:{}">{}</b>', STATUS_COLORS.get(obj.status, "#555"), obj.get_status_display()
        )

    @admin.display(description="History status", ordering="price_status")
    def price_status_badge(self, obj):
        return format_html(
            '<b style="color:{}">{}</b>',
            PRICE_STATUS_COLORS.get(obj.price_status, "#555"),
            obj.get_price_status_display(),
        )

    @admin.display(description="Freshness")
    def freshness_badge(self, obj):
        if obj.status != Status.APPROVED:
            return "—"
        info = calculate_freshness(obj.verified_at or obj.created_at)
        if not info["status"]:
            return "—"
        return format_html(
            '<span style="color:{}">{} ({}d)</span>',
            FRESHNESS_COLORS.get(info["status"], "#555"),
            info["label"],
            info["days_since_verified"],
        )

    # ----- the review page -----
    @admin.display(description="Photos")
    def photos_preview(self, obj):
        photos = list(obj.photos.all())
        if not photos:
            return "No photo attached."
        return format_html_join(
            "",
            '<a href="{0}" target="_blank"><img src="{0}" '
            'style="max-height:220px;max-width:320px;margin:0 8px 8px 0;border-radius:8px"></a>',
            ((photo.image.url,) for photo in photos),
        )

    @admin.display(description="About this place")
    def place_note(self, obj):
        location = obj.location
        status = (
            "Approved place."
            if location.is_approved
            else "Added by a user and not approved yet. It is approved together with this price."
        )
        links = [format_html(
            '<a href="{}">Edit this place</a>',
            reverse("admin:catalog_location_change", args=[location.pk]),
        )]
        if location.directions_url:
            links.append(format_html(
                '<a href="{}" target="_blank" rel="noopener">Open in Google Maps</a>', location.directions_url
            ))
        return format_html("{}<br>{}", status, format_html_join(" · ", "{}", ((link,) for link in links)))

    @admin.display(description="Compared with approved prices")
    def price_context(self, obj):
        if not obj.item_id:
            return "No item yet, so there is nothing to compare with. Choose or create the item first."
        prices = approved_prices(obj.item_id, area_id=obj.location.area_id)
        summary = summarize(prices)
        if not summary["count"]:
            return "No approved prices yet for this item in this area."
        verdict = fair_price(list(prices.values_list("price_riel", flat=True)), obj.price_riel)
        return format_html(
            "Average {}៛ · median {}៛ · lowest {}៛ · highest {}៛, based on {} approved report(s) "
            "in this area.<br><strong>This price: {}</strong>",
            f"{summary['average']:,}", f"{summary['median']:,}", f"{summary['min']:,}",
            f"{summary['max']:,}", summary["count"], FAIR_TEXT[verdict["label"]],
        )

    @admin.display(description="Automatic checks")
    def flag_report(self, obj):
        if obj.flag_note:
            return format_html('<strong style="color:#d64533">Flagged.</strong> {}', obj.flag_note)
        return "No problems found."

    @admin.display(description="Review history")
    def review_history(self, obj):
        reviews = list(obj.reviews.select_related("reviewer"))
        if not reviews:
            return "Not reviewed yet."
        return format_html_join(
            mark_safe("<br>"),
            "{} by {} on {}{}",
            (
                (
                    review.get_decision_display(),
                    review.reviewer.username,
                    timezone.localtime(review.reviewed_at).strftime("%d %b %Y %H:%M"),
                    f": {review.reason}" if review.reason else "",
                )
                for review in reviews
            ),
        )

    def get_readonly_fields(self, request, obj=None):
        if obj is None:
            return ()
        fields = [
            "user", "source", "created_at", "status_badge", "price_status_badge",
            "verified_by", "verified_at", "freshness_badge", "suggested_name", "place_note",
            "photos_preview", "price_context", "flag_report", "review_history",
        ]
        if obj.status != Status.PENDING:
            fields += ["category", "item", "location", "price_riel", "price_date", "description"]
        return fields

    def get_fieldsets(self, request, obj=None):
        if obj is None:
            return [(None, {"fields": (
                "category", "item", "new_item_name_en", "new_item_name_km", "new_item_unit",
                "location", "price_riel", "price_date", "description", "decision", "confirm_flagged", "reason",
            )})]
        who = ("Submission", {
            "fields": (
                "user", "source", "created_at", "status_badge", "price_status_badge",
                "verified_by", "verified_at", "freshness_badge",
            )
        })
        evidence = ("Evidence", {"fields": ("photos_preview", "description", "price_context", "flag_report")})
        history = ("Review history", {"fields": ("review_history",)})
        if obj.status == Status.PENDING:
            return [
                who,
                ("What was bought", {
                    "fields": ("category", "item", "suggested_name",
                               "new_item_name_en", "new_item_name_km", "new_item_unit"),
                    "description": "Choose the item if it exists. Otherwise fill in the new item "
                                   "fields and it is created when you save.",
                }),
                ("Place", {"fields": ("location", "place_note")}),
                evidence,
                ("Price (fix a typo here before you decide)", {"fields": ("price_riel", "price_date")}),
                ("Decision", {"fields": ("decision", "confirm_flagged", "reason")}),
                history,
            ]
        return [
            who,
            ("What was bought", {"fields": ("category", "item", "suggested_name")}),
            ("Place", {"fields": ("location", "place_note")}),
            ("Price", {"fields": ("price_riel", "price_date")}),
            evidence,
            history,
        ]

    def get_inline_instances(self, request, obj=None):
        # Photos can be attached when adding a team price, and are read-only afterwards.
        return super().get_inline_instances(request, obj) if obj is None else []

    def has_delete_permission(self, request, obj=None):
        if obj is not None and obj.status == Status.APPROVED:
            return False
        return super().has_delete_permission(request, obj)

    def delete_queryset(self, request, queryset):
        approved_count = queryset.filter(status=Status.APPROVED).count()
        deletable = queryset.exclude(status=Status.APPROVED)
        deleted_count = deletable.count()
        if deleted_count:
            deletable.delete()
        if approved_count:
            self.message_user(
                request,
                f"Skipped {approved_count} approved historical price record(s); approved prices are preserved.",
                messages.WARNING,
            )

    # ----- decisions -----
    def save_model(self, request, obj, form, change):
        data = form.cleaned_data
        decision = data.get("decision")
        reason = (data.get("reason") or "").strip()
        new_name = " ".join((data.get("new_item_name_en") or "").split())

        if not change:
            obj.user = request.user
            obj.source = PriceSubmission.Source.TEAM
            obj.status = Status.PENDING

        if new_name and not obj.item_id:
            item = Item.objects.filter(category=obj.category, name_en__iexact=new_name).first()
            if item is None:
                item = Item.objects.create(
                    category=obj.category,
                    unit=data["new_item_unit"],
                    name_en=new_name,
                    name_km=(data.get("new_item_name_km") or "").strip(),
                )
                self.message_user(request, f'New item "{item.name_en}" created.', messages.SUCCESS)
            obj.item = item

        place_was_new = obj.location_id and not obj.location.is_approved
        super().save_model(request, obj, form, change)
        evaluate_flags(obj)  # the price or item may just have been fixed, so check again

        if decision in ("approve", "reject"):
            if not change and not reason:
                reason = "Entered by the team."
            status = Status.APPROVED if decision == "approve" else Status.REJECTED
            try:
                review_submission(
                    obj.pk, request.user, status, reason,
                    approve_place=True, confirm_flagged=bool(data.get("confirm_flagged")),
                )
            except AlreadyReviewed as error:
                self.message_user(request, f"This price was already {error.status}.", messages.WARNING)
            except ItemRequired:
                self.message_user(request, "Choose an item before approving.", messages.ERROR)
            except Flagged as error:
                self.message_user(
                    request,
                    f"Not approved yet: the automatic checks flagged this price. {error.note} "
                    "Tick 'I checked this price and it is correct' and save again to approve it.",
                    messages.WARNING,
                )
            else:
                self.message_user(request, f"Price {status}.", messages.SUCCESS)
                if place_was_new and status == Status.APPROVED:
                    self.message_user(request, "The new place was approved too.", messages.SUCCESS)

    def _bulk_review(self, request, queryset, status, reason=""):
        done = already = needs_item = needs_place = flagged = 0
        for pk in list(queryset.values_list("pk", flat=True)):
            try:
                review_submission(pk, request.user, status, reason)
            except AlreadyReviewed:
                already += 1
            except ItemRequired:
                needs_item += 1
            except PlaceNotApproved:
                needs_place += 1
            except Flagged:
                flagged += 1
            else:
                done += 1
        self.message_user(request, f"{done} price(s) {status}.", messages.SUCCESS)
        if already:
            self.message_user(
                request, f"{already} skipped because they were already reviewed.", messages.WARNING
            )
        if needs_item:
            self.message_user(
                request,
                f"{needs_item} skipped because they have no item yet (open each one and choose or create the item).",
                messages.WARNING,
            )
        if needs_place:
            self.message_user(
                request,
                f"{needs_place} skipped because the place is new and not approved yet "
                "(open the price to approve both together).",
                messages.WARNING,
            )
        if flagged:
            self.message_user(
                request,
                f"{flagged} skipped because the automatic checks flagged them "
                "(open each one and confirm it is correct).",
                messages.WARNING,
            )

    @admin.action(description="Approve selected prices")
    def approve_selected(self, request, queryset):
        self._bulk_review(request, queryset, Status.APPROVED)

    @admin.action(description="Reject selected prices (asks for a reason)")
    def reject_selected(self, request, queryset):
        reason = request.POST.get("reason", "").strip()
        if "apply" in request.POST:
            if reason:
                self._bulk_review(request, queryset, Status.REJECTED, reason)
                return None
            self.message_user(request, "Write a reason so the contributor knows why.", messages.ERROR)
        context = {
            **self.admin_site.each_context(request),
            "title": "Reject prices",
            "queryset": queryset,
            "opts": self.model._meta,
            "action_checkbox_name": helpers.ACTION_CHECKBOX_NAME,
            "reason": reason,
        }
        return TemplateResponse(request, "admin/prices/reject_reason.html", context)


@admin.register(ModerationReview)
class ModerationReviewAdmin(admin.ModelAdmin):
    """A read-only record, so the history cannot be forged."""

    list_display = ("submission", "decision", "reviewer", "reviewed_at", "reason")
    list_filter = ("decision",)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(PriceConfirmation)
class PriceConfirmationAdmin(admin.ModelAdmin):
    """Read-only visitor confirmation activity."""

    list_display = ("submission", "user", "confirmed_at")
    list_filter = ("confirmed_at",)
    search_fields = ("user__username", "submission__item__name_en", "submission__location__name")
    readonly_fields = ("submission", "user", "confirmed_at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
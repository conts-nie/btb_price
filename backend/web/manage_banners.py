from django import forms
from django.contrib import messages
from django.db import transaction
from django.db.models import Max
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.http import require_POST

from prices.serializers import ALLOWED_PHOTO_TYPES, MAX_PHOTO_BYTES

from .forms import BootstrapMixin
from .manage_views import moderator_required
from .models import Banner

TEMPLATE = "web/manage/banners.html"


class BannerForm(BootstrapMixin, forms.ModelForm):
    class Meta:
        model = Banner
        fields = ("title", "subtitle", "image", "link_url", "button_text", "is_active")
        labels = {
            "title": "Title",
            "subtitle": "Subtitle (optional)",
            "image": "Image",
            "link_url": "Link (optional)",
            "button_text": "Button text (optional)",
            "is_active": "Show this banner on the homepage",
        }
        widgets = {
            "image": forms.FileInput(attrs={"accept": "image/jpeg,image/png,image/webp"}),
            "link_url": forms.TextInput(attrs={"placeholder": "/browse/  or  https://..."}),
            "button_text": forms.TextInput(attrs={"placeholder": "Learn more"}),
        }

    def clean_image(self):
        image = self.cleaned_data.get("image")
        if image and "image" in self.changed_data:
            if image.size > MAX_PHOTO_BYTES:
                raise forms.ValidationError("The image must be 5 MB or smaller.")
            if getattr(image, "content_type", None) not in ALLOWED_PHOTO_TYPES:
                raise forms.ValidationError("Only JPG, PNG, or WebP images are allowed.")
        return image

    def clean_link_url(self):
        url = (self.cleaned_data.get("link_url") or "").strip()
        if not url:
            return ""
        on_site = url.startswith("/") and not url.startswith("//")
        if not (on_site or url.startswith(("https://", "http://"))):
            raise forms.ValidationError(
                "Start the link with / for a page on this site, or with https:// for another site."
            )
        return url


def _context(**extra):
    context = {
        "banners": Banner.objects.all(),
        "form": BannerForm(),
        "edit_form": None,
        "edit_banner": None,
        "show_add_modal": False,
    }
    context.update(extra)
    return context


@moderator_required
def banner_list(request):
    context = _context(show_add_modal=request.GET.get("add") == "1")
    edit_id = request.GET.get("edit", "")
    if edit_id.isdigit():
        banner = Banner.objects.filter(pk=int(edit_id)).first()
        if banner:
            context["edit_banner"] = banner
            context["edit_form"] = BannerForm(instance=banner)
    return render(request, TEMPLATE, context)


@moderator_required
def banner_add(request):
    if request.method != "POST":
        return redirect(f"{reverse('manage_banners')}?add=1")

    form = BannerForm(request.POST, request.FILES)
    if form.is_valid():
        banner = form.save(commit=False)
        top = Banner.objects.aggregate(top=Max("sort_order"))["top"]
        banner.sort_order = 0 if top is None else top + 1
        banner.save()
        messages.success(request, f'Banner "{banner.title}" added.')
        return redirect("manage_banners")
    return render(request, TEMPLATE, _context(form=form, show_add_modal=True))


@moderator_required
def banner_edit(request, pk):
    banner = get_object_or_404(Banner, pk=pk)
    if request.method != "POST":
        return redirect(f"{reverse('manage_banners')}?edit={banner.pk}")

    old_image = banner.image.name
    form = BannerForm(request.POST, request.FILES, instance=banner)
    if form.is_valid():
        banner = form.save()
        if old_image and old_image != banner.image.name:
            banner.image.storage.delete(old_image)
        messages.success(request, f'Banner "{banner.title}" updated.')
        return redirect("manage_banners")

    fresh = Banner.objects.get(pk=pk)
    return render(request, TEMPLATE, _context(edit_banner=fresh, edit_form=form))


@moderator_required
@require_POST
def banner_toggle(request, pk):
    banner = get_object_or_404(Banner, pk=pk)
    banner.is_active = not banner.is_active
    banner.save(update_fields=["is_active"])
    state = "shown on the homepage" if banner.is_active else "hidden"
    messages.success(request, f'Banner "{banner.title}" is now {state}.')
    return redirect("manage_banners")


@moderator_required
@require_POST
def banner_move(request, pk, direction):
    banners = list(Banner.objects.all())
    ids = [banner.pk for banner in banners]
    if pk in ids and direction in ("up", "down"):
        i = ids.index(pk)
        j = i - 1 if direction == "up" else i + 1
        if 0 <= j < len(banners):
            banners[i], banners[j] = banners[j], banners[i]
        with transaction.atomic():
            for order, banner in enumerate(banners):
                if banner.sort_order != order:
                    banner.sort_order = order
                    banner.save(update_fields=["sort_order"])
    return redirect("manage_banners")


@moderator_required
@require_POST
def banner_delete(request, pk):
    banner = get_object_or_404(Banner, pk=pk)
    title = banner.title
    banner.image.delete(save=False)
    banner.delete()
    messages.success(request, f'Banner "{title}" deleted.')
    return redirect("manage_banners")
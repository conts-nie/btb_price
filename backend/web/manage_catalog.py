from collections import Counter
from urllib.parse import urlencode

from django import forms
from django.contrib import messages
from django.contrib.admin.utils import NestedObjects
from django.core.paginator import Paginator
from django.db import models
from django.db.models import Q
from django.forms import modelform_factory
from django.http import Http404
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils.translation import gettext as _
from django.utils.translation import gettext_lazy as _lazy
from django.views.decorators.http import require_POST

from catalog.models import Area, Category, Item, Location, Unit

from .forms import BootstrapMixin
from .manage_views import moderator_required

PAGE_SIZE = 25

KINDS = {
    "items": {
        "model": Item,
        "title": _lazy("Items"),
        "singular": _lazy("item"),
        "search": ["name_en", "name_km"],
        "columns": [
            (_lazy("Name"), "name_en"),
            (_lazy("Khmer"), "name_km"),
            (_lazy("Category"), "category"),
            (_lazy("Unit"), "unit"),
            (_lazy("Active"), "is_active"),
        ],
        "order": ["name_en"],
        "select": ["category", "unit"],
        "filters": [("inactive", _lazy("Inactive"), Q(is_active=False))],
    },
    "categories": {
        "model": Category,
        "title": _lazy("Categories"),
        "singular": _lazy("category"),
        "search": ["name_en", "name_km"],
        "columns": [(_lazy("Name"), "name_en"), (_lazy("Khmer"), "name_km")],
        "order": ["name_en"],
    },
    "locations": {
        "model": Location,
        "title": _lazy("Locations"),
        "singular": _lazy("location"),
        "search": ["name"],
        "columns": [
            (_lazy("Name"), "name"),
            (_lazy("Area"), "area"),
            (_lazy("Approved"), "is_approved"),
            (_lazy("Directions link"), "directions_url"),
        ],
        "order": ["name"],
        "select": ["area"],
        "filters": [("new", _lazy("Not approved"), Q(is_approved=False))],
    },
    "areas": {
        "model": Area,
        "title": _lazy("Areas"),
        "singular": _lazy("area"),
        "search": ["name"],
        "columns": [(_lazy("Name"), "name")],
        "order": ["name"],
    },
    "units": {
        "model": Unit,
        "title": _lazy("Units"),
        "singular": _lazy("unit"),
        "search": ["name_en"],
        "columns": [(_lazy("Name"), "name_en")],
        "order": ["name_en"],
    },
}


class CatalogForm(BootstrapMixin, forms.ModelForm):
    """Base for the generated forms; BootstrapMixin gives every field the Bootstrap look."""


def _config(kind):
    config = KINDS.get(kind)
    if config is None:
        raise Http404("Unknown catalog section.")
    return config


def _form_class(model):
    return modelform_factory(model, form=CatalogForm, fields="__all__")


def _cell(obj, attr):
    value = getattr(obj, attr, "")
    if isinstance(value, bool):
        return {"is_bool": True, "value": value}
    if value is None:
        value = ""
    return {"is_bool": False, "value": str(value)}


def _impact(obj):
    """What stops this record from being deleted, and what would be deleted with it."""
    collector = NestedObjects(using="default")
    collector.collect([obj])
    protected = Counter(str(item._meta.verbose_name_plural) for item in collector.protected)
    cascade = Counter()
    for objs in collector.model_objs.values():
        for other in objs:
            if other != obj:
                cascade[str(other._meta.verbose_name_plural)] += 1
    return {
        "protected": sorted(protected.items()),
        "cascade": sorted(cascade.items()),
    }


def _list_context(request, kind):
    config = _config(kind)
    model = config["model"]
    filters = config.get("filters", [])

    current = request.GET.get("filter", "all")
    if current not in {key for key, _label, _cond in filters}:
        current = "all"
    search = request.GET.get("q", "").strip()

    queryset = model.objects.all()
    if config.get("select"):
        queryset = queryset.select_related(*config["select"])
    for key, _label, condition in filters:
        if key == current:
            queryset = queryset.filter(condition)
    if search:
        query = Q()
        for field in config["search"]:
            query |= Q(**{f"{field}__icontains": search})
        queryset = queryset.filter(query)
    queryset = queryset.order_by(*config["order"])

    tabs = [{"key": "all", "label": _("All"), "count": model.objects.count()}]
    for key, label, condition in filters:
        tabs.append({"key": key, "label": label, "count": model.objects.filter(condition).count()})

    params = {}
    if current != "all":
        params["filter"] = current
    if search:
        params["q"] = search

    page = Paginator(queryset, PAGE_SIZE).get_page(request.GET.get("page"))
    rows = [
        {"obj": obj, "cells": [_cell(obj, attr) for _, attr in config["columns"]]}
        for obj in page
    ]
    return {
        "kind": kind,
        "config": config,
        "headers": [label for label, _ in config["columns"]],
        "rows": rows,
        "page": page,
        "tabs": tabs,
        "current": current,
        "search": search,
        "base_query": urlencode(params),
        "form": _form_class(model)(),
        "show_add_modal": False,
        "edit_form": None,
        "edit_obj": None,
        "delete_obj": None,
        "impact": None,
    }


@moderator_required
def catalog_list(request, kind):
    context = _list_context(request, kind)
    model = context["config"]["model"]
    context["show_add_modal"] = request.GET.get("add") == "1"

    edit_id = request.GET.get("edit", "")
    delete_id = request.GET.get("delete", "")
    if edit_id.isdigit():
        obj = model.objects.filter(pk=int(edit_id)).first()
        if obj:
            context["edit_obj"] = obj
            context["edit_form"] = _form_class(model)(instance=obj)
    elif delete_id.isdigit():
        obj = model.objects.filter(pk=int(delete_id)).first()
        if obj:
            context["delete_obj"] = obj
            context["impact"] = _impact(obj)
    return render(request, "web/manage/catalog_list.html", context)


@moderator_required
def catalog_add(request, kind):
    config = _config(kind)
    if request.method != "POST":
        return redirect(f"{reverse('manage_catalog', args=[kind])}?add=1")

    form = _form_class(config["model"])(request.POST, request.FILES)
    if form.is_valid():
        obj = form.save()
        messages.success(request, f'{config["singular"].capitalize()} "{obj}" added.')
        return redirect("manage_catalog", kind=kind)

    context = _list_context(request, kind)
    context["form"] = form
    context["show_add_modal"] = True
    return render(request, "web/manage/catalog_list.html", context)


@moderator_required
def catalog_edit(request, kind, pk):
    config = _config(kind)
    model = config["model"]
    obj = get_object_or_404(model, pk=pk)
    if request.method != "POST":
        return redirect(f"{reverse('manage_catalog', args=[kind])}?edit={obj.pk}")

    form = _form_class(model)(request.POST, request.FILES, instance=obj)
    if form.is_valid():
        obj = form.save()
        messages.success(request, f'{config["singular"].capitalize()} "{obj}" updated.')
        return redirect("manage_catalog", kind=kind)

    context = _list_context(request, kind)
    context["edit_obj"] = model.objects.get(pk=pk)  # the saved record, not the unsaved edits
    context["edit_form"] = form
    return render(request, "web/manage/catalog_list.html", context)


@moderator_required
@require_POST
def catalog_delete(request, kind, pk):
    config = _config(kind)
    obj = get_object_or_404(config["model"], pk=pk)
    label = str(obj)

    if _impact(obj)["protected"]:
        messages.error(request, f'"{label}" cannot be deleted because other records still use it.')
        return redirect("manage_catalog", kind=kind)

    try:
        obj.delete()
    except (models.ProtectedError, models.RestrictedError):
        messages.error(request, f'"{label}" cannot be deleted because other records still use it.')
    else:
        messages.success(request, f'{config["singular"].capitalize()} "{label}" deleted.')
    return redirect("manage_catalog", kind=kind)
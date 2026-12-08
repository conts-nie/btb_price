from urllib.parse import urlencode

from django.contrib import messages
from django.contrib.auth import get_user_model, update_session_auth_hash
from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.http import require_POST

from prices.models import PriceSubmission

from .manage_user_forms import UserAddForm, UserEditForm
from .manage_views import moderator_required

User = get_user_model()
Status = PriceSubmission.Status
USER_FILTERS = {"all", "verified", "unverified", "moderators"}
PAGE_SIZE = 20


def _can_edit(requester, person):
    """A moderator who is not a superuser cannot touch another moderator."""
    return requester.is_superuser or not person.is_moderator or person.pk == requester.pk


def _list_context(request):
    current = request.GET.get("filter", "all")
    if current not in USER_FILTERS:
        current = "all"
    search = request.GET.get("q", "").strip()

    users = User.objects.annotate(
        submission_total=Count("submissions", distinct=True),
        approved_total=Count(
            "submissions",
            filter=Q(submissions__status=Status.APPROVED),
            distinct=True,
        ),
    ).order_by("-date_joined")

    if current == "verified":
        users = users.filter(phone_verified=True)
    elif current == "unverified":
        users = users.filter(phone_verified=False)
    elif current == "moderators":
        users = users.filter(Q(is_superuser=True) | Q(role="admin"))

    if search:
        users = users.filter(
            Q(username__icontains=search)
            | Q(phone__icontains=search)
            | Q(email__icontains=search)
        )

    counts = {
        "all": User.objects.count(),
        "verified": User.objects.filter(phone_verified=True).count(),
        "unverified": User.objects.filter(phone_verified=False).count(),
        "moderators": User.objects.filter(Q(is_superuser=True) | Q(role="admin")).count(),
    }

    params = {}
    if current != "all":
        params["filter"] = current
    if search:
        params["q"] = search

    page = Paginator(users, PAGE_SIZE).get_page(request.GET.get("page"))
    return {
        "page": page,
        "counts": counts,
        "current": current,
        "search": search,
        "base_query": urlencode(params),
    }


@moderator_required
def user_list(request):
    context = _list_context(request)
    context["form"] = UserAddForm(requester=request.user)
    context["show_add_modal"] = request.GET.get("add") == "1"
    return render(request, "web/manage/users.html", context)


@moderator_required
def user_add(request):
    if request.method != "POST":
        return redirect(f"{reverse('manage_users')}?add=1")

    form = UserAddForm(request.POST, requester=request.user)
    if form.is_valid():
        person = form.save()
        messages.success(request, f"User {person.username} created.")
        return redirect("manage_user_detail", pk=person.pk)

    context = _list_context(request)
    context["form"] = form
    context["show_add_modal"] = True
    return render(request, "web/manage/users.html", context)


def _detail_context(request, person):
    submissions = PriceSubmission.objects.filter(user=person)
    stats = {
        "total": submissions.count(),
        "approved": submissions.filter(status=Status.APPROVED).count(),
        "pending": submissions.filter(status=Status.PENDING).count(),
        "rejected": submissions.filter(status=Status.REJECTED).count(),
    }
    recent = submissions.select_related("item", "location").order_by("-created_at")[:10]
    can_edit = _can_edit(request.user, person)
    can_toggle = (
        can_edit and person.pk != request.user.pk and not person.is_superuser
    )
    return {
        "person": person,
        "stats": stats,
        "recent": recent,
        "can_edit": can_edit,
        "can_toggle": can_toggle,
        "show_edit_modal": False,
    }


@moderator_required
def user_detail(request, pk):
    person = get_object_or_404(User, pk=pk)
    context = _detail_context(request, person)
    context["form"] = (
        UserEditForm(instance=person, requester=request.user)
        if context["can_edit"]
        else None
    )
    return render(request, "web/manage/user_detail.html", context)


@moderator_required
def user_edit(request, pk):
    person = get_object_or_404(User, pk=pk)
    if request.method != "POST":
        return redirect("manage_user_detail", pk=person.pk)
    if not _can_edit(request.user, person):
        messages.error(request, "Only a superuser can edit a moderator account.")
        return redirect("manage_user_detail", pk=person.pk)

    form = UserEditForm(request.POST, instance=person, requester=request.user)
    if form.is_valid():
        person = form.save()
        if person.pk == request.user.pk:
            update_session_auth_hash(request, person)  # stay logged in after a password change
        messages.success(request, f"{person.username} updated.")
        return redirect("manage_user_detail", pk=person.pk)

    # The invalid form has changed the instance in memory, so show the saved values.
    fresh = User.objects.get(pk=pk)
    context = _detail_context(request, fresh)
    context["form"] = form
    context["show_edit_modal"] = True
    return render(request, "web/manage/user_detail.html", context)


@moderator_required
@require_POST
def user_toggle_active(request, pk):
    person = get_object_or_404(User, pk=pk)
    if person.pk == request.user.pk:
        messages.error(request, "You cannot deactivate your own account.")
    elif person.is_superuser:
        messages.error(request, "Superuser accounts cannot be deactivated here.")
    elif not _can_edit(request.user, person):
        messages.error(request, "Only a superuser can change a moderator account.")
    else:
        person.is_active = not person.is_active
        person.save(update_fields=["is_active"])
        state = "activated" if person.is_active else "deactivated"
        messages.success(request, f"{person.username} {state}.")
    return redirect("manage_user_detail", pk=person.pk)
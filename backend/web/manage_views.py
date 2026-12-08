from datetime import timedelta
from functools import wraps

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.contrib.auth.views import redirect_to_login
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.db.models import Count, Q
from django.db.models.functions import TruncDate
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from catalog.models import Item
from prices.models import PriceSubmission
from prices.quality import evaluate_flags
from prices.services import (
    AlreadyReviewed,
    Flagged,
    ItemRequired,
    PlaceNotApproved,
    review_submission,
)
from prices.stats import approved_prices, fair_price, summarize

from .manage_forms import SubmissionEditForm

User = get_user_model()
Status = PriceSubmission.Status
CHART_DAYS = 14
REVIEW_FILTERS = {"all", "flagged", "item", "place"}
FAIR_TEXT = {
    "cheap": "Cheaper than usual",
    "normal": "Normal price",
    "overpriced": "Above the usual range",
    "unknown": "Not enough prices to judge",
}


def is_moderator(user):
    return user.is_authenticated and (
        user.is_superuser or getattr(user, "role", "") == "admin"
    )


def moderator_required(view):
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return redirect_to_login(request.get_full_path())
        if not is_moderator(request.user):
            raise PermissionDenied
        return view(request, *args, **kwargs)

    return wrapper


@moderator_required
def dashboard(request):
    today = timezone.localdate()
    first_day = today - timedelta(days=CHART_DAYS - 1)

    todays = PriceSubmission.objects.filter(created_at__date=today)
    pending = PriceSubmission.objects.filter(status=Status.PENDING)

    rows = (
        PriceSubmission.objects.filter(created_at__date__gte=first_day)
        .annotate(day=TruncDate("created_at"))
        .values("day")
        .annotate(total=Count("id"))
    )
    by_day = {row["day"]: row["total"] for row in rows}
    days = [first_day + timedelta(days=i) for i in range(CHART_DAYS)]

    context = {
        "total_users": User.objects.count(),
        "new_users_today": User.objects.filter(date_joined__date=today).count(),
        "verified_users": User.objects.filter(phone_verified=True).count(),
        "submissions_today": todays.count(),
        "submitters_today": todays.values("user").distinct().count(),
        "pending_count": pending.count(),
        "flagged_pending": pending.filter(
            Q(is_outlier=True) | Q(is_duplicate=True)
        ).count(),
        "approved_total": PriceSubmission.objects.filter(
            status=Status.APPROVED
        ).count(),
        "latest_pending": pending.select_related("item", "location", "user")[:5],
        "chart_labels": [d.strftime("%d %b") for d in days],
        "chart_values": [by_day.get(d, 0) for d in days],
    }
    return render(request, "web/manage/dashboard.html", context)


def _price_context(sub):
    if not sub.item_id:
        return "No item yet. Choose or create the item first."
    prices = approved_prices(sub.item_id, area_id=sub.location.area_id)
    summary = summarize(prices)
    if not summary["count"]:
        return "No approved prices yet for this item in this area."
    verdict = fair_price(
        list(prices.values_list("price_riel", flat=True)), sub.price_riel
    )
    return (
        f"Median {summary['median']:,}៛ from {summary['count']} report(s) · "
        f"{FAIR_TEXT[verdict['label']]}"
    )


def _run_review(request, pk, status, reason, confirm_flagged):
    """Run review_submission and show a message. Returns True if the price was reviewed."""
    try:
        review_submission(
            pk,
            request.user,
            status,
            reason,
            approve_place=True,
            confirm_flagged=confirm_flagged,
        )
    except PriceSubmission.DoesNotExist:
        messages.error(request, "This price no longer exists.")
    except AlreadyReviewed as error:
        messages.warning(request, f"This price was already {error.status}.")
    except ItemRequired:
        messages.error(request, "Choose or create the item before approving.")
    except PlaceNotApproved:
        messages.error(request, "The place is not approved yet.")
    except Flagged as error:
        messages.warning(
            request,
            f"Not approved: the automatic checks flagged this price. {error.note} "
            "Tick 'I checked this price and it is correct', then approve again.",
        )
    else:
        messages.success(request, f"Price {status}.")
        return True
    return False


@moderator_required
def review_queue(request):
    current = request.GET.get("filter", "all")
    if current not in REVIEW_FILTERS:
        current = "all"

    pending = PriceSubmission.objects.filter(status=Status.PENDING)
    counts = {
        "all": pending.count(),
        "flagged": pending.filter(Q(is_outlier=True) | Q(is_duplicate=True)).count(),
        "item": pending.filter(item__isnull=True).count(),
        "place": pending.filter(location__is_approved=False).count(),
    }

    queryset = pending
    if current == "flagged":
        queryset = pending.filter(Q(is_outlier=True) | Q(is_duplicate=True))
    elif current == "item":
        queryset = pending.filter(item__isnull=True)
    elif current == "place":
        queryset = pending.filter(location__is_approved=False)

    submissions = list(
        queryset.select_related("item", "location", "location__area", "user")
        .prefetch_related("photos")
        .order_by("created_at")[:50]
    )
    for sub in submissions:
        sub.price_text = f"{sub.price_riel:,}៛"
        sub.context_text = _price_context(sub)

    return render(
        request,
        "web/manage/review.html",
        {"submissions": submissions, "counts": counts, "current": current},
    )


def _review_back_url(request):
    current = request.POST.get("filter", "all")
    url = reverse("manage_review")
    if current in REVIEW_FILTERS and current != "all":
        return f"{url}?filter={current}"
    return url


@moderator_required
@require_POST
def review_decide(request, pk):
    back = _review_back_url(request)
    decision = request.POST.get("decision")
    reason = request.POST.get("reason", "").strip()
    confirm_flagged = request.POST.get("confirm_flagged") == "on"

    if decision not in ("approve", "reject"):
        messages.error(request, "Unknown decision.")
        return redirect(back)
    if decision == "reject" and not reason:
        messages.error(request, "Write a reason so the contributor knows why.")
        return redirect(back)

    status = Status.APPROVED if decision == "approve" else Status.REJECTED
    _run_review(request, pk, status, reason, confirm_flagged)
    return redirect(back)


@moderator_required
def review_edit(request, pk):
    submission = get_object_or_404(
        PriceSubmission.objects.select_related(
            "item", "category", "location", "location__area", "user"
        ).prefetch_related("photos"),
        pk=pk,
    )
    if submission.status != Status.PENDING:
        messages.warning(request, f"This price was already {submission.status}.")
        return redirect("manage_review")

    form = SubmissionEditForm(request.POST or None, instance=submission)
    if request.method == "POST" and form.is_valid():
        data = form.cleaned_data
        new_name = " ".join((data.get("new_item_name_en") or "").split())

        with transaction.atomic():
            obj = form.save(commit=False)
            if new_name and not obj.item_id:
                item = Item.objects.filter(
                    category=obj.category, name_en__iexact=new_name
                ).first()
                if item is None:
                    item = Item.objects.create(
                        category=obj.category,
                        unit=data["new_item_unit"],name_en=new_name,
                        name_km=(data.get("new_item_name_km") or "").strip(),
                    )
                    messages.success(request, f'New item "{item.name_en}" created.')
                obj.item = item
            obj.save()
        evaluate_flags(obj)  # the price or item may just have been fixed

        decision = data.get("decision")
        if decision not in ("approve", "reject"):
            messages.success(request, "Changes saved.")
            return redirect("manage_review_edit", pk=obj.pk)

        status = Status.APPROVED if decision == "approve" else Status.REJECTED
        reason = (data.get("reason") or "").strip()
        if _run_review(
            request, obj.pk, status, reason, bool(data.get("confirm_flagged"))
        ):
            return redirect("manage_review")
        return redirect("manage_review_edit", pk=obj.pk)

    return render(
        request,
        "web/manage/review_edit.html",
        {
            "submission": submission,
            "form": form,
            "context_text": _price_context(submission),
        },
    )
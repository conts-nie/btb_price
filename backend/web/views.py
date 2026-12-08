from django.conf import settings
from django.contrib import messages
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.core.paginator import Paginator
from django.db.models import Count, Prefetch, Q
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.views.decorators.http import require_POST

from accounts.notifications import notify_new_comment
from accounts.verification import active_verification, confirm_code, dev_mode, start_verification
from catalog.models import Area, Category, Item
from catalog.queries import items_with_prices
from prices.models import PriceComment, PriceLike, PriceSubmission, SubmissionPhoto
from prices.services import HOURLY_SUBMISSION_LIMIT, create_submission, recent_submission_count
from prices.stats import approved_prices, fair_price, parse_quoted_price, summarize

from .forms import EmailForm, PhoneForm, RegisterForm, SubmitPriceForm

LABELS = {
    "cheap": "Cheaper than usual",
    "normal": "Normal price",
    "overpriced": "Above the usual range",
    "unknown": "Not enough reports to judge",
}

CATEGORY_STYLE = {
    "Food": ("utensils", "food"),
    "Transport": ("car", "transport"),
    "Groceries": ("shopping-basket", "groceries"),
    "Services": ("scissors", "services"),
}

MAX_COMMENT_LENGTH = 300


def _int(value):
    """A positive whole number from a query string, or None."""
    if value and value.isascii() and value.isdigit():
        return int(value)
    return None


def _item_page(item_id, request):
    url = reverse("item_detail", args=[item_id])
    area = request.POST.get("area") or request.GET.get("area")
    if area:
        url = f"{url}?area={area}"
    return url


def home(request):
    from django.contrib.auth import get_user_model

    from catalog.models import Item, Location

    from .models import Banner

    approved = PriceSubmission.objects.filter(
        status=PriceSubmission.Status.APPROVED,
        is_outlier=False,
        is_duplicate=False,
    )
    report_count = approved.count()

    contributors = (
        get_user_model()
        .objects.filter(
            submissions__status=PriceSubmission.Status.APPROVED,
            submissions__is_outlier=False,
            submissions__is_duplicate=False,
        )
        .distinct()
        .count()
    )
    home_stats = {
        "prices": report_count,
        "items": Item.objects.filter(is_active=True).count(),
        "places": Location.objects.filter(is_approved=True).count(),
        "contributors": contributors,
    }

    latest_prices = list(
        approved.filter(item__isnull=False)
        .select_related("item", "location", "user")
        .prefetch_related(
            Prefetch("photos", queryset=SubmissionPhoto.objects.order_by("uploaded_at"))
        )
        .order_by("-created_at")[:4]
    )

    categories = list(
        Category.objects.annotate(item_count=Count("items", filter=Q(items__is_active=True)))
    )
    for category in categories:
        category.icon, category.tone = CATEGORY_STYLE.get(category.name_en, ("tag", "other"))
    banners = list(Banner.objects.filter(is_active=True))
    return render(request, "web/home.html", {
        "categories": categories,
        "report_count": report_count,
        "banners": banners,
        "home_stats": home_stats,
        "latest_prices": latest_prices,
    })


def browse(request):
    category = _int(request.GET.get("category"))
    area = _int(request.GET.get("area"))
    search = request.GET.get("search", "").strip()[:100]
    sort = request.GET.get("sort", "")
    if sort not in ("price_asc", "price_desc"):
        sort = ""

    items = items_with_prices(category=category, area=area, search=search, sort=sort or None)
    page = Paginator(items, 12).get_page(request.GET.get("page"))

    query = request.GET.copy()
    query.pop("page", None)

    return render(request, "web/browse.html", {
        "page": page,
        "categories": Category.objects.all(),
        "areas": Area.objects.all(),
        "selected": {"category": category, "area": area, "search": search, "sort": sort},
        "querystring": query.urlencode(),
        "min_reports": settings.MIN_REPORTS_FOR_SUMMARY,
    })


def item_detail(request, pk):
    item = get_object_or_404(
        Item.objects.select_related("category", "unit"), pk=pk, is_active=True
    )
    area = _int(request.GET.get("area"))
    prices = approved_prices(item.id, area_id=area)
    summary = summarize(prices)
    recent = list(
        prices.select_related("location", "user")
        .prefetch_related(
            Prefetch("photos", queryset=SubmissionPhoto.objects.order_by("uploaded_at")),
            Prefetch("comments", queryset=PriceComment.objects.select_related("user")),
        )
        .annotate(
            like_count=Count("likes", distinct=True),
            comment_count=Count("comments", distinct=True),
        )
        .order_by("-price_date", "-created_at")[:10]
    )
    liked_ids = set()
    if request.user.is_authenticated and recent:
        liked_ids = set(
            PriceLike.objects.filter(
                user=request.user, submission_id__in=[row.pk for row in recent]
            ).values_list("submission_id", flat=True)
        )
    for row in recent:
        row.liked_by_me = row.pk in liked_ids

    raw_price = request.GET.get("price", "").strip()
    currency = request.GET.get("currency", "KHR").upper()
    if currency not in ("KHR", "USD"):
        currency = "KHR"

    check = None
    if raw_price:
        try:
            quoted = parse_quoted_price(raw_price, currency)
        except ValueError as error:
            check = {"error": str(error)}
        else:
            check = fair_price(list(prices.values_list("price_riel", flat=True)), quoted)
            check["quoted"] = quoted
            check["text"] = LABELS[check["label"]]

    # Where the median, average and the quoted price sit on the lowest-to-highest bar (0 to 100).
    range_marks = None
    if summary["count"] and summary["max"] > summary["min"]:
        low = float(summary["min"])
        span = float(summary["max"]) - low
        range_marks = {
            "median": round((float(summary["median"]) - low) / span * 100, 1),
            "average": round((float(summary["average"]) - low) / span * 100, 1),
            "quote": None,
        }
        if check and not check.get("error"):
            position = (float(check["quoted"]) - low) / span * 100
            range_marks["quote"] = round(max(0.0, min(100.0, position)), 1)

    return render(request, "web/item_detail.html", {
        "item": item,
        "summary": summary,
        "recent": recent,
        "areas": Area.objects.all(),
        "selected_area": area,
        "raw_price": raw_price,
        "currency": currency,
        "check": check,
        "range_marks": range_marks,
        "window_days": settings.PRICE_WINDOW_DAYS,
        "open_comments": _int(request.GET.get("comments")),
    })


@login_required
@require_POST
def like_price(request, item_id, pk):
    from django.http import JsonResponse

    submission = get_object_or_404(
        PriceSubmission,
        pk=pk,
        item_id=item_id,
        status=PriceSubmission.Status.APPROVED,
        is_outlier=False,
        is_duplicate=False,
    )
    like, created = PriceLike.objects.get_or_create(submission=submission, user=request.user)
    if not created:
        like.delete()
    if request.headers.get("x-requested-with") == "XMLHttpRequest":
        return JsonResponse({"liked": created, "count": submission.likes.count()})
    return redirect(_item_page(item_id, request))


@login_required
@require_POST
def comment_price(request, item_id, pk):
    submission = get_object_or_404(
        PriceSubmission,
        pk=pk,
        item_id=item_id,
        status=PriceSubmission.Status.APPROVED,
        is_outlier=False,
        is_duplicate=False,
    )
    text = request.POST.get("text", "").strip()[:MAX_COMMENT_LENGTH]
    if text:
        comment = PriceComment.objects.create(submission=submission, user=request.user, text=text)
        notify_new_comment(comment)
    else:
        messages.error(request, "Write a short comment before sending.")
    url = _item_page(item_id, request)
    sep = "&" if "?" in url else "?"
    return redirect(f"{url}{sep}comments={pk}#price-{pk}")


def register(request):
    if request.user.is_authenticated:
        return redirect("home")
    form = RegisterForm(request.POST) if request.method == "POST" else RegisterForm()
    if request.method == "POST" and form.is_valid():
        user = form.save()
        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        messages.success(request, "Welcome! One more step: verify your phone number.")
        return redirect("verify_phone")
    return render(request, "web/register.html", {"form": form})


@login_required
def verify_phone(request):
    user = request.user
    if user.phone_verified:
        messages.info(request, "Your phone number is already verified.")
        return redirect("home")

    phone_form = PhoneForm(initial={"phone": user.phone}, user=user)
    code_error = ""
    if request.method == "POST":
        action = request.POST.get("action")
        if action == "start":
            phone_form = PhoneForm(request.POST, user=user)
            if phone_form.is_valid():
                user.phone = phone_form.cleaned_data["phone"]
                user.save(update_fields=["phone"])
                try:
                    start_verification(user)
                except ValueError as error:
                    phone_form.add_error(None, str(error))
                else:
                    return redirect("verify_phone")
        elif action == "code":
            verification = active_verification(user)
            if verification is None:
                code_error = "This code has expired. Please start again."
            else:
                ok, message = confirm_code(verification, request.POST.get("code", ""))
                if ok:
                    messages.success(request, "Your phone number is verified. You can now submit prices.")
                    return redirect("submit_price")
                code_error = message

    verification = active_verification(user)
    bot_ready = bool(settings.TELEGRAM_BOT_TOKEN and settings.TELEGRAM_BOT_USERNAME)
    bot_link = ""
    if verification and bot_ready:
        bot_link = f"https://t.me/{settings.TELEGRAM_BOT_USERNAME}?start={verification.token}"
    return render(request, "web/verify_phone.html", {
        "phone_form": phone_form,
        "verification": verification,
        "bot_ready": bot_ready,
        "bot_link": bot_link,
        "code_error": code_error,
        "ttl": settings.PHONE_CODE_TTL_MINUTES,
        "dev_mode": dev_mode(),
    })


@login_required
def account(request):
    form = EmailForm(request.POST or None, instance=request.user)
    if request.method == "POST" and form.is_valid():
        form.save()
        messages.success(request, "Your account has been updated.")
        return redirect("account")
    return render(request, "web/account.html", {"form": form})


@login_required
def submit_price(request):
    from catalog.models import Location

    if not request.user.can_submit_prices:
        messages.info(request, "Please verify your phone number first. It only takes a minute.")
        return redirect("verify_phone")
    if request.method == "POST":
        form = SubmitPriceForm(request.POST, request.FILES)
        if form.is_valid():
            if recent_submission_count(request.user) >= HOURLY_SUBMISSION_LIMIT:
                form.add_error(None, "You have sent a lot of prices in the last hour. Please try again later.")
            else:
                data = form.cleaned_data
                category = data.get("category")
                if category is None and data.get("item"):
                    category = data["item"].category
                create_submission(
                    user=request.user,
                    price_riel=data["price_riel"],
                    price_date=data["price_date"],
                    category=category,
                    item=data["item"],
                    suggested_name=data.get("suggested_name", ""),
                    location=data["location"],
                    new_place_area=data.get("new_place_area"),
                    new_place_name=data.get("new_place_name", ""),
                    new_place_latitude=data.get("new_place_lat"),
                    new_place_longitude=data.get("new_place_lng"),
                    photo=data.get("photo") or None,
                    photo_type=data.get("photo_type") or "receipt",
                )
                messages.success(request, "Thanks! Your price is waiting for review.")
                return redirect("my_submissions")
    else:
        initial = {}
        item_id = _int(request.GET.get("item"))
        if item_id:
            item = Item.objects.filter(pk=item_id, is_active=True).first()
            if item:
                initial = {"item": item.pk, "category": item.category_id}
        form = SubmitPriceForm(initial=initial)

    pins = {
        str(pk): {"lat": float(lat), "lng": float(lng)}
        for pk, lat, lng in Location.objects.filter(
            is_approved=True, latitude__isnull=False, longitude__isnull=False
        ).values_list("pk", "latitude", "longitude")
    }
    return render(request, "web/submit_price.html", {
        "form": form,
        "location_pins": pins,
        "usd_rate": settings.USD_TO_KHR,
    })


@login_required
def my_submissions(request):
    mine = PriceSubmission.objects.filter(user=request.user)
    counts = dict(mine.order_by().values_list("status").annotate(n=Count("id")))

    status = request.GET.get("status", "")
    if status not in PriceSubmission.Status.values:
        status = ""
    queryset = mine.select_related("item", "location").prefetch_related("photos", "reviews")
    if status:
        queryset = queryset.filter(status=status)

    page = Paginator(queryset, 10).get_page(request.GET.get("page"))
    rows = list(page.object_list)
    for row in rows:
        reviews = list(row.reviews.all())
        row.review_reason = reviews[0].reason if reviews else ""
        row.photo_count = len(row.photos.all())

    tabs = [{"value": "", "label": "All", "count": sum(counts.values())}] + [
        {"value": value, "label": label, "count": counts.get(value, 0)}
        for value, label in PriceSubmission.Status.choices
    ]
    return render(request, "web/my_submissions.html", {
        "rows": rows,
        "page": page,
        "tabs": tabs,
        "status": status,
    })

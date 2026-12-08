from prices.models import PriceSubmission


def pending_submissions_count(request):
    """Expose pending PriceSubmission count to staff/moderator users on every page."""
    user = getattr(request, "user", None)
    if not (
        user
        and user.is_authenticated
        and (user.is_staff or user.is_superuser or getattr(user, "role", "") == "admin")
    ):
        return {"pending_submissions_count": 0}

    count = PriceSubmission.objects.filter(
        status=PriceSubmission.Status.PENDING
    ).count()
    return {"pending_submissions_count": count}

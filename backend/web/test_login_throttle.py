import hashlib

from django.conf import settings
from django.contrib import messages
from django.contrib.auth.views import LoginView
from django.core.cache import cache
from django.shortcuts import redirect, resolve_url
from django.urls import reverse

from accounts.backends import phone_from_input

from .login_form import PhoneLoginForm

MAX_FAILS_PER_USER = 5
MAX_FAILS_PER_IP = 20
WINDOW_SECONDS = 15 * 60


def client_ip(request):
    if getattr(settings, "BEHIND_PROXY", False):
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        if forwarded:
            # The proxy adds the real client address at the end of the list.
            return forwarded.split(",")[-1].strip()
    return request.META.get("REMOTE_ADDR", "")


def _username(request):
    raw = (request.POST.get("username") or "").strip()
    # "012 345 678" and "+855 12 345 678" are the same person, so they share one counter.
    phone = phone_from_input(raw)
    return (phone or raw).lower()[:150]


def _keys(request):
    ip_key = "login-fail-ip:" + hashlib.sha256(client_ip(request).encode()).hexdigest()
    user_key = "login-fail-user:" + hashlib.sha256(_username(request).encode()).hexdigest()
    return ip_key, user_key


def _bump(key):
    if cache.add(key, 1, WINDOW_SECONDS):
        return
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, 1, WINDOW_SECONDS)


class ThrottledLoginView(LoginView):
    template_name = "web/login.html"
    authentication_form = PhoneLoginForm
    redirect_authenticated_user = True

    def get_success_url(self):
        """Moderators land on the admin dashboard unless they came from a specific page."""
        user = self.request.user
        if user.is_authenticated and getattr(user, "is_moderator", False):
            requested = self.get_redirect_url()
            if requested in ("", "/", reverse("home")):
                return resolve_url("manage_dashboard")
            return requested
        return super().get_success_url()

    def post(self, request, *args, **kwargs):
        ip_key, user_key = _keys(request)
        self._locked = (
            cache.get(ip_key, 0) >= MAX_FAILS_PER_IP
            or cache.get(user_key, 0) >= MAX_FAILS_PER_USER
        )
        if self._locked:
            messages.error(
                request,
                "Too many failed login attempts. Please wait 15 minutes and try again.",
            )
            return redirect("login")
        return super().post(request, *args, **kwargs)

    def form_invalid(self, form):
        ip_key, user_key = _keys(self.request)
        _bump(ip_key)
        if _username(self.request):
            _bump(user_key)
        return super().form_invalid(form)

    def form_valid(self, form):
        _, user_key = _keys(self.request)
        cache.delete(user_key)
        return super().form_valid(form)
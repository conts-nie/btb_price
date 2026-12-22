from django.conf import settings
from django.contrib.auth import (
    authenticate,
    login as django_login,
    logout as django_logout,
    update_session_auth_hash,
)
from django.contrib.auth.hashers import make_password
from django.contrib.sessions.backends.db import SessionStore
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import generics, status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from prices.models import PriceSubmission

from .models import Notification, PhoneVerification
from .serializers import (
    ChangePasswordSerializer,
    ConfirmPhoneVerificationSerializer,
    NotificationSerializer,
    RegisterSerializer,
    StartPhoneVerificationSerializer,
    UserSerializer,
)
from .verification import (
    confirm_code,
    confirm_registration_code,
    dev_mode,
    latest_active_verification,
    normalize_phone,
    start_registration_verification,
    start_verification,
)

PENDING_REGISTRATION_SESSION_KEY = "pending_registration"


def _client_ip(request):
    if getattr(settings, "BEHIND_PROXY", False):
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        if forwarded:
            return forwarded.split(",")[-1].strip() or None
    return request.META.get("REMOTE_ADDR") or None


def _registration_payload(verification):
    bot_ready = bool(settings.TELEGRAM_BOT_TOKEN and settings.TELEGRAM_BOT_USERNAME)
    bot_link = ""
    if verification and bot_ready:
        bot_link = f"https://t.me/{settings.TELEGRAM_BOT_USERNAME}?start={verification.token}"
    return {
        "step": "verify",
        "pending_phone": verification.phone,
        "bot_ready": bot_ready,
        "bot_link": bot_link,
        "has_active_verification": True,
        "code_sent": bool(verification.code_hash),
        "expires_at": verification.expires_at,
        "ttl_minutes": settings.PHONE_CODE_TTL_MINUTES,
        "dev_mode": dev_mode(),
    }


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfTokenView(APIView):
    """Issue/refresh the csrftoken cookie for the SPA."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"csrfToken": get_token(request)})


@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    """Deprecated direct-create endpoint; registration now requires Telegram phone verification."""

    permission_classes = [AllowAny]

    def post(self, request):
        return Response(
            {"detail": "Phone verification is required. Use /api/auth/register/start/."},
            status=status.HTTP_410_GONE,
        )


@method_decorator(csrf_protect, name="dispatch")
class RegisterStartView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        previous = request.session.get(PENDING_REGISTRATION_SESSION_KEY)
        try:
            verification = start_registration_verification(
                data["phone"], ip=_client_ip(request)
            )
        except ValueError as error:
            return Response({"detail": str(error)}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        if isinstance(previous, dict) and previous.get("verification_id"):
            now = timezone.now()
            PhoneVerification.objects.filter(
                pk=previous["verification_id"],
                purpose=PhoneVerification.Purpose.REGISTER,
                user__isnull=True,
                used_at__isnull=True,
                expires_at__gt=now,
            ).exclude(pk=verification.pk).update(expires_at=now)

        request.session[PENDING_REGISTRATION_SESSION_KEY] = {
            "verification_id": verification.pk,
            "username": data["username"],
            "email": data.get("email", ""),
            "language": data.get("language", "en"),
            "password_hash": make_password(data["password"]),
            "phone": verification.phone,
        }
        return Response(_registration_payload(verification), status=status.HTTP_201_CREATED)


class RegisterStatusView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register_status"

    def get(self, request):
        pending = request.session.get(PENDING_REGISTRATION_SESSION_KEY)
        if not isinstance(pending, dict) or not pending.get("verification_id"):
            return Response({"step": "details"})
        verification = PhoneVerification.objects.filter(
            pk=pending["verification_id"],
            purpose=PhoneVerification.Purpose.REGISTER,
            user__isnull=True,
            used_at__isnull=True,
            expires_at__gt=timezone.now(),
        ).first()
        if verification is None:
            request.session.pop(PENDING_REGISTRATION_SESSION_KEY, None)
            return Response({"step": "details"})
        return Response(_registration_payload(verification))


@method_decorator(csrf_protect, name="dispatch")
class RegisterConfirmView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        pending = request.session.get(PENDING_REGISTRATION_SESSION_KEY)
        if not isinstance(pending, dict) or not pending.get("verification_id"):
            return Response(
                {"detail": "Start registration again."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        verification = PhoneVerification.objects.filter(
            pk=pending["verification_id"],
            purpose=PhoneVerification.Purpose.REGISTER,
            user__isnull=True,
        ).first()
        if verification is None:
            request.session.pop(PENDING_REGISTRATION_SESSION_KEY, None)
            return Response(
                {"detail": "Start registration again."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if verification.used_at or verification.expires_at < timezone.now():
            request.session.pop(PENDING_REGISTRATION_SESSION_KEY, None)
            return Response(
                {"detail": "This code has expired. Start registration again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = ConfirmPhoneVerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user, message = confirm_registration_code(
            verification,
            serializer.validated_data["code"],
            username=pending["username"],
            email=pending.get("email", ""),
            password_hash=pending["password_hash"],
            language=pending.get("language", "en"),
        )
        if user is None:
            code_status = (
                status.HTTP_429_TOO_MANY_REQUESTS
                if message.startswith("Too many")
                else status.HTTP_400_BAD_REQUEST
            )
            return Response({"detail": message}, status=code_status)

        request.session.pop(PENDING_REGISTRATION_SESSION_KEY, None)
        django_login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        return Response(
            {"user": UserSerializer(user).data, "csrfToken": get_token(request)},
            status=status.HTTP_201_CREATED,
        )


@method_decorator(csrf_protect, name="dispatch")
class RegisterCancelView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        pending = request.session.pop(PENDING_REGISTRATION_SESSION_KEY, None)
        if isinstance(pending, dict) and pending.get("verification_id"):
            now = timezone.now()
            PhoneVerification.objects.filter(
                pk=pending["verification_id"],
                purpose=PhoneVerification.Purpose.REGISTER,
                user__isnull=True,
                used_at__isnull=True,
                expires_at__gt=now,
            ).update(expires_at=now)
        return Response(status=status.HTTP_204_NO_CONTENT)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        user = authenticate(
            request,
            username=request.data.get("username"),
            password=request.data.get("password"),
        )
        if user is None:
            return Response(
                {"detail": "Invalid username or password."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        django_login(request, user)
        return Response(
            {"user": UserSerializer(user).data, "csrfToken": get_token(request)}
        )


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        django_logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _driver_profile_summary(user):
    try:
        profile = user.driver_profile
    except Exception:
        return None
    return {
        "id": profile.pk,
        "display_name": profile.display_name,
        "approval_status": profile.approval_status,
        "is_accepting_bookings": profile.is_accepting_bookings,
    }


class MobileLoginView(APIView):
    """Token-based login for the native driver mobile app (no session cookie or CSRF)."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        user = authenticate(
            request,
            username=request.data.get("username"),
            password=request.data.get("password"),
        )
        if user is None:
            return Response(
                {"detail": "Invalid username or password."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        token, _ = Token.objects.get_or_create(user=user)
        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        return Response({
            "token": token.key,
            "user": UserSerializer(user).data,
            "driver_profile": _driver_profile_summary(user),
        })


class MobileLogoutView(APIView):
    """Revoke the caller's mobile auth token."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MobileRegisterStartView(APIView):
    """Step 1 of driver mobile registration using a server-side session key instead of cookies."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            verification = start_registration_verification(
                data["phone"], ip=_client_ip(request)
            )
        except ValueError as error:
            return Response({"detail": str(error)}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        store = SessionStore()
        store[PENDING_REGISTRATION_SESSION_KEY] = {
            "verification_id": verification.pk,
            "username": data["username"],
            "email": data.get("email", ""),
            "language": data.get("language", "en"),
            "password_hash": make_password(data["password"]),
            "phone": verification.phone,
        }
        store.set_expiry(settings.PHONE_CODE_TTL_MINUTES * 60 + 300)
        store.create()

        payload = _registration_payload(verification)
        payload["registration_key"] = store.session_key
        return Response(payload, status=status.HTTP_201_CREATED)


class MobileRegisterStatusView(APIView):
    """Poll status of a mobile pending registration via ?key=<registration_key>."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register_status"

    def get(self, request):
        reg_key = (request.query_params.get("key") or "").strip()
        if not reg_key:
            return Response({"step": "details"})
        store = SessionStore(session_key=reg_key)
        pending = store.get(PENDING_REGISTRATION_SESSION_KEY)
        if not isinstance(pending, dict) or not pending.get("verification_id"):
            return Response({"step": "details"})
        verification = PhoneVerification.objects.filter(
            pk=pending["verification_id"],
            purpose=PhoneVerification.Purpose.REGISTER,
            user__isnull=True,
            used_at__isnull=True,
            expires_at__gt=timezone.now(),
        ).first()
        if verification is None:
            store.delete()
            return Response({"step": "details"})
        return Response(_registration_payload(verification))


class MobileRegisterConfirmView(APIView):
    """Step 2 of mobile driver registration: verifies Telegram code and issues an auth token."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        reg_key = (request.data.get("registration_key") or "").strip()
        if not reg_key:
            return Response(
                {"detail": "Start registration again."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        store = SessionStore(session_key=reg_key)
        pending = store.get(PENDING_REGISTRATION_SESSION_KEY)
        if not isinstance(pending, dict) or not pending.get("verification_id"):
            return Response(
                {"detail": "Start registration again."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        verification = PhoneVerification.objects.filter(
            pk=pending["verification_id"],
            purpose=PhoneVerification.Purpose.REGISTER,
            user__isnull=True,
        ).first()
        if verification is None or verification.used_at or verification.expires_at < timezone.now():
            store.delete()
            return Response(
                {"detail": "This code has expired. Start registration again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = ConfirmPhoneVerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user, message = confirm_registration_code(
            verification,
            serializer.validated_data["code"],
            username=pending["username"],
            email=pending.get("email", ""),
            password_hash=pending["password_hash"],
            language=pending.get("language", "en"),
            role="driver",
        )
        if user is None:
            code_status = (
                status.HTTP_429_TOO_MANY_REQUESTS
                if message.startswith("Too many")
                else status.HTTP_400_BAD_REQUEST
            )
            return Response({"detail": message}, status=code_status)

        store.delete()
        token, _ = Token.objects.get_or_create(user=user)
        return Response(
            {
                "token": token.key,
                "user": UserSerializer(user).data,
                "driver_profile": None,
            },
            status=status.HTTP_201_CREATED,
        )


class MeView(generics.RetrieveUpdateAPIView):
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

    @method_decorator(ensure_csrf_cookie)
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_object(self):
        return self.request.user


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = request.user
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password"])
        update_session_auth_hash(request, user)
        return Response(
            {"detail": "Password changed successfully."},
            status=status.HTTP_200_OK,
        )


def _verification_payload(user):
    verification = latest_active_verification(user)
    bot_ready = bool(settings.TELEGRAM_BOT_TOKEN and settings.TELEGRAM_BOT_USERNAME)
    bot_link = ""
    if verification and bot_ready:
        bot_link = f"https://t.me/{settings.TELEGRAM_BOT_USERNAME}?start={verification.token}"
    return {
        "phone": user.phone,
        "pending_phone": verification.phone if verification else "",
        "phone_verified": user.phone_verified,
        "bot_ready": bot_ready,
        "bot_link": bot_link,
        "has_active_verification": verification is not None,
        "code_sent": bool(verification and verification.code_hash),
        "expires_at": verification.expires_at if verification else None,
        "ttl_minutes": settings.PHONE_CODE_TTL_MINUTES,
        "dev_mode": dev_mode(),
    }


class PhoneVerificationStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(_verification_payload(request.user))


class StartPhoneVerificationView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        user = request.user
        serializer = StartPhoneVerificationSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        requested_phone = serializer.validated_data.get("phone") or user.phone
        if not requested_phone:
            return Response(
                {"phone": ["Enter your phone number."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            normalized = normalize_phone(requested_phone)
        except ValueError as error:
            return Response({"phone": [str(error)]}, status=status.HTTP_400_BAD_REQUEST)

        if user.phone_verified and normalized == user.phone:
            return Response(
                {"detail": "Your phone number is already verified."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            start_verification(user, phone=normalized, sync_unverified_phone=True)
        except ValueError as error:
            return Response({"detail": str(error)}, status=status.HTTP_429_TOO_MANY_REQUESTS)
        user.refresh_from_db()
        return Response(_verification_payload(user), status=status.HTTP_201_CREATED)


class ConfirmPhoneVerificationView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        user = request.user
        verification = latest_active_verification(user)
        if verification is None:
            if user.phone_verified:
                return Response({"user": UserSerializer(user).data})
            return Response(
                {"detail": "This code has expired. Please start again."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = ConfirmPhoneVerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ok, message = confirm_code(verification, serializer.validated_data["code"])
        if not ok:
            code_status = (
                status.HTTP_429_TOO_MANY_REQUESTS
                if message.startswith("Too many")
                else status.HTTP_400_BAD_REQUEST
            )
            return Response({"detail": message}, status=code_status)
        user.refresh_from_db()
        return Response({"user": UserSerializer(user).data})


class NotificationUnreadCountView(APIView):
    """Return pending review count for staff/moderators using one .count() query."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        if not (user.is_staff or user.is_superuser or getattr(user, "role", "") == "admin"):
            return Response({"unread_count": 0, "badge": ""})
        pending_count = PriceSubmission.objects.filter(
            status=PriceSubmission.Status.PENDING
        ).count()
        badge = "9+" if pending_count > 9 else (str(pending_count) if pending_count > 0 else "")
        return Response({"unread_count": pending_count, "badge": badge})


class MyUnreadNotificationCountView(APIView):
    """Return the authenticated user's own unread Notification count (for visitors & drivers)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        count = Notification.objects.filter(recipient=request.user, is_read=False).count()
        badge = "9+" if count > 9 else (str(count) if count > 0 else "")
        return Response({"unread_count": count, "badge": badge})


class NotificationListView(APIView):
    """List the current user's notifications and unread count (never marks them as read)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        raw_limit = request.query_params.get("limit", "20")
        limit = int(raw_limit) if raw_limit.isdigit() else 20
        limit = max(1, min(limit, 50))

        base_qs = Notification.objects.filter(recipient=request.user)
        unread_count = base_qs.filter(is_read=False).count()

        qs = base_qs
        if request.query_params.get("unread_only") in ("true", "1"):
            qs = qs.filter(is_read=False)

        items = list(qs[:limit])
        return Response({
            "unread_count": unread_count,
            "results": NotificationSerializer(items, many=True).data,
        })


class NotificationMarkReadView(APIView):
    """Mark a single notification belonging to the current user as read."""

    permission_classes = [IsAuthenticated]

    def _mark(self, request, pk):
        notification = get_object_or_404(Notification, pk=pk, recipient=request.user)
        if not notification.is_read:
            notification.is_read = True
            notification.read_at = timezone.now()
            notification.save(update_fields=["is_read", "read_at"])
        unread_count = Notification.objects.filter(recipient=request.user, is_read=False).count()
        return Response({
            "notification": NotificationSerializer(notification).data,
            "unread_count": unread_count,
        })

    def post(self, request, pk):
        return self._mark(request, pk)

    def patch(self, request, pk):
        return self._mark(request, pk)


class NotificationMarkAllReadView(APIView):
    """Mark all unread notifications for the current user as read."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        now = timezone.now()
        marked_count = Notification.objects.filter(
            recipient=request.user, is_read=False
        ).update(is_read=True, read_at=now)
        return Response({"marked_count": marked_count, "unread_count": 0})


from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.models import update_last_login
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from prices.models import PriceSubmission

from .models import Notification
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
    dev_mode,
    latest_active_verification,
    normalize_phone,
    start_verification,
)


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        token, _ = Token.objects.get_or_create(user=user)
        return Response(
            {"token": token.key, "user": UserSerializer(user).data},
            status=status.HTTP_201_CREATED,
        )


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
        update_last_login(None, user)
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "user": UserSerializer(user).data})


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(generics.RetrieveUpdateAPIView):
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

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
        Token.objects.filter(user=user).delete()
        token = Token.objects.create(user=user)
        return Response(
            {"detail": "Password changed successfully.", "token": token.key},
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

        if not user.phone_verified and normalized != user.phone:
            user.phone = normalized
            user.save(update_fields=["phone"])

        try:
            start_verification(user, phone=normalized)
        except ValueError as error:
            return Response({"detail": str(error)}, status=status.HTTP_429_TOO_MANY_REQUESTS)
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
            return Response({"detail": message}, status=status.HTTP_400_BAD_REQUEST)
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


import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from .models import PhoneVerification, User

MAX_STARTS_PER_HOUR = 5


def normalize_phone(raw):
    """Turn what a person typed into +<country><number>, or raise ValueError."""
    raw = (raw or "").strip()
    digits = re.sub(r"\D", "", raw)
    if not digits:
        raise ValueError("Enter your phone number.")
    country = settings.DEFAULT_PHONE_COUNTRY_CODE
    if raw.startswith("+"):
        pass
    elif digits.startswith("00"):
        digits = digits[2:]
    elif digits.startswith("0"):
        digits = country + digits[1:]
    message = "Enter a valid phone number, for example 012 345 678."
    if digits.startswith("0") or not 9 <= len(digits) <= 15:
        raise ValueError(message)
    if digits.startswith(country) and not 11 <= len(digits) <= 12:
        raise ValueError(message)
    return "+" + digits

def dev_mode():
    """Test mode: the bot sends a code without checking the phone number. Only works while DEBUG is on."""
    return bool(settings.DEBUG and getattr(settings, "TELEGRAM_DEV_MODE", False))

def active_verification(user):
    """The user's open verification for their current phone number, if any."""
    return (
        PhoneVerification.objects.filter(
            user=user, phone=user.phone, used_at__isnull=True, expires_at__gt=timezone.now()
        )
        .order_by("-created_at")
        .first()
    )


def latest_active_verification(user):
    """The user's latest open verification (including a pending phone-number change)."""
    return (
        PhoneVerification.objects.filter(
            user=user, used_at__isnull=True, expires_at__gt=timezone.now()
        )
        .order_by("-created_at")
        .first()
    )


def start_verification(user, phone=None):
    now = timezone.now()
    recent = PhoneVerification.objects.filter(
        user=user, created_at__gte=now - timedelta(hours=1)
    ).count()
    if recent >= MAX_STARTS_PER_HOUR:
        raise ValueError("Too many attempts. Please try again in an hour.")
    PhoneVerification.objects.filter(
        user=user, used_at__isnull=True, expires_at__gt=now
    ).update(expires_at=now)
    return PhoneVerification.objects.create(
        user=user,
        phone=phone or user.phone,
        expires_at=now + timedelta(minutes=settings.PHONE_CODE_TTL_MINUTES),
    )


def pending_for_telegram_user(telegram_user_id):
    return PhoneVerification.objects.filter(
        telegram_user_id=telegram_user_id, used_at__isnull=True, expires_at__gt=timezone.now()
    ).first()


def issue_code(verification):
    code = f"{secrets.randbelow(10**6):06d}"
    verification.set_code(code)
    return code


def confirm_code(verification, entered):
    """Returns (True, "") on success, or (False, message for the user)."""
    now = timezone.now()
    if verification.used_at or verification.expires_at < now:
        return False, "This code has expired. Please start again."
    if not verification.code_hash:
        return False, "Finish the steps in Telegram first: open the bot and press Start."
    if verification.attempts >= settings.PHONE_CODE_MAX_ATTEMPTS:
        return False, "Too many wrong attempts. Please start again."

    verification.attempts += 1
    verification.save(update_fields=["attempts"])
    if not verification.code_matches((entered or "").strip()):
        return False, "That code is not right. Check the message from the bot."

    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=verification.user_id)
        taken = Q(phone=verification.phone)
        if not dev_mode():
            taken |= Q(telegram_user_id=verification.telegram_user_id)
        if User.objects.filter(phone_verified=True).filter(taken).exclude(pk=user.pk).exists():
            return False, "This phone number or Telegram account is already linked to another account."
        user.phone = verification.phone
        user.phone_verified = True
        user.telegram_user_id = None if dev_mode() else verification.telegram_user_id
        user.save(update_fields=["phone", "phone_verified", "telegram_user_id"])
        verification.used_at = now
        verification.save(update_fields=["used_at"])
    return True, ""
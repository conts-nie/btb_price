import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import F, Q
from django.utils import timezone

from .models import PhoneVerification, User

MAX_STARTS_PER_HOUR = 5
MAX_REGISTER_STARTS_PER_IP_PER_HOUR = 10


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


def start_verification(user, phone=None, sync_unverified_phone=False):
    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)
        now = timezone.now()
        target_phone = phone or locked_user.phone
        if sync_unverified_phone and not locked_user.phone_verified and target_phone and target_phone != locked_user.phone:
            locked_user.phone = target_phone
            locked_user.save(update_fields=["phone"])
            user.phone = target_phone
        recent = PhoneVerification.objects.filter(
            user=locked_user,
            purpose=PhoneVerification.Purpose.CHANGE,
            created_at__gte=now - timedelta(hours=1),
        ).count()
        if recent >= MAX_STARTS_PER_HOUR:
            raise ValueError("Too many attempts. Please try again in an hour.")
        PhoneVerification.objects.filter(
            user=locked_user,
            purpose=PhoneVerification.Purpose.CHANGE,
            used_at__isnull=True,
            expires_at__gt=now,
        ).update(expires_at=now)
        return PhoneVerification.objects.create(
            user=locked_user,
            purpose=PhoneVerification.Purpose.CHANGE,
            phone=target_phone,
            expires_at=now + timedelta(minutes=settings.PHONE_CODE_TTL_MINUTES),
        )


def start_registration_verification(phone, ip=None):
    with transaction.atomic():
        now = timezone.now()
        cutoff = now - timedelta(hours=1)
        # Lock existing register rows for this phone so concurrent starts serialize.
        list(
            PhoneVerification.objects.select_for_update().filter(
                phone=phone,
                purpose=PhoneVerification.Purpose.REGISTER,
            )
        )
        recent_for_phone = PhoneVerification.objects.filter(
            phone=phone,
            purpose=PhoneVerification.Purpose.REGISTER,
            created_at__gte=cutoff,
        ).count()
        if recent_for_phone >= MAX_STARTS_PER_HOUR:
            raise ValueError("Too many attempts. Please try again in an hour.")
        if ip:
            recent_for_ip = PhoneVerification.objects.filter(
                ip_address=ip,
                purpose=PhoneVerification.Purpose.REGISTER,
                created_at__gte=cutoff,
            ).count()
            if recent_for_ip >= MAX_REGISTER_STARTS_PER_IP_PER_HOUR:
                raise ValueError("Too many attempts. Please try again in an hour.")
        PhoneVerification.objects.filter(
            phone=phone,
            purpose=PhoneVerification.Purpose.REGISTER,
            used_at__isnull=True,
            expires_at__gt=now,
        ).update(expires_at=now)
        return PhoneVerification.objects.create(
            user=None,
            purpose=PhoneVerification.Purpose.REGISTER,
            phone=phone,
            ip_address=ip or None,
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


def _check_code_locked(locked, code):
    """Run expiry, Telegram-step, attempt-limit, and HMAC checks on a locked row."""
    now = timezone.now()
    if locked.used_at or locked.expires_at < now:
        return False, "This code has expired. Please start again."
    if not locked.code_hash:
        return False, "Finish the steps in Telegram first: open the bot and press Start."
    if locked.attempts >= settings.PHONE_CODE_MAX_ATTEMPTS:
        return False, "Too many wrong attempts. Please start again."

    PhoneVerification.objects.filter(pk=locked.pk).update(attempts=F("attempts") + 1)
    locked.refresh_from_db(fields=["attempts"])

    if not locked.code_matches(code):
        return False, "That code is not right. Check the message from the bot."
    return True, ""


def confirm_code(verification, entered):
    """Returns (True, "") on success, or (False, message for the user).

    Uses a consistent User -> PhoneVerification row lock order so concurrent
    confirmations cannot bypass PHONE_CODE_MAX_ATTEMPTS or consume a code twice.
    """
    code = (entered or "").strip()
    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=verification.user_id)
        locked = PhoneVerification.objects.select_for_update().get(pk=verification.pk)
        ok, message = _check_code_locked(locked, code)
        verification.used_at = locked.used_at
        verification.attempts = locked.attempts
        if not ok:
            return False, message

        taken = Q(phone=locked.phone)
        if not dev_mode() and locked.telegram_user_id is not None:
            taken |= Q(telegram_user_id=locked.telegram_user_id)
        if User.objects.filter(phone_verified=True).filter(taken).exclude(pk=user.pk).exists():
            return False, "This phone number or Telegram account is already linked to another account."

        now = timezone.now()
        try:
            with transaction.atomic():
                user.phone = locked.phone
                user.phone_verified = True
                user.telegram_user_id = None if dev_mode() else locked.telegram_user_id
                user.save(update_fields=["phone", "phone_verified", "telegram_user_id"])
        except IntegrityError:
            return False, "This phone number or Telegram account is already linked to another account."

        locked.used_at = now
        locked.save(update_fields=["used_at"])
        verification.used_at = locked.used_at
    return True, ""


def confirm_registration_code(
    verification, entered, *, username, email, password_hash, language, role=User.Role.CONTRIBUTOR
):
    """Verify a registration code and atomically create the verified user.

    Returns (user, "") on success, or (None, message for the user) on failure.
    """
    code = (entered or "").strip()
    with transaction.atomic():
        locked = PhoneVerification.objects.select_for_update().get(pk=verification.pk)
        if locked.purpose != PhoneVerification.Purpose.REGISTER or locked.user_id is not None:
            verification.used_at = locked.used_at
            verification.attempts = locked.attempts
            return None, "This code has expired. Please start again."

        ok, message = _check_code_locked(locked, code)
        verification.used_at = locked.used_at
        verification.attempts = locked.attempts
        if not ok:
            return None, message

        taken = Q(phone=locked.phone)
        if not dev_mode() and locked.telegram_user_id is not None:
            taken |= Q(telegram_user_id=locked.telegram_user_id)
        if User.objects.filter(phone_verified=True).filter(taken).exists():
            return None, "This phone number or Telegram account is already linked to another account."

        if User.objects.filter(username__iexact=username).exists():
            return None, "That username was taken while you were verifying. Please start again with another username."
        if email and User.objects.filter(email__iexact=email).exists():
            return None, "That email was taken while you were verifying. Please start again with another email."

        now = timezone.now()
        try:
            with transaction.atomic():
                user = User(
                    username=username,
                    email=email or "",
                    phone=locked.phone,
                    phone_verified=True,
                    telegram_user_id=None if dev_mode() else locked.telegram_user_id,
                    language=language or "en",
                    role=role,
                )
                user.password = password_hash
                user.save()
        except IntegrityError:
            return None, "Could not complete registration because the username, phone, or Telegram account is already in use."

        locked.user = user
        locked.used_at = now
        locked.save(update_fields=["user", "used_at"])
        verification.user = user
        verification.used_at = locked.used_at
    return user, ""
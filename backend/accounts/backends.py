import re

from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend

from .verification import normalize_phone

# Digits, spaces and the usual phone punctuation, plus Khmer digits.
PHONE_LIKE = re.compile(r"^[+\d\s().\-\u17E0-\u17E9]+$")
KHMER_DIGITS = {0x17E0 + number: str(number) for number in range(10)}


def phone_from_input(raw):
    """Returns the normalised phone number, or None when the text is not a phone number."""
    text = (raw or "").strip().translate(KHMER_DIGITS)
    if not text or not PHONE_LIKE.match(text):
        return None
    try:
        return normalize_phone(text)
    except ValueError:
        return None


class PhoneBackend(ModelBackend):
    """Log in with a phone number and password. Anything else falls through to the username login."""

    def authenticate(self, request, username=None, password=None, **kwargs):
        phone = phone_from_input(username)
        if phone is None or password is None:
            return None
        user_model = get_user_model()
        candidates = list(user_model.objects.filter(phone=phone).order_by("-phone_verified", "pk"))
        for user in candidates:
            if user.check_password(password) and self.user_can_authenticate(user):
                return user
        if not candidates:
            # Do the same work as a real check, so timing does not reveal unknown numbers.
            user_model().set_password(password)
        return None
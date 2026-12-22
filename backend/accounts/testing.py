import re

from django.test import override_settings

from .models import PhoneVerification
from .telegram_bot import handle_update

DEFAULT_TEST_PASSWORD = "Str0ng-pass-123"
_TELEGRAM_ID_COUNTER = 900000


def _next_telegram_user_id():
    global _TELEGRAM_ID_COUNTER
    _TELEGRAM_ID_COUNTER += 1
    return _TELEGRAM_ID_COUNTER


def simulate_telegram_verification(verification, *, telegram_user_id=None, dev=False):
    """Drive telegram_bot.handle_update for `verification` and return (code, sender_id)."""
    sender = telegram_user_id if telegram_user_id is not None else _next_telegram_user_id()
    sent = []

    def fake_send(chat_id, text, reply_markup=None):
        sent.append({"chat_id": chat_id, "text": text, "markup": reply_markup})

    start_update = {
        "update_id": 1,
        "message": {
            "chat": {"id": sender, "type": "private"},
            "from": {"id": sender},
            "text": f"/start {verification.token}",
        },
    }

    if dev:
        with override_settings(DEBUG=True, TELEGRAM_DEV_MODE=True):
            handle_update(start_update, send=fake_send)
    else:
        with override_settings(DEBUG=False, TELEGRAM_DEV_MODE=False):
            handle_update(start_update, send=fake_send)
            contact_update = {
                "update_id": 2,
                "message": {
                    "chat": {"id": sender, "type": "private"},
                    "from": {"id": sender},
                    "contact": {
                        "phone_number": verification.phone.lstrip("+"),
                        "user_id": sender,
                    },
                },
            }
            handle_update(contact_update, send=fake_send)

    for msg in reversed(sent):
        match = re.search(r"\b(\d{6})\b", msg["text"])
        if match:
            return match.group(1), sender
    raise AssertionError(f"Telegram bot did not issue a 6-digit code. Messages: {sent}")


def register_verified(client, *, telegram_user_id=None, dev=False, **data):
    """Run the full 2-step registration flow through the API and simulated Telegram bot.

    If `/api/auth/register/start/` fails (e.g. validation error), returns that response.
    Otherwise completes Telegram verification and returns `/api/auth/register/confirm/`.
    """
    payload = {
        "username": "sokha",
        "phone": "012345678",
        "password": DEFAULT_TEST_PASSWORD,
    }
    payload.update(data)

    start_res = client.post("/api/auth/register/start/", payload, format="json")
    if start_res.status_code != 201:
        return start_res

    pending = client.session.get("pending_registration") or {}
    verification = PhoneVerification.objects.get(pk=pending["verification_id"])
    code, _sender = simulate_telegram_verification(
        verification, telegram_user_id=telegram_user_id, dev=dev
    )

    if dev:
        with override_settings(DEBUG=True, TELEGRAM_DEV_MODE=True):
            return client.post("/api/auth/register/confirm/", {"code": code}, format="json")
    with override_settings(DEBUG=False, TELEGRAM_DEV_MODE=False):
        return client.post("/api/auth/register/confirm/", {"code": code}, format="json")

import logging
import re

import requests
from django.conf import settings
from django.utils import timezone

from .models import PhoneVerification
from .verification import dev_mode, issue_code, normalize_phone, pending_for_telegram_user
logger = logging.getLogger(__name__)

SHARE_BUTTON = {
    "keyboard": [[{"text": "Share my phone number", "request_contact": True}]],
    "one_time_keyboard": True,
    "resize_keyboard": True,
}
HIDE_BUTTON = {"remove_keyboard": True}

def send_message(chat_id, text, reply_markup=None):
    payload = {"chat_id": chat_id, "text": text}
    if reply_markup:
        payload["reply_markup"] = reply_markup
    url = f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/sendMessage"
    try:
        reply = requests.post(url, json=payload, timeout=15).json()
    except (requests.RequestException, ValueError) as error:
        logger.warning("Could not send a Telegram message: %s", type(error).__name__)
        return
    if not reply.get("ok"):
        logger.warning("Telegram did not accept the message: %s", reply.get("description"))


def handle_update(update, send=send_message):
    """Handle one update from Telegram. `send` can be swapped out in tests."""
    message = update.get("message") or {}
    chat = message.get("chat") or {}
    sender = (message.get("from") or {}).get("id")
    if chat.get("type") != "private" or not sender:
        return
    chat_id = chat["id"]

    if message.get("contact"):
        _handle_contact(chat_id, sender, message["contact"], send)
    elif (message.get("text") or "").startswith("/start"):
        parts = message["text"].split(maxsplit=1)
        _handle_start(chat_id, sender, parts[1].strip() if len(parts) > 1 else "", send)
    else:
        send(chat_id, 'Open the Battambang Price Guide website and choose "Get my code" to verify your number.')


def _handle_start(chat_id, sender, token, send):
    verification = None
    if token:
        verification = PhoneVerification.objects.filter(
            token=token, used_at__isnull=True, expires_at__gt=timezone.now()
        ).first()
    if verification is None:
        send(chat_id, "This link is not valid or has expired. Go back to the website and try again.")
        return
    if verification.telegram_user_id not in (None, sender):
        send(chat_id, "This link was already opened from another Telegram account. Start again on the website.")
        return
    if verification.telegram_user_id is None:
        verification.telegram_user_id = sender
        verification.save(update_fields=["telegram_user_id"])
    if dev_mode():
        code = issue_code(verification)
        send(
            chat_id,
            f"Test mode: I did not check your phone number.\n\nYour verification code is {code}\n\n"
            f"Enter it on the website within {settings.PHONE_CODE_TTL_MINUTES} minutes.",
            HIDE_BUTTON,
        )
        return
    send(
        chat_id,
        "Hi! To verify your number, tap the button below to share it. I only use it to confirm your account.",
        SHARE_BUTTON,
    )


def _handle_contact(chat_id, sender, contact, send):
    verification = pending_for_telegram_user(sender)
    if verification is None:
        send(chat_id, "I don't have a pending verification for you. Start from the website first.", HIDE_BUTTON)
        return
    if contact.get("user_id") != sender:
        send(chat_id, "Please share your own number with the button, not someone else's.", SHARE_BUTTON)
        return
    try:
        shared = normalize_phone("+" + re.sub(r"\D", "", contact.get("phone_number", "")))
    except ValueError:
        send(chat_id, "I couldn't read that number. Please try again.", SHARE_BUTTON)
        return
    if shared != verification.phone:
        send(
            chat_id,
            f"That is not the number you typed on the website (it ended in {verification.phone[-3:]}). "
            "Change it on the website and start again.",
            HIDE_BUTTON,
        )
        return
    code = issue_code(verification)
    send(
        chat_id,
        f"Your verification code is {code}\n\nEnter it on the website within "
        f"{settings.PHONE_CODE_TTL_MINUTES} minutes. Never share it with anyone.",
        HIDE_BUTTON,
    )
import json
import time

import requests
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections

from accounts.telegram_bot import handle_update


def describe(update):
    """A short description for the terminal. It never shows phone numbers or codes."""
    message = update.get("message") or {}
    chat_type = (message.get("chat") or {}).get("type", "?")
    if message.get("contact"):
        kind = "shared contact"
    elif (message.get("text") or "").startswith("/start"):
        kind = "/start"
    elif message.get("text"):
        kind = "text message"
    else:
        kind = "other update"
    return f"{kind} in a {chat_type} chat"


class Command(BaseCommand):
    help = "Run the Telegram verification bot. Leave this window open while testing."

    def handle(self, *args, **options):
        token = settings.TELEGRAM_BOT_TOKEN
        if not token:
            raise CommandError("TELEGRAM_BOT_TOKEN is empty. Add it to your .env file.")
        base = f"https://api.telegram.org/bot{token}"

        try:
            me = requests.get(f"{base}/getMe", timeout=15).json()
        except (requests.RequestException, ValueError) as error:
            raise CommandError(f"Could not reach Telegram ({type(error).__name__}). Check your internet.")
        if not me.get("ok"):
            raise CommandError(f"Telegram refused the token: {me.get('description')}")
        username = me["result"]["username"]
        self.stdout.write(self.style.SUCCESS(f"Connected as @{username}. Press Ctrl+C to stop."))
        if username.lower() != settings.TELEGRAM_BOT_USERNAME.lower():
            self.stderr.write(
                f"Warning: the website links to @{settings.TELEGRAM_BOT_USERNAME}, "
                f"but this token belongs to @{username}. Fix TELEGRAM_BOT_USERNAME in .env."
            )

        offset = None
        try:
            while True:
                params = {"timeout": 30, "allowed_updates": json.dumps(["message"])}
                if offset:
                    params["offset"] = offset
                try:
                    data = requests.get(f"{base}/getUpdates", params=params, timeout=40).json()
                except (requests.RequestException, ValueError) as error:
                    self.stderr.write(f"Network problem ({type(error).__name__}). Retrying in 5 seconds.")
                    time.sleep(5)
                    continue
                if not data.get("ok"):
                    raise CommandError(f"Telegram refused the request: {data.get('description')}")
                for update in data["result"]:
                    offset = update["update_id"] + 1
                    self.stdout.write(f"Received: {describe(update)}")
                    close_old_connections()
                    try:
                        handle_update(update)
                    except Exception as error:
                        self.stderr.write(f"Could not handle an update: {type(error).__name__}: {error}")
        except KeyboardInterrupt:
            self.stdout.write("Bot stopped.")
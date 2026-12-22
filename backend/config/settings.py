"""
Django settings for the Battambang Price Guide.

Secrets and per-machine values live in .env. See .env.example for the list.
"""

import mimetypes
from pathlib import Path

import environ

# Windows registry can map .js to text/plain, which blocks ES module scripts in browsers.
mimetypes.add_type("application/javascript", ".js", True)
mimetypes.add_type("text/css", ".css", True)

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env()
environ.Env.read_env(BASE_DIR / ".env")

# ----- Core security -----
SECRET_KEY = env("SECRET_KEY")
DEBUG = env.bool("DEBUG", default=False)
ALLOWED_HOSTS = env.list("ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])
if DEBUG and "10.0.2.2" not in ALLOWED_HOSTS:
    # Allow the Android emulator host alias to reach Django during local development.
    ALLOWED_HOSTS = [*ALLOWED_HOSTS, "10.0.2.2"]
CSRF_TRUSTED_ORIGINS = env.list(
    "CSRF_TRUSTED_ORIGINS",
    default=["http://localhost:5173", "http://127.0.0.1:5173"] if DEBUG else [],
)
CORS_ALLOWED_ORIGINS = env.list(
    "CORS_ALLOWED_ORIGINS",
    default=["http://localhost:5173", "http://127.0.0.1:5173"],
)
CORS_ALLOWED_ORIGIN_REGEXES = env.list(
    "CORS_ALLOWED_ORIGIN_REGEXES",
    # Flutter web (`flutter run -d chrome`) binds to a random localhost port in dev.
    default=[r"^http://(localhost|127\.0\.0\.1):\d+$"] if DEBUG else [],
)
CORS_ALLOW_CREDENTIALS = True
CORS_EXPOSE_HEADERS = ["X-Destinations-Version"]

# Turn these on in production only (USE_HTTPS=True in .env).
USE_HTTPS = env.bool("USE_HTTPS", default=False)
BEHIND_PROXY = env.bool("BEHIND_PROXY", default=False)

if BEHIND_PROXY:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

if USE_HTTPS:
    SECURE_SSL_REDIRECT = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = env.int("HSTS_SECONDS", default=3600)
    SECURE_HSTS_INCLUDE_SUBDOMAINS = False
    SECURE_HSTS_PRELOAD = False

SECURE_CONTENT_TYPE_NOSNIFF = True
# Sends origin-only Referer on cross-origin requests so OpenStreetMap tile servers
# accept map tile requests under OSM's Tile Usage Policy (no path/query leakage).
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
X_FRAME_OPTIONS = "DENY"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = False  # Read by the SPA to send the X-CSRFToken header on unsafe requests.
CSRF_COOKIE_SAMESITE = "Lax"

# Logging in lasts until the browser is closed, and 12 hours at most.
SESSION_EXPIRE_AT_BROWSER_CLOSE = True
SESSION_COOKIE_AGE = 12 * 60 * 60

# Reject oversized form posts early. Photos are checked separately (5 MB) in the forms.
DATA_UPLOAD_MAX_MEMORY_SIZE = 2 * 1024 * 1024
DATA_UPLOAD_MAX_NUMBER_FIELDS = 200

# ----- Applications -----
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "rest_framework.authtoken",
    "accounts",
    "catalog",
    "prices",
    "bookings",
    "web",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.template.context_processors.i18n",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# ----- Database -----
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env("DB_NAME"),
        "USER": env("DB_USER"),
        "PASSWORD": env("DB_PASSWORD"),
        "HOST": env("DB_HOST"),
        "PORT": env("DB_PORT"),
    }
}

AUTH_USER_MODEL = "accounts.User"

# Log in with a phone number first; a username still works (needed for /admin/).
AUTHENTICATION_BACKENDS = [
    "accounts.backends.PhoneBackend",
    "django.contrib.auth.backends.ModelBackend",
]

# ----- Passwords -----
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# ----- Language and time -----
LANGUAGE_CODE = "km"
LANGUAGES = [
    ("km", "ខ្មែរ"),
    ("en", "English"),
]
LOCALE_PATHS = [BASE_DIR / "locale"]
LANGUAGE_COOKIE_NAME = "django_language"
LANGUAGE_COOKIE_SAMESITE = "Lax"
TIME_ZONE = "Asia/Phnom_Penh"
USE_I18N = True
USE_TZ = True

# ----- Static and media files -----
FRONTEND_DIST_DIR = BASE_DIR.parent / "frontend" / "dist"
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [FRONTEND_DIST_DIR] if FRONTEND_DIST_DIR.exists() else []
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
PRIVATE_MEDIA_ROOT = BASE_DIR / "private_media"

# ----- Email -----
# Development: emails are printed in the terminal.
# Production: real SMTP, with the details in .env (the site sends no email yet).
if DEBUG:
    MAILERS = {
        "default": {
            "BACKEND": "django.core.mail.backends.console.EmailBackend",
        },
    }
else:
    MAILERS = {
        "default": {
            "BACKEND": "django.core.mail.backends.smtp.EmailBackend",
            "OPTIONS": {
                "host": env("EMAIL_HOST", default="localhost"),
                "port": env.int("EMAIL_PORT", default=587),
                "use_tls": env.bool("EMAIL_USE_TLS", default=True),
                "username": env("EMAIL_HOST_USER", default=""),
                "password": env("EMAIL_HOST_PASSWORD", default=""),
            },
        },
    }

# ----- API -----
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "accounts.authentication.CookieSessionAuthentication",
        "rest_framework.authentication.TokenAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticatedOrReadOnly",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "auth": "10/min",
        "register_status": "60/min",
        "submit": "30/hour",
        "rate": "60/hour",
        "confirm": "30/hour",
        "booking": "20/hour",
        "destination_request": "10/hour",
    },
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
}

# ----- Price Guide rules -----
USD_TO_KHR = 4000  # fixed rate used to convert dollar prices to riel
PRICE_WINDOW_DAYS = 90
PRICE_STALE_DAYS = 30
PRICE_FRESHNESS_RECENT_DAYS = 30
PRICE_FRESHNESS_AGING_DAYS = 90
PRICE_FRESHNESS_RECHECK_DAYS = 180
MIN_REPORTS_FOR_SUMMARY = 3
MIN_RATINGS_FOR_TOP = 3      # an item needs this many ratings to count as "top rated"
TOP_RATED_MIN_AVG = 4.0      # average needed for the "high rated" badge and filter
OUTLIER_RATIO = 3
OUTLIER_IQR_FACTOR = 3
OUTLIER_MIN_REPORTS_FOR_IQR = 5
DUPLICATE_WINDOW_DAYS = 1

# ----- Telegram phone verification -----
TELEGRAM_BOT_TOKEN = env("TELEGRAM_BOT_TOKEN", default="")
TELEGRAM_BOT_USERNAME = env("TELEGRAM_BOT_USERNAME", default="")
TELEGRAM_DEV_MODE = env.bool("TELEGRAM_DEV_MODE", default=False)
PHONE_CODE_TTL_MINUTES = 10
PHONE_CODE_MAX_ATTEMPTS = 5
DEFAULT_PHONE_COUNTRY_CODE = "855"

# ----- Driver bookings -----
BOOKING_PENDING_TTL_MINUTES = 30
BOOKING_ACCEPTED_TTL_MINUTES = 30
BOOKING_BUFFER_MINUTES = 0
BOOKING_MIN_NOTICE_MINUTES = 15
BOOKING_MAX_PENDING_PER_VISITOR = 3
BOOKING_DEFAULT_DURATION_MINUTES = 120
BOOKING_MAX_DURATION_MINUTES = 720
DESTINATION_REQUEST_MAX_PENDING_PER_DRIVER = 5
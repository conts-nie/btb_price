"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/6.1/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.contrib.staticfiles.urls import staticfiles_urlpatterns
from django.http import HttpResponse
from django.urls import include, path, re_path


def spa_index(request, path=""):
    """Serve the built React frontend index.html for client-side routes."""
    index_file = settings.FRONTEND_DIST_DIR / "index.html"
    if not index_file.exists():
        return HttpResponse(
            "Frontend build not found. Run 'npm run build' in the frontend/ directory.",
            status=503,
            content_type="text/plain; charset=utf-8",
        )
    response = HttpResponse(index_file.read_bytes(), content_type="text/html; charset=utf-8")
    # Never let browsers cache the SPA shell HTML so rebuilds take effect immediately on reload.
    response["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return response


urlpatterns = [
    path("i18n/", include("django.conf.urls.i18n")),
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/notifications/", include("accounts.notification_urls")),
    path("api/prices/", include("prices.urls")),
    path("api/catalog/", include("catalog.urls")),
    path("api/bookings/", include("bookings.urls")),
    path("api/", include("web.api_urls")),
]

urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
urlpatterns += staticfiles_urlpatterns()

# Catch-all for React Router (excludes API, admin, media, static, and i18n endpoints).
urlpatterns += [
    re_path(
        r"^(?!api(?:/|$)|admin(?:/|$)|media(?:/|$)|static(?:/|$)|i18n(?:/|$)).*$",
        spa_index,
        name="spa_index",
    ),
]

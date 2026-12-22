from rest_framework.authentication import SessionAuthentication


class CookieSessionAuthentication(SessionAuthentication):
    """HttpOnly session-cookie authentication with CSRF enforcement.

    Returning a WWW-Authenticate header value ensures DRF responds with
    401 Unauthorized (instead of 403 Forbidden) when no session is active,
    while still returning 403 Forbidden for CSRF or permission failures.
    """

    def authenticate_header(self, request):
        return "Session"

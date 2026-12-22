from rest_framework.permissions import BasePermission


class IsModerator(BasePermission):
    """Allows only admin or moderator users."""

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_moderator)


class IsApprovedDriver(BasePermission):
    """Allows only authenticated users whose driver profile is admin-approved."""

    message = "Your driver account must be approved by an admin first."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_approved_driver)
"""
Role-based DRF permission classes for CivicLens.
Strictly separates Citizen actions from authorized Government Staff actions.
"""

from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsCitizen(BasePermission):
    """Allows access only to authenticated Citizen accounts."""

    message = 'This action is restricted to registered citizen accounts.'

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and user.is_citizen)


class IsGovernmentStaff(BasePermission):
    """Allows access only to authenticated Government Staff or Admin accounts."""

    message = 'Government staff authorization is required for this action.'

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and user.is_government_staff)


class IsStaffOrReadOnly(BasePermission):
    """Allows public/authenticated safe reads, restricting writes to Government Staff."""

    def has_permission(self, request, view) -> bool:
        if request.method in SAFE_METHODS:
            return True
        user = request.user
        return bool(user and user.is_authenticated and user.is_government_staff)


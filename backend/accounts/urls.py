"""URL routes for CivicLens accounts and authentication."""

from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    CitizenLoginView,
    CitizenRegisterView,
    CurrentUserProfileView,
    DepartmentListView,
    GovernmentStaffListView,
    StaffLoginView,
)

urlpatterns = [
    path('register/', CitizenRegisterView.as_view(), name='auth-register'),
    path('login/', CitizenLoginView.as_view(), name='auth-login'),
    path('staff/login/', StaffLoginView.as_view(), name='auth-staff-login'),
    path('token/refresh/', TokenRefreshView.as_view(), name='auth-token-refresh'),
    path('me/', CurrentUserProfileView.as_view(), name='auth-me'),
    path('departments/', DepartmentListView.as_view(), name='departments-list'),
    path('staff-members/', GovernmentStaffListView.as_view(), name='staff-members-list'),
]

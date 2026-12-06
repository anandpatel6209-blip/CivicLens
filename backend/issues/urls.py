"""URL routes for CivicLens issues, AI analysis, duplicate search, and staff workflow."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    AnalyzeIssueImageView,
    CheckDuplicatesView,
    CitizenDashboardSummaryView,
    CivicIssueViewSet,
    MyReportsListView,
    PublicPlatformStatsView,
    StaffAssignIssueView,
    StaffMergeDuplicateView,
    StaffOverviewView,
    StaffResolutionProofView,
    StaffRetryAiAnalysisView,
    StaffUpdateStatusView,
)

router = DefaultRouter()
router.register(r'issues', CivicIssueViewSet, basename='issue')

urlpatterns = [
    # Explicit issue utility routes before router patterns
    path('issues/stats/public/', PublicPlatformStatsView.as_view(), name='public-stats'),
    path('issues/analyze-image/', AnalyzeIssueImageView.as_view(), name='analyze-image'),
    path('issues/check-duplicates/', CheckDuplicatesView.as_view(), name='check-duplicates'),
    path('issues/my-reports/', MyReportsListView.as_view(), name='my-reports'),
    path('issues/citizen-summary/', CitizenDashboardSummaryView.as_view(), name='citizen-summary'),
    # Staff management endpoints
    path('staff/overview/', StaffOverviewView.as_view(), name='staff-overview'),
    path('staff/issues/<int:pk>/assign/', StaffAssignIssueView.as_view(), name='staff-assign-issue'),
    path('staff/issues/<int:pk>/status/', StaffUpdateStatusView.as_view(), name='staff-update-status'),
    path('staff/issues/<int:pk>/resolution-proof/', StaffResolutionProofView.as_view(), name='staff-resolution-proof'),
    path('staff/issues/<int:pk>/retry-ai/', StaffRetryAiAnalysisView.as_view(), name='staff-retry-ai'),
    path('staff/issues/<int:pk>/merge-duplicate/', StaffMergeDuplicateView.as_view(), name='staff-merge-duplicate'),
    # ViewSet routes (/api/issues/, /api/issues/<id>/, /api/issues/nearby/, /api/issues/<id>/confirm/)
    path('', include(router.urls)),
]

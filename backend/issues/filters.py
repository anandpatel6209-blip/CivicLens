"""Django FilterSet definitions for CivicIssue listing and government staff queues."""

import django_filters

from .models import CivicIssue


class CivicIssueFilter(django_filters.FilterSet):
    date_from = django_filters.DateFilter(field_name='created_at', lookup_expr='date__gte')
    date_to = django_filters.DateFilter(field_name='created_at', lookup_expr='date__lte')
    department_code = django_filters.CharFilter(field_name='department__code', lookup_expr='iexact')

    class Meta:
        model = CivicIssue
        fields = {
            'category': ['exact'],
            'severity': ['exact'],
            'status': ['exact'],
            'ai_status': ['exact'],
            'department': ['exact'],
            'assigned_to': ['exact'],
        }


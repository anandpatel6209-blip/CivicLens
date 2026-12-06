"""Django admin registration for accounts models."""

from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import CitizenProfile, Department, GovernmentStaff, User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ('username', 'email', 'role', 'is_active', 'date_joined')
    list_filter = ('role', 'is_active', 'is_staff')
    fieldsets = BaseUserAdmin.fieldsets + (
        ('CivicLens Role & Contact', {'fields': ('role', 'phone_number')}),
    )


@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):
    list_display = ('name', 'code', 'sla_hours', 'is_active')
    list_filter = ('is_active',)
    search_fields = ('name', 'code')


@admin.register(CitizenProfile)
class CitizenProfileAdmin(admin.ModelAdmin):
    list_display = ('user', 'ward_or_area', 'city', 'trust_score', 'verified_reports_count')
    search_fields = ('user__username', 'user__email', 'ward_or_area', 'city')


@admin.register(GovernmentStaff)
class GovernmentStaffAdmin(admin.ModelAdmin):
    list_display = ('user', 'employee_id', 'department', 'designation', 'is_active_duty')
    list_filter = ('department', 'is_active_duty')
    search_fields = ('user__username', 'employee_id', 'designation')

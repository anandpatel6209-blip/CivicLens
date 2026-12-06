"""Django admin registration for issues models."""

from django.contrib import admin

from .models import (
    Assignment,
    CivicIssue,
    DuplicateGroup,
    IssueConfirmation,
    IssueImage,
    IssueReport,
    StatusHistory,
)


@admin.register(CivicIssue)
class CivicIssueAdmin(admin.ModelAdmin):
    list_display = (
        'tracking_id',
        'title',
        'category',
        'severity',
        'status',
        'ai_status',
        'report_count',
        'department',
        'created_at',
    )
    list_filter = ('status', 'severity', 'category', 'ai_status', 'department')
    search_fields = ('tracking_id', 'title', 'description', 'address_text')
    readonly_fields = ('tracking_id', 'created_at', 'updated_at')


@admin.register(IssueReport)
class IssueReportAdmin(admin.ModelAdmin):
    list_display = ('id', 'issue', 'reporter', 'category', 'severity', 'is_primary', 'link_type', 'created_at')
    list_filter = ('is_primary', 'link_type', 'category', 'ai_status')
    search_fields = ('issue__tracking_id', 'reporter__username', 'title')


@admin.register(IssueImage)
class IssueImageAdmin(admin.ModelAdmin):
    list_display = ('id', 'issue', 'image_type', 'mime_type', 'file_size', 'uploaded_by', 'created_at')
    list_filter = ('image_type', 'mime_type')


@admin.register(DuplicateGroup)
class DuplicateGroupAdmin(admin.ModelAdmin):
    list_display = ('group_code', 'canonical_issue', 'member_count', 'merge_confidence', 'updated_at')


@admin.register(IssueConfirmation)
class IssueConfirmationAdmin(admin.ModelAdmin):
    list_display = ('issue', 'user', 'confirmation_type', 'updated_at')
    list_filter = ('confirmation_type',)


@admin.register(Assignment)
class AssignmentAdmin(admin.ModelAdmin):
    list_display = ('issue', 'department', 'staff', 'assigned_by', 'is_active', 'created_at')
    list_filter = ('department', 'is_active')


@admin.register(StatusHistory)
class StatusHistoryAdmin(admin.ModelAdmin):
    list_display = ('issue', 'from_status', 'to_status', 'changed_by', 'actor_role', 'created_at')
    list_filter = ('to_status', 'actor_role')
    readonly_fields = ('issue', 'from_status', 'to_status', 'changed_by', 'actor_role', 'note', 'metadata', 'created_at')

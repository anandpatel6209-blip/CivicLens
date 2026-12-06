"""
Core CivicLens issue, reporting, image, duplicate-group, confirmation,
assignment, and audit history models.
"""

import os
import uuid
from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from accounts.models import Department, GovernmentStaff


def issue_image_upload_path(instance, filename: str) -> str:
    """Generate a safe, collision-free upload path partitioned by date and image type."""
    ext = os.path.splitext(filename)[1].lower()
    if ext not in {'.jpg', '.jpeg', '.png', '.webp'}:
        ext = '.jpg'
    folder = instance.image_type.lower() if instance.image_type else 'report_photo'
    now = timezone.now()
    return f'issues/{folder}/{now:%Y/%m}/{uuid.uuid4().hex}{ext}'


class IssueCategory(models.TextChoices):
    POTHOLE = 'POTHOLE', 'Pothole'
    DAMAGED_ROAD = 'DAMAGED_ROAD', 'Damaged Road'
    BROKEN_ELECTRIC_POLE = 'BROKEN_ELECTRIC_POLE', 'Broken Electric Pole'
    GARBAGE = 'GARBAGE', 'Garbage & Dumping'
    OVERFLOWING_DRAIN = 'OVERFLOWING_DRAIN', 'Overflowing Drain'
    WATER_LEAKAGE = 'WATER_LEAKAGE', 'Water Leakage'
    STREETLIGHT_OUTAGE = 'STREETLIGHT_OUTAGE', 'Streetlight Outage'
    OTHER = 'OTHER', 'Other Civic Issue'


class IssueSeverity(models.TextChoices):
    LOW = 'LOW', 'Low'
    MEDIUM = 'MEDIUM', 'Medium'
    HIGH = 'HIGH', 'High'
    CRITICAL = 'CRITICAL', 'Critical'


class IssueStatus(models.TextChoices):
    SUBMITTED = 'SUBMITTED', 'Submitted'
    VERIFIED = 'VERIFIED', 'Verified'
    ASSIGNED = 'ASSIGNED', 'Assigned'
    IN_PROGRESS = 'IN_PROGRESS', 'In Progress'
    RESOLVED = 'RESOLVED', 'Resolved'
    REJECTED = 'REJECTED', 'Rejected'


class AiAnalysisStatus(models.TextChoices):
    ANALYZED = 'ANALYZED', 'Analyzed by Gemini'
    AWAITING_AI = 'AWAITING_AI', 'Awaiting AI Analysis'
    FLAGGED_UNCLEAR = 'FLAGGED_UNCLEAR', 'Flagged Unclear / Non-Civic'
    MANUAL_OVERRIDE = 'MANUAL_OVERRIDE', 'User Reviewed & Edited'


class DuplicateGroup(models.Model):
    """Groups confirmed duplicate citizen reports under a single canonical CivicIssue."""

    group_code = models.CharField(max_length=32, unique=True, blank=True, db_index=True)
    canonical_issue = models.OneToOneField(
        'CivicIssue',
        on_delete=models.CASCADE,
        related_name='canonical_group',
        null=True,
        blank=True,
    )
    similarity_summary = models.TextField(blank=True)
    merge_confidence = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
    )
    member_count = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at']

    def save(self, *args, **kwargs):
        creating = self.pk is None
        if creating and not self.group_code:
            self.group_code = f'TMP-{uuid.uuid4().hex[:12]}'
        super().save(*args, **kwargs)
        if creating and self.group_code.startswith('TMP-'):
            self.group_code = f'CL-GRP-{self.pk:04d}'
            DuplicateGroup.objects.filter(pk=self.pk).update(group_code=self.group_code)

    def __str__(self) -> str:
        return f'{self.group_code} ({self.member_count} reports)'


class CivicIssue(models.Model):
    """Canonical civic problem tracked from citizen report through government resolution."""

    tracking_id = models.CharField(max_length=32, unique=True, blank=True, db_index=True)
    title = models.CharField(max_length=180)
    description = models.TextField()
    category = models.CharField(
        max_length=40,
        choices=IssueCategory.choices,
        default=IssueCategory.OTHER,
        db_index=True,
    )
    severity = models.CharField(
        max_length=20,
        choices=IssueSeverity.choices,
        default=IssueSeverity.MEDIUM,
        db_index=True,
    )
    status = models.CharField(
        max_length=20,
        choices=IssueStatus.choices,
        default=IssueStatus.SUBMITTED,
        db_index=True,
    )
    department = models.ForeignKey(
        Department,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='issues',
    )
    assigned_to = models.ForeignKey(
        GovernmentStaff,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='assigned_issues',
    )
    latitude = models.FloatField(
        validators=[MinValueValidator(-90.0), MaxValueValidator(90.0)],
        db_index=True,
    )
    longitude = models.FloatField(
        validators=[MinValueValidator(-180.0), MaxValueValidator(180.0)],
        db_index=True,
    )
    address_text = models.CharField(max_length=255, blank=True)
    ward_or_area = models.CharField(max_length=120, blank=True, db_index=True)

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='created_issues',
    )

    ai_status = models.CharField(
        max_length=30,
        choices=AiAnalysisStatus.choices,
        default=AiAnalysisStatus.AWAITING_AI,
        db_index=True,
    )
    ai_analysis = models.JSONField(default=dict, blank=True)
    ai_confidence = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
    )
    recommended_action = models.TextField(blank=True)

    duplicate_group = models.ForeignKey(
        DuplicateGroup,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='grouped_issues',
    )
    report_count = models.PositiveIntegerField(default=1)
    confirmation_still_exists_count = models.PositiveIntegerField(default=0)
    confirmation_fixed_count = models.PositiveIntegerField(default=0)

    resolution_notes = models.TextField(blank=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', 'severity']),
            models.Index(fields=['category', 'status']),
            models.Index(fields=['department', 'status']),
            models.Index(fields=['latitude', 'longitude']),
            models.Index(fields=['-created_at']),
        ]

    def save(self, *args, **kwargs):
        creating = self.pk is None
        if creating and not self.tracking_id:
            self.tracking_id = f'TMP-{uuid.uuid4().hex[:12]}'
        super().save(*args, **kwargs)
        if creating and self.tracking_id.startswith('TMP-'):
            year = timezone.now().year
            self.tracking_id = f'CL-{year}-{self.pk:04d}'
            CivicIssue.objects.filter(pk=self.pk).update(tracking_id=self.tracking_id)

    def __str__(self) -> str:
        return f'{self.tracking_id}: {self.title}'


class IssueReport(models.Model):
    """
    Individual citizen complaint record.
    Maintains distinct reporter submissions even when grouped as confirmed duplicates.
    """

    class LinkType(models.TextChoices):
        PRIMARY = 'PRIMARY', 'Primary Report'
        LINKED_DUPLICATE = 'LINKED_DUPLICATE', 'Citizen Linked Duplicate'
        MERGED_DUPLICATE = 'MERGED_DUPLICATE', 'Staff Merged Duplicate'

    issue = models.ForeignKey(
        CivicIssue,
        on_delete=models.CASCADE,
        related_name='reports',
    )
    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='issue_reports',
    )
    title = models.CharField(max_length=180)
    description = models.TextField()
    category = models.CharField(
        max_length=40,
        choices=IssueCategory.choices,
        default=IssueCategory.OTHER,
    )
    severity = models.CharField(
        max_length=20,
        choices=IssueSeverity.choices,
        default=IssueSeverity.MEDIUM,
    )
    latitude = models.FloatField(
        validators=[MinValueValidator(-90.0), MaxValueValidator(90.0)],
    )
    longitude = models.FloatField(
        validators=[MinValueValidator(-180.0), MaxValueValidator(180.0)],
    )
    address_text = models.CharField(max_length=255, blank=True)

    is_primary = models.BooleanField(default=True)
    link_type = models.CharField(
        max_length=30,
        choices=LinkType.choices,
        default=LinkType.PRIMARY,
    )
    similarity_score = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
    )
    similarity_breakdown = models.JSONField(default=dict, blank=True)
    distance_meters = models.FloatField(null=True, blank=True)

    ai_status = models.CharField(
        max_length=30,
        choices=AiAnalysisStatus.choices,
        default=AiAnalysisStatus.AWAITING_AI,
    )
    ai_analysis = models.JSONField(default=dict, blank=True)
    user_corrected_ai = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['reporter', '-created_at']),
            models.Index(fields=['issue', 'is_primary']),
        ]

    def __str__(self) -> str:
        return f'Report #{self.pk} by {self.reporter.username} -> {self.issue.tracking_id}'


class IssueImage(models.Model):
    """Uploaded citizen report photographs, pre-submit AI previews, and resolution proof."""

    class ImageType(models.TextChoices):
        REPORT_PHOTO = 'REPORT_PHOTO', 'Citizen Report Photo'
        PROOF_OF_RESOLUTION = 'PROOF_OF_RESOLUTION', 'Proof of Resolution'
        AI_PREVIEW = 'AI_PREVIEW', 'Temporary AI Analysis Upload'

    issue = models.ForeignKey(
        CivicIssue,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='images',
    )
    report = models.ForeignKey(
        IssueReport,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='images',
    )
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='uploaded_images',
    )
    image = models.ImageField(upload_to=issue_image_upload_path)
    image_type = models.CharField(
        max_length=30,
        choices=ImageType.choices,
        default=ImageType.REPORT_PHOTO,
        db_index=True,
    )
    mime_type = models.CharField(max_length=64, blank=True)
    file_size = models.PositiveIntegerField(default=0)
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)
    visual_signature = models.JSONField(default=dict, blank=True)
    caption = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']
        indexes = [
            models.Index(fields=['issue', 'image_type']),
        ]

    def __str__(self) -> str:
        target = self.issue.tracking_id if self.issue else 'Unattached'
        return f'{self.image_type} ({target})'


class IssueConfirmation(models.Model):
    """Citizen community verification: confirms an issue still exists or has been fixed."""

    class ConfirmationType(models.TextChoices):
        STILL_EXISTS = 'STILL_EXISTS', 'Still Exists'
        REPORTED_FIXED = 'REPORTED_FIXED', 'Reported Fixed'

    issue = models.ForeignKey(
        CivicIssue,
        on_delete=models.CASCADE,
        related_name='confirmations',
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='issue_confirmations',
    )
    confirmation_type = models.CharField(
        max_length=24,
        choices=ConfirmationType.choices,
    )
    note = models.TextField(blank=True)
    latitude = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(-90.0), MaxValueValidator(90.0)],
    )
    longitude = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(-180.0), MaxValueValidator(180.0)],
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at']
        constraints = [
            models.UniqueConstraint(
                fields=['issue', 'user'],
                name='unique_user_confirmation_per_issue',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.user.username} -> {self.issue.tracking_id}: {self.confirmation_type}'


class Assignment(models.Model):
    """Department and staff assignment log for civic issues."""

    issue = models.ForeignKey(
        CivicIssue,
        on_delete=models.CASCADE,
        related_name='assignments',
    )
    department = models.ForeignKey(
        Department,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='assignments',
    )
    staff = models.ForeignKey(
        GovernmentStaff,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='assignments',
    )
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='assignments_made',
    )
    note = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self) -> str:
        dept = self.department.code if self.department else 'Unassigned'
        assignee = self.staff.user.display_name if self.staff else 'Department Queue'
        return f'{self.issue.tracking_id} -> {dept} ({assignee})'


class StatusHistory(models.Model):
    """Immutable audit trail of official status changes and staff/system actions."""

    issue = models.ForeignKey(
        CivicIssue,
        on_delete=models.CASCADE,
        related_name='status_history',
    )
    from_status = models.CharField(max_length=32, blank=True)
    to_status = models.CharField(max_length=32)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='status_changes',
    )
    actor_role = models.CharField(max_length=20)
    note = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name_plural = 'Status histories'
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.issue.tracking_id}: {self.from_status or "NEW"} -> {self.to_status}'

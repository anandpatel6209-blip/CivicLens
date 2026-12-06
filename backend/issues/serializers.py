"""
Serializers for CivicLens issues, reports, AI analysis, duplicate detection,
confirmations, assignments, and audit history.
"""

from typing import Any, Dict, Optional

from rest_framework import serializers

from accounts.models import Department, GovernmentStaff
from .models import (
    AiAnalysisStatus,
    Assignment,
    CivicIssue,
    DuplicateGroup,
    IssueCategory,
    IssueConfirmation,
    IssueImage,
    IssueReport,
    IssueSeverity,
    IssueStatus,
    StatusHistory,
)


class IssueImageSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()
    image_type_display = serializers.CharField(source='get_image_type_display', read_only=True)
    uploaded_by_name = serializers.CharField(source='uploaded_by.display_name', read_only=True)

    class Meta:
        model = IssueImage
        fields = (
            'id',
            'image_url',
            'image_type',
            'image_type_display',
            'mime_type',
            'file_size',
            'width',
            'height',
            'caption',
            'uploaded_by_name',
            'created_at',
        )

    def get_image_url(self, obj: IssueImage) -> str:
        if not obj.image:
            return ''
        request = self.context.get('request')
        return request.build_absolute_uri(obj.image.url) if request else obj.image.url


class StatusHistorySerializer(serializers.ModelSerializer):
    changed_by_name = serializers.CharField(source='changed_by.display_name', read_only=True)

    class Meta:
        model = StatusHistory
        fields = (
            'id',
            'from_status',
            'to_status',
            'changed_by_name',
            'actor_role',
            'note',
            'metadata',
            'created_at',
        )


class AssignmentSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True, default='')
    department_code = serializers.CharField(source='department.code', read_only=True, default='')
    staff_name = serializers.SerializerMethodField()
    staff_designation = serializers.SerializerMethodField()
    assigned_by_name = serializers.CharField(source='assigned_by.display_name', read_only=True)

    class Meta:
        model = Assignment
        fields = (
            'id',
            'department',
            'department_name',
            'department_code',
            'staff',
            'staff_name',
            'staff_designation',
            'assigned_by_name',
            'note',
            'is_active',
            'created_at',
        )

    def get_staff_name(self, obj: Assignment) -> str:
        return obj.staff.user.display_name if obj.staff else ''

    def get_staff_designation(self, obj: Assignment) -> str:
        return obj.staff.designation if obj.staff else ''


class DuplicateGroupSerializer(serializers.ModelSerializer):
    class Meta:
        model = DuplicateGroup
        fields = (
            'id',
            'group_code',
            'similarity_summary',
            'merge_confidence',
            'member_count',
            'created_at',
            'updated_at',
        )


class IssueReportSerializer(serializers.ModelSerializer):
    reporter_name = serializers.CharField(source='reporter.display_name', read_only=True)
    reporter_username = serializers.CharField(source='reporter.username', read_only=True)
    category_display = serializers.CharField(source='get_category_display', read_only=True)
    images = IssueImageSerializer(many=True, read_only=True)
    issue_tracking_id = serializers.CharField(source='issue.tracking_id', read_only=True)
    issue_status = serializers.CharField(source='issue.status', read_only=True)
    issue_status_display = serializers.CharField(source='issue.get_status_display', read_only=True)
    issue_title = serializers.CharField(source='issue.title', read_only=True)
    issue_department_name = serializers.CharField(source='issue.department.name', read_only=True, default='')
    issue_status_history = StatusHistorySerializer(source='issue.status_history', many=True, read_only=True)
    issue_report_count = serializers.IntegerField(source='issue.report_count', read_only=True)

    class Meta:
        model = IssueReport
        fields = (
            'id',
            'issue',
            'issue_tracking_id',
            'issue_title',
            'issue_status',
            'issue_status_display',
            'issue_department_name',
            'issue_report_count',
            'reporter_name',
            'reporter_username',
            'title',
            'description',
            'category',
            'category_display',
            'severity',
            'latitude',
            'longitude',
            'address_text',
            'is_primary',
            'link_type',
            'similarity_score',
            'similarity_breakdown',
            'distance_meters',
            'ai_status',
            'user_corrected_ai',
            'images',
            'issue_status_history',
            'created_at',
        )


class CivicIssueListSerializer(serializers.ModelSerializer):
    category_display = serializers.CharField(source='get_category_display', read_only=True)
    severity_display = serializers.CharField(source='get_severity_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    ai_status_display = serializers.CharField(source='get_ai_status_display', read_only=True)
    department_name = serializers.CharField(source='department.name', read_only=True, default='')
    department_code = serializers.CharField(source='department.code', read_only=True, default='')
    assigned_to_name = serializers.SerializerMethodField()
    created_by_name = serializers.CharField(source='created_by.display_name', read_only=True)
    primary_image_url = serializers.SerializerMethodField()
    duplicate_group_code = serializers.CharField(source='duplicate_group.group_code', read_only=True, default='')
    distance_meters = serializers.SerializerMethodField()

    class Meta:
        model = CivicIssue
        fields = (
            'id',
            'tracking_id',
            'title',
            'description',
            'category',
            'category_display',
            'severity',
            'severity_display',
            'status',
            'status_display',
            'department',
            'department_name',
            'department_code',
            'assigned_to',
            'assigned_to_name',
            'latitude',
            'longitude',
            'address_text',
            'ward_or_area',
            'created_by_name',
            'ai_status',
            'ai_status_display',
            'ai_confidence',
            'recommended_action',
            'duplicate_group_code',
            'report_count',
            'confirmation_still_exists_count',
            'confirmation_fixed_count',
            'primary_image_url',
            'distance_meters',
            'created_at',
            'updated_at',
            'resolved_at',
        )

    def get_assigned_to_name(self, obj: CivicIssue) -> str:
        return obj.assigned_to.user.display_name if obj.assigned_to else ''

    def get_primary_image_url(self, obj: CivicIssue) -> str:
        request = self.context.get('request')
        for img in obj.images.all():
            if img.image_type == IssueImage.ImageType.REPORT_PHOTO and img.image:
                return request.build_absolute_uri(img.image.url) if request else img.image.url
        return ''

    def get_distance_meters(self, obj: CivicIssue) -> Optional[float]:
        val = getattr(obj, 'distance_meters', None)
        return round(float(val), 1) if val is not None else None


class CivicIssueDetailSerializer(CivicIssueListSerializer):
    duplicate_group = DuplicateGroupSerializer(read_only=True)
    images = IssueImageSerializer(many=True, read_only=True)
    reports = IssueReportSerializer(many=True, read_only=True)
    status_history = StatusHistorySerializer(many=True, read_only=True)
    assignments = AssignmentSerializer(many=True, read_only=True)
    my_confirmation = serializers.SerializerMethodField()
    total_citizens_engaged = serializers.SerializerMethodField()

    class Meta(CivicIssueListSerializer.Meta):
        fields = CivicIssueListSerializer.Meta.fields + (
            'ai_analysis',
            'resolution_notes',
            'duplicate_group',
            'images',
            'reports',
            'status_history',
            'assignments',
            'my_confirmation',
            'total_citizens_engaged',
        )

    def get_my_confirmation(self, obj: CivicIssue) -> Optional[Dict[str, Any]]:
        request = self.context.get('request')
        if not request or not request.user or not request.user.is_authenticated:
            return None
        conf = next((c for c in obj.confirmations.all() if c.user_id == request.user.id), None)
        if not conf:
            return None
        return {
            'id': conf.id,
            'confirmation_type': conf.confirmation_type,
            'note': conf.note,
            'updated_at': conf.updated_at.isoformat(),
        }

    def get_total_citizens_engaged(self, obj: CivicIssue) -> int:
        return obj.report_count + obj.confirmation_still_exists_count


class DuplicateCheckInputSerializer(serializers.Serializer):
    latitude = serializers.FloatField(min_value=-90.0, max_value=90.0)
    longitude = serializers.FloatField(min_value=-180.0, max_value=180.0)
    category = serializers.ChoiceField(choices=IssueCategory.choices, default=IssueCategory.OTHER)
    title = serializers.CharField(max_length=180, required=False, allow_blank=True, default='')
    description = serializers.CharField(required=False, allow_blank=True, default='')
    temp_image_id = serializers.IntegerField(required=False, allow_null=True)
    radius_km = serializers.FloatField(min_value=0.1, max_value=25.0, required=False, default=5.0)


class IssueCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=180)
    description = serializers.CharField()
    category = serializers.ChoiceField(choices=IssueCategory.choices)
    severity = serializers.ChoiceField(choices=IssueSeverity.choices, default=IssueSeverity.MEDIUM)
    latitude = serializers.FloatField(min_value=-90.0, max_value=90.0)
    longitude = serializers.FloatField(min_value=-180.0, max_value=180.0)
    address_text = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')
    ward_or_area = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    temp_image_id = serializers.IntegerField(required=False, allow_null=True)
    image = serializers.ImageField(required=False, allow_null=True)
    link_to_issue_id = serializers.IntegerField(required=False, allow_null=True)
    similarity_score = serializers.FloatField(min_value=0.0, max_value=1.0, required=False, allow_null=True)
    similarity_breakdown = serializers.JSONField(required=False, default=dict)
    distance_meters = serializers.FloatField(min_value=0.0, required=False, allow_null=True)
    user_corrected_ai = serializers.BooleanField(required=False, default=False)
    department_code = serializers.CharField(max_length=40, required=False, allow_blank=True, default='')

    def validate(self, attrs):
        if not attrs.get('temp_image_id') and not attrs.get('image'):
            raise serializers.ValidationError({'image': 'A photograph of the civic issue is required.'})
        if attrs.get('link_to_issue_id'):
            target = CivicIssue.objects.filter(pk=attrs['link_to_issue_id']).exclude(
                status=IssueStatus.REJECTED
            ).first()
            if not target:
                raise serializers.ValidationError({'link_to_issue_id': 'Target issue to link was not found or was rejected.'})
            attrs['target_issue'] = target
        return attrs


class IssueConfirmationSerializer(serializers.Serializer):
    confirmation_type = serializers.ChoiceField(choices=IssueConfirmation.ConfirmationType.choices)
    note = serializers.CharField(required=False, allow_blank=True, default='')
    latitude = serializers.FloatField(min_value=-90.0, max_value=90.0, required=False, allow_null=True)
    longitude = serializers.FloatField(min_value=-180.0, max_value=180.0, required=False, allow_null=True)


class StaffAssignSerializer(serializers.Serializer):
    department_id = serializers.PrimaryKeyRelatedField(
        queryset=Department.objects.filter(is_active=True),
        required=False,
        allow_null=True,
    )
    staff_id = serializers.PrimaryKeyRelatedField(
        queryset=GovernmentStaff.objects.filter(is_active_duty=True),
        required=False,
        allow_null=True,
    )
    note = serializers.CharField(required=False, allow_blank=True, default='')

    def validate(self, attrs):
        dept = attrs.get('department_id')
        staff = attrs.get('staff_id')
        if not dept and not staff:
            raise serializers.ValidationError('Please select a department or a staff member to assign.')
        if staff and not dept:
            attrs['department_id'] = staff.department
        return attrs


class StaffStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=IssueStatus.choices)
    note = serializers.CharField(required=False, allow_blank=True, default='')
    resolution_notes = serializers.CharField(required=False, allow_blank=True, default='')


class StaffResolutionProofSerializer(serializers.Serializer):
    image = serializers.ImageField()
    caption = serializers.CharField(max_length=255, required=False, allow_blank=True, default='Proof of resolution')
    resolution_notes = serializers.CharField(required=False, allow_blank=True, default='')
    mark_resolved = serializers.BooleanField(required=False, default=True)


class StaffMergeDuplicateSerializer(serializers.Serializer):
    canonical_issue_id = serializers.IntegerField()
    note = serializers.CharField(required=False, allow_blank=True, default='')


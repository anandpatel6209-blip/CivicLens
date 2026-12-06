"""
REST API views for CivicLens issues, Gemini vision analysis, 5 km geospatial
duplicate detection, citizen confirmations, and government staff management.
"""

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiTypes, extend_schema
from rest_framework import generics, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from accounts.models import CitizenProfile, Department, User
from accounts.permissions import IsGovernmentStaff
from .filters import CivicIssueFilter
from .models import (
    AiAnalysisStatus,
    Assignment,
    CivicIssue,
    DuplicateGroup,
    IssueCategory,
    IssueConfirmation,
    IssueImage,
    IssueReport,
    IssueStatus,
    StatusHistory,
)
from .serializers import (
    CivicIssueDetailSerializer,
    CivicIssueListSerializer,
    DuplicateCheckInputSerializer,
    IssueConfirmationSerializer,
    IssueCreateSerializer,
    IssueImageSerializer,
    IssueReportSerializer,
    StaffAssignSerializer,
    StaffMergeDuplicateSerializer,
    StaffResolutionProofSerializer,
    StaffStatusUpdateSerializer,
)
from .services.duplicate_detector import find_duplicate_candidates
from .services.gemini_analyzer import DEPARTMENT_DEFAULT_BY_CATEGORY, analyze_civic_image
from .services.geospatial import find_issues_within_radius, haversine_distance_km
from .services.image_validation import ImageValidationError, validate_and_inspect_image
from .services.visual_similarity import compute_visual_signature


class AiAnalyzeThrottle(UserRateThrottle):
    scope = 'ai_analyze'


def _resolve_department(department_code: str, category: str):
    code = (department_code or '').strip().upper()
    if not code:
        code = DEPARTMENT_DEFAULT_BY_CATEGORY.get(category, 'GENERAL')
    dept = Department.objects.filter(code__iexact=code, is_active=True).first()
    if not dept:
        dept = Department.objects.filter(is_active=True).first()
    return dept


class PublicPlatformStatsView(APIView):
    """Public statistics for the CivicLens landing page."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        issues_qs = CivicIssue.objects.all()
        counts = issues_qs.aggregate(
            total_issues=Count('id'),
            resolved_issues=Count('id', filter=Q(status=IssueStatus.RESOLVED)),
            in_progress_issues=Count('id', filter=Q(status=IssueStatus.IN_PROGRESS)),
            pending_issues=Count(
                'id',
                filter=Q(status__in=[IssueStatus.SUBMITTED, IssueStatus.VERIFIED, IssueStatus.ASSIGNED]),
            ),
        )
        return Response({
            **counts,
            'total_reports': IssueReport.objects.count(),
            'active_departments': Department.objects.filter(is_active=True).count(),
            'citizens_count': User.objects.filter(role=User.Role.CITIZEN, is_active=True).count(),
            'gemini_configured': bool(getattr(settings, 'GEMINI_API_KEY', '').strip()),
            'gemini_model': getattr(settings, 'GEMINI_MODEL', 'gemini-3.5-flash-lite'),
            'duplicate_radius_km': getattr(settings, 'DUPLICATE_SEARCH_RADIUS_KM', 5.0),
        })


class AnalyzeIssueImageView(APIView):
    """
    Validate an uploaded civic photograph, extract visual signature & EXIF GPS,
    and invoke Gemini API on the backend to return structured JSON inspection.
    """

    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [AiAnalyzeThrottle]

    @extend_schema(request={'multipart/form-data': OpenApiTypes.OBJECT}, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        uploaded_file = request.FILES.get('image')
        user_hint = str(request.data.get('note', '') or '').strip()

        try:
            validated = validate_and_inspect_image(uploaded_file)
        except ImageValidationError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        ai_result = analyze_civic_image(
            image_bytes=validated.raw_bytes,
            mime_type=validated.mime_type,
            user_hint=user_hint,
        )

        semantic_text = ''
        if ai_result.analysis:
            semantic_text = (
                f"{ai_result.analysis.get('title', '')} "
                f"{ai_result.analysis.get('description', '')}"
            ).strip()

        visual_sig = compute_visual_signature(
            validated.raw_bytes,
            semantic_text=semantic_text,
            include_gemini_embedding=bool(ai_result.success and ai_result.ai_status == AiAnalysisStatus.ANALYZED),
        )
        # Store authoritative server-side AI metadata inside visual_signature['_server_ai']
        visual_sig['_server_ai'] = {
            'ai_status': ai_result.ai_status,
            'fallback_required': ai_result.fallback_required,
            'error_code': ai_result.error_code,
            'error_message': ai_result.error_message,
            'analysis': ai_result.analysis or {},
        }

        ext = validated.image_format.lower()
        temp_img = IssueImage(
            uploaded_by=request.user,
            image_type=IssueImage.ImageType.AI_PREVIEW,
            mime_type=validated.mime_type,
            file_size=validated.file_size,
            width=validated.width,
            height=validated.height,
            visual_signature=visual_sig,
            caption='Pre-submit analysis upload',
        )
        temp_img.image.save(f'preview.{ext}', ContentFile(validated.raw_bytes), save=True)

        return Response(
            {
                'temp_image_id': temp_img.id,
                'image_url': request.build_absolute_uri(temp_img.image.url),
                'mime_type': validated.mime_type,
                'file_size': validated.file_size,
                'width': validated.width,
                'height': validated.height,
                'exif_latitude': validated.exif_latitude,
                'exif_longitude': validated.exif_longitude,
                'ai_status': ai_result.ai_status,
                'fallback_required': ai_result.fallback_required,
                'error_code': ai_result.error_code,
                'error_message': ai_result.error_message,
                'model_name': ai_result.model_name,
                'analysis': ai_result.analysis,
            },
            status=status.HTTP_200_OK,
        )


class CheckDuplicatesView(APIView):
    """
    Search existing civic issues within a 5 km radius and rank multi-signal
    duplicate candidates (category, visual similarity, text similarity, distance).
    """

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=DuplicateCheckInputSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        serializer = DuplicateCheckInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        visual_sig = None
        temp_image_id = data.get('temp_image_id')
        if temp_image_id:
            temp_img = IssueImage.objects.filter(
                pk=temp_image_id,
                uploaded_by=request.user,
            ).first()
            if temp_img:
                visual_sig = temp_img.visual_signature

        candidates = find_duplicate_candidates(
            latitude=data['latitude'],
            longitude=data['longitude'],
            category=data['category'],
            title=data.get('title', ''),
            description=data.get('description', ''),
            visual_signature=visual_sig,
            radius_km=data.get('radius_km', 5.0),
            request=request,
        )

        return Response(
            {
                'radius_km': data.get('radius_km', 5.0),
                'count': len(candidates),
                'candidates': candidates,
            },
            status=status.HTTP_200_OK,
        )


class CivicIssueViewSet(viewsets.ModelViewSet):
    """
    Core CivicIssue viewset:
    - Public/Citizen read (`list`, `retrieve`, `nearby`)
    - Authenticated Citizen creation (`create` -> new issue or link to duplicate)
    - Citizens cannot PUT/PATCH/DELETE official issue records.
    """

    queryset = (
        CivicIssue.objects
        .select_related('department', 'assigned_to', 'assigned_to__user', 'created_by', 'duplicate_group')
        .prefetch_related('images', 'reports', 'reports__reporter', 'reports__images', 'status_history', 'status_history__changed_by', 'assignments', 'assignments__department', 'assignments__staff', 'assignments__staff__user', 'assignments__assigned_by', 'confirmations')
    )
    filterset_class = CivicIssueFilter
    search_fields = ('tracking_id', 'title', 'description', 'address_text', 'ward_or_area')
    ordering_fields = ('created_at', 'updated_at', 'severity', 'report_count')
    ordering = ('-created_at',)
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    http_method_names = ['get', 'post', 'head', 'options']

    def get_permissions(self):
        if self.action in {'list', 'retrieve', 'nearby'}:
            return [permissions.AllowAny()]
        return [permissions.IsAuthenticated()]

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return CivicIssueDetailSerializer
        if self.action == 'create':
            return IssueCreateSerializer
        if self.action == 'confirm':
            return IssueConfirmationSerializer
        return CivicIssueListSerializer

    def _apply_radius_filter(self, queryset, request):
        lat_raw = request.query_params.get('lat')
        lng_raw = request.query_params.get('lng')
        if lat_raw is None or lng_raw is None:
            return None
        try:
            lat = float(lat_raw)
            lng = float(lng_raw)
            radius_km = float(request.query_params.get('radius_km', 5.0))
        except (TypeError, ValueError):
            return 'INVALID_COORDS'
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
            return 'INVALID_COORDS'
        radius_km = max(0.1, min(50.0, radius_km))
        nearby_pairs = find_issues_within_radius(queryset, lat, lng, radius_km=radius_km)
        issues = []
        for issue, dist_m in nearby_pairs:
            issue.distance_meters = dist_m
            issues.append(issue)
        return issues

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        nearby_result = self._apply_radius_filter(queryset, request)
        if nearby_result == 'INVALID_COORDS':
            return Response(
                {'detail': 'Invalid lat/lng coordinates or radius_km query parameters.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if nearby_result is not None:
            page = self.paginate_queryset(nearby_result)
            if page is not None:
                serializer = CivicIssueListSerializer(page, many=True, context={'request': request})
                return self.get_paginated_response(serializer.data)
            serializer = CivicIssueListSerializer(nearby_result, many=True, context={'request': request})
            return Response(serializer.data)
        return super().list(request, *args, **kwargs)

    @action(detail=False, methods=['get'], url_path='nearby')
    def nearby(self, request):
        """Dedicated 5 km geospatial radius search endpoint."""
        lat_raw = request.query_params.get('lat')
        lng_raw = request.query_params.get('lng')
        if lat_raw is None or lng_raw is None:
            return Response(
                {'detail': 'Both lat and lng query parameters are required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        queryset = self.filter_queryset(self.get_queryset()).exclude(status=IssueStatus.REJECTED)
        nearby_result = self._apply_radius_filter(queryset, request)
        if nearby_result == 'INVALID_COORDS':
            return Response(
                {'detail': 'Invalid coordinates provided.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = CivicIssueListSerializer(nearby_result, many=True, context={'request': request})
        return Response(
            {
                'radius_km': float(request.query_params.get('radius_km', 5.0)),
                'count': len(nearby_result),
                'results': serializer.data,
            }
        )

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = IssueCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        # Resolve image (either pre-analyzed temp_image_id or direct upload)
        temp_img = None
        direct_validated = None
        server_ai = {}
        ai_status = AiAnalysisStatus.AWAITING_AI
        ai_analysis = {}

        if data.get('temp_image_id'):
            temp_img = get_object_or_404(
                IssueImage,
                pk=data['temp_image_id'],
                uploaded_by=request.user,
            )
            sig = dict(temp_img.visual_signature or {})
            server_ai = sig.get('_server_ai') or {}
            ai_status = server_ai.get('ai_status') or AiAnalysisStatus.AWAITING_AI
            ai_analysis = server_ai.get('analysis') or {}

            if ai_status == AiAnalysisStatus.FLAGGED_UNCLEAR:
                return Response(
                    {
                        'detail': (
                            ai_analysis.get('rejection_reason')
                            or 'This image was flagged as unclear or non-civic and cannot be submitted as a complaint.'
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if ai_status == AiAnalysisStatus.ANALYZED and data.get('user_corrected_ai'):
                ai_status = AiAnalysisStatus.MANUAL_OVERRIDE
        else:
            # Direct upload without separate /analyze-image/ call (e.g. mobile/API direct)
            try:
                direct_validated = validate_and_inspect_image(data['image'])
            except ImageValidationError as exc:
                return Response({'image': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

            ai_res = analyze_civic_image(
                image_bytes=direct_validated.raw_bytes,
                mime_type=direct_validated.mime_type,
                user_hint=data['description'],
            )
            if ai_res.ai_status == AiAnalysisStatus.FLAGGED_UNCLEAR:
                return Response(
                    {
                        'detail': (
                            (ai_res.analysis or {}).get('rejection_reason')
                            or 'Image was flagged as non-civic or unclear.'
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            ai_status = ai_res.ai_status
            ai_analysis = ai_res.analysis or {}

        # Case A: Citizen linked their report to an existing canonical CivicIssue
        target_issue = data.get('target_issue')
        if target_issue is not None:
            dist_m = data.get('distance_meters')
            if dist_m is None:
                dist_m = round(
                    haversine_distance_km(
                        data['latitude'],
                        data['longitude'],
                        target_issue.latitude,
                        target_issue.longitude,
                    )
                    * 1000.0,
                    1,
                )

            dup_group = target_issue.duplicate_group
            if dup_group is None:
                dup_group = DuplicateGroup.objects.create(
                    canonical_issue=target_issue,
                    similarity_summary='Grouped from citizen duplicate confirmation',
                    merge_confidence=data.get('similarity_score') or 0.8,
                    member_count=target_issue.report_count + 1,
                )
                target_issue.duplicate_group = dup_group
            else:
                dup_group.member_count = target_issue.report_count + 1
                if data.get('similarity_score'):
                    dup_group.merge_confidence = data['similarity_score']
                dup_group.save()

            report = IssueReport.objects.create(
                issue=target_issue,
                reporter=request.user,
                title=data['title'],
                description=data['description'],
                category=data['category'],
                severity=data['severity'],
                latitude=data['latitude'],
                longitude=data['longitude'],
                address_text=data.get('address_text', ''),
                is_primary=False,
                link_type=IssueReport.LinkType.LINKED_DUPLICATE,
                similarity_score=data.get('similarity_score'),
                similarity_breakdown=data.get('similarity_breakdown') or {},
                distance_meters=dist_m,
                ai_status=ai_status,
                ai_analysis=ai_analysis,
                user_corrected_ai=data.get('user_corrected_ai', False),
            )

            self._attach_image(temp_img, direct_validated, target_issue, report, request.user, data['title'], data['description'])

            target_issue.report_count = target_issue.reports.count()
            target_issue.save(update_fields=['duplicate_group', 'report_count', 'updated_at'])

            StatusHistory.objects.create(
                issue=target_issue,
                from_status=target_issue.status,
                to_status=target_issue.status,
                changed_by=request.user,
                actor_role=request.user.role,
                note=f'Citizen linked duplicate report #{report.id} ({round(dist_m)} m from canonical pin).',
                metadata={
                    'event': 'DUPLICATE_LINKED',
                    'report_id': report.id,
                    'duplicate_group': dup_group.group_code,
                    'similarity_score': data.get('similarity_score'),
                },
            )

            detail = CivicIssueDetailSerializer(
                self.get_queryset().get(pk=target_issue.pk),
                context={'request': request},
            )
            return Response(
                {
                    'linked_to_existing': True,
                    'report_id': report.id,
                    'issue': detail.data,
                },
                status=status.HTTP_201_CREATED,
            )

        # Case B: Create a new canonical CivicIssue
        dept_code = data.get('department_code') or ai_analysis.get('department', '')
        department = _resolve_department(dept_code, data['category'])

        issue = CivicIssue.objects.create(
            title=data['title'],
            description=data['description'],
            category=data['category'],
            severity=data['severity'],
            status=IssueStatus.SUBMITTED,
            department=department,
            latitude=data['latitude'],
            longitude=data['longitude'],
            address_text=data.get('address_text', ''),
            ward_or_area=data.get('ward_or_area', ''),
            created_by=request.user,
            ai_status=ai_status,
            ai_analysis=ai_analysis,
            ai_confidence=ai_analysis.get('confidence'),
            recommended_action=ai_analysis.get('recommended_action', ''),
            report_count=1,
        )

        report = IssueReport.objects.create(
            issue=issue,
            reporter=request.user,
            title=data['title'],
            description=data['description'],
            category=data['category'],
            severity=data['severity'],
            latitude=data['latitude'],
            longitude=data['longitude'],
            address_text=data.get('address_text', ''),
            is_primary=True,
            link_type=IssueReport.LinkType.PRIMARY,
            ai_status=ai_status,
            ai_analysis=ai_analysis,
            user_corrected_ai=data.get('user_corrected_ai', False),
        )

        self._attach_image(temp_img, direct_validated, issue, report, request.user, data['title'], data['description'])

        ai_note = (
            'Issue submitted with Gemini AI inspection.'
            if ai_status in {AiAnalysisStatus.ANALYZED, AiAnalysisStatus.MANUAL_OVERRIDE}
            else 'Issue submitted via manual fallback (Awaiting AI Analysis).'
        )
        StatusHistory.objects.create(
            issue=issue,
            from_status='',
            to_status=IssueStatus.SUBMITTED,
            changed_by=request.user,
            actor_role=request.user.role,
            note=ai_note,
            metadata={'ai_status': ai_status, 'report_id': report.id},
        )

        detail = CivicIssueDetailSerializer(
            self.get_queryset().get(pk=issue.pk),
            context={'request': request},
        )
        return Response(
            {
                'linked_to_existing': False,
                'report_id': report.id,
                'issue': detail.data,
            },
            status=status.HTTP_201_CREATED,
        )

    def _attach_image(self, temp_img, direct_validated, issue, report, user, title, description):
        if temp_img is not None:
            sig = dict(temp_img.visual_signature or {})
            sig.pop('_server_ai', None)
            temp_img.issue = issue
            temp_img.report = report
            temp_img.image_type = IssueImage.ImageType.REPORT_PHOTO
            temp_img.visual_signature = sig
            temp_img.caption = title[:255]
            temp_img.save(update_fields=['issue', 'report', 'image_type', 'visual_signature', 'caption'])
            return temp_img

        if direct_validated is not None:
            visual_sig = compute_visual_signature(
                direct_validated.raw_bytes,
                semantic_text=f'{title} {description}',
                include_gemini_embedding=False,
            )
            ext = direct_validated.image_format.lower()
            img_obj = IssueImage(
                issue=issue,
                report=report,
                uploaded_by=user,
                image_type=IssueImage.ImageType.REPORT_PHOTO,
                mime_type=direct_validated.mime_type,
                file_size=direct_validated.file_size,
                width=direct_validated.width,
                height=direct_validated.height,
                visual_signature=visual_sig,
                caption=title[:255],
            )
            img_obj.image.save(f'report.{ext}', ContentFile(direct_validated.raw_bytes), save=True)
            return img_obj
        return None

    @action(detail=True, methods=['post'], url_path='confirm')
    @transaction.atomic
    def confirm(self, request, pk=None):
        """Allow citizens to confirm an issue still exists or report that it appears fixed."""
        issue = self.get_object()
        serializer = IssueConfirmationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        conf, created = IssueConfirmation.objects.update_or_create(
            issue=issue,
            user=request.user,
            defaults={
                'confirmation_type': data['confirmation_type'],
                'note': data.get('note', ''),
                'latitude': data.get('latitude'),
                'longitude': data.get('longitude'),
            },
        )

        still_count = issue.confirmations.filter(
            confirmation_type=IssueConfirmation.ConfirmationType.STILL_EXISTS
        ).count()
        fixed_count = issue.confirmations.filter(
            confirmation_type=IssueConfirmation.ConfirmationType.REPORTED_FIXED
        ).count()
        issue.confirmation_still_exists_count = still_count
        issue.confirmation_fixed_count = fixed_count
        issue.save(update_fields=['confirmation_still_exists_count', 'confirmation_fixed_count', 'updated_at'])

        return Response(
            {
                'confirmation': {
                    'id': conf.id,
                    'confirmation_type': conf.confirmation_type,
                    'note': conf.note,
                    'created': created,
                },
                'confirmation_still_exists_count': still_count,
                'confirmation_fixed_count': fixed_count,
            },
            status=status.HTTP_200_OK,
        )


class MyReportsListView(generics.ListAPIView):
    """All IssueReport records submitted by the authenticated citizen (primary or linked duplicate)."""

    permission_classes = [permissions.IsAuthenticated]
    serializer_class = IssueReportSerializer

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False) or not self.request.user.is_authenticated:
            return IssueReport.objects.none()
        return (
            IssueReport.objects
            .filter(reporter=self.request.user)
            .select_related('issue', 'issue__department', 'reporter')
            .prefetch_related('images', 'issue__status_history', 'issue__status_history__changed_by')
            .order_by('-created_at')
        )


class CitizenDashboardSummaryView(APIView):
    """Citizen dashboard KPIs (total, pending, in progress, resolved)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        reports = IssueReport.objects.filter(reporter=request.user).select_related('issue')
        counts = reports.aggregate(
            total_reports=Count('id'),
            pending_count=Count(
                'id',
                filter=Q(issue__status__in=[IssueStatus.SUBMITTED, IssueStatus.VERIFIED, IssueStatus.ASSIGNED]),
            ),
            in_progress_count=Count('id', filter=Q(issue__status=IssueStatus.IN_PROGRESS)),
            resolved_count=Count('id', filter=Q(issue__status=IssueStatus.RESOLVED)),
            rejected_count=Count('id', filter=Q(issue__status=IssueStatus.REJECTED)),
            linked_duplicates_count=Count('id', filter=Q(is_primary=False)),
        )
        counts['confirmations_given'] = IssueConfirmation.objects.filter(user=request.user).count()
        return Response(counts, status=status.HTTP_200_OK)


class StaffOverviewView(APIView):
    """Government Staff dashboard overview metrics and breakdowns."""

    permission_classes = [IsGovernmentStaff]

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        qs = CivicIssue.objects.all()
        summary = qs.aggregate(
            total_issues=Count('id'),
            pending_count=Count(
                'id',
                filter=Q(status__in=[IssueStatus.SUBMITTED, IssueStatus.VERIFIED, IssueStatus.ASSIGNED]),
            ),
            submitted_count=Count('id', filter=Q(status=IssueStatus.SUBMITTED)),
            verified_count=Count('id', filter=Q(status=IssueStatus.VERIFIED)),
            assigned_count=Count('id', filter=Q(status=IssueStatus.ASSIGNED)),
            in_progress_count=Count('id', filter=Q(status=IssueStatus.IN_PROGRESS)),
            resolved_count=Count('id', filter=Q(status=IssueStatus.RESOLVED)),
            rejected_count=Count('id', filter=Q(status=IssueStatus.REJECTED)),
            high_priority_count=Count(
                'id',
                filter=Q(severity__in=['HIGH', 'CRITICAL']) & ~Q(status__in=[IssueStatus.RESOLVED, IssueStatus.REJECTED]),
            ),
            awaiting_ai_count=Count('id', filter=Q(ai_status=AiAnalysisStatus.AWAITING_AI)),
        )
        by_category = list(
            qs.values('category').annotate(count=Count('id')).order_by('-count')
        )
        by_department = list(
            qs.values('department__id', 'department__name', 'department__code')
            .annotate(count=Count('id'))
            .order_by('-count')
        )
        return Response({
            **summary,
            'duplicate_groups_count': DuplicateGroup.objects.count(),
            'by_category': by_category,
            'by_department': by_department,
        })


class StaffAssignIssueView(APIView):
    """Assign a civic issue to a municipal department and/or staff member."""

    permission_classes = [IsGovernmentStaff]

    @extend_schema(request=StaffAssignSerializer, responses=CivicIssueDetailSerializer)
    @transaction.atomic
    def post(self, request, pk: int):
        issue = get_object_or_404(CivicIssue, pk=pk)
        serializer = StaffAssignSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        department = data.get('department_id')
        staff = data.get('staff_id')
        note = data.get('note', '').strip()

        Assignment.objects.filter(issue=issue, is_active=True).update(is_active=False)
        assignment = Assignment.objects.create(
            issue=issue,
            department=department,
            staff=staff,
            assigned_by=request.user,
            note=note,
            is_active=True,
        )

        prev_status = issue.status
        issue.department = department
        issue.assigned_to = staff
        if issue.status in {IssueStatus.SUBMITTED, IssueStatus.VERIFIED}:
            issue.status = IssueStatus.ASSIGNED
        issue.save(update_fields=['department', 'assigned_to', 'status', 'updated_at'])

        target_desc = []
        if department:
            target_desc.append(department.name)
        if staff:
            target_desc.append(staff.user.display_name)
        audit_note = f'Assigned to {" — ".join(target_desc)}.'
        if note:
            audit_note += f' Note: {note}'

        StatusHistory.objects.create(
            issue=issue,
            from_status=prev_status,
            to_status=issue.status,
            changed_by=request.user,
            actor_role=request.user.role,
            note=audit_note,
            metadata={'assignment_id': assignment.id},
        )

        refreshed = CivicIssueViewSet.queryset.get(pk=issue.pk)
        return Response(CivicIssueDetailSerializer(refreshed, context={'request': request}).data)


class StaffUpdateStatusView(APIView):
    """Update official complaint status (Submitted -> Verified -> Assigned -> In Progress -> Resolved / Rejected)."""

    permission_classes = [IsGovernmentStaff]

    @extend_schema(request=StaffStatusUpdateSerializer, responses=CivicIssueDetailSerializer)
    @transaction.atomic
    def patch(self, request, pk: int):
        issue = get_object_or_404(CivicIssue, pk=pk)
        serializer = StaffStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        prev_status = issue.status
        new_status = data['status']
        note = data.get('note', '').strip()
        resolution_notes = data.get('resolution_notes', '').strip()

        issue.status = new_status
        if resolution_notes:
            issue.resolution_notes = resolution_notes
        if new_status == IssueStatus.RESOLVED and not issue.resolved_at:
            issue.resolved_at = timezone.now()
        elif new_status != IssueStatus.RESOLVED:
            issue.resolved_at = None
        issue.save(update_fields=['status', 'resolution_notes', 'resolved_at', 'updated_at'])

        # Reward citizen reporter trust metrics on verification/resolution
        if prev_status != new_status and new_status in {IssueStatus.VERIFIED, IssueStatus.RESOLVED}:
            profile = CitizenProfile.objects.filter(user=issue.created_by).first()
            if profile and prev_status == IssueStatus.SUBMITTED:
                profile.verified_reports_count += 1
                profile.trust_score = round(min(5.0, profile.trust_score + 0.1), 2)
                profile.save(update_fields=['verified_reports_count', 'trust_score', 'updated_at'])

        StatusHistory.objects.create(
            issue=issue,
            from_status=prev_status,
            to_status=new_status,
            changed_by=request.user,
            actor_role=request.user.role,
            note=note or f'Official status updated to {issue.get_status_display()}.',
            metadata={'resolution_notes': resolution_notes} if resolution_notes else {},
        )

        refreshed = CivicIssueViewSet.queryset.get(pk=issue.pk)
        return Response(CivicIssueDetailSerializer(refreshed, context={'request': request}).data)


class StaffResolutionProofView(APIView):
    """Upload proof-of-resolution photos and optionally mark the issue Resolved."""

    permission_classes = [IsGovernmentStaff]
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(request=StaffResolutionProofSerializer, responses=OpenApiTypes.OBJECT)
    @transaction.atomic
    def post(self, request, pk: int):
        issue = get_object_or_404(CivicIssue, pk=pk)
        serializer = StaffResolutionProofSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            validated = validate_and_inspect_image(data['image'])
        except ImageValidationError as exc:
            return Response({'image': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        ext = validated.image_format.lower()
        proof_img = IssueImage(
            issue=issue,
            uploaded_by=request.user,
            image_type=IssueImage.ImageType.PROOF_OF_RESOLUTION,
            mime_type=validated.mime_type,
            file_size=validated.file_size,
            width=validated.width,
            height=validated.height,
            caption=data.get('caption') or 'Proof of resolution',
        )
        proof_img.image.save(f'resolution.{ext}', ContentFile(validated.raw_bytes), save=True)

        prev_status = issue.status
        res_notes = data.get('resolution_notes', '').strip()
        if res_notes:
            issue.resolution_notes = res_notes
        if data.get('mark_resolved', True):
            issue.status = IssueStatus.RESOLVED
            issue.resolved_at = issue.resolved_at or timezone.now()
        issue.save(update_fields=['status', 'resolution_notes', 'resolved_at', 'updated_at'])

        StatusHistory.objects.create(
            issue=issue,
            from_status=prev_status,
            to_status=issue.status,
            changed_by=request.user,
            actor_role=request.user.role,
            note=res_notes or 'Staff uploaded proof-of-resolution photograph.',
            metadata={'proof_image_id': proof_img.id},
        )

        refreshed = CivicIssueViewSet.queryset.get(pk=issue.pk)
        return Response(
            {
                'proof_image': IssueImageSerializer(proof_img, context={'request': request}).data,
                'issue': CivicIssueDetailSerializer(refreshed, context={'request': request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class StaffRetryAiAnalysisView(APIView):
    """Re-run Gemini vision analysis on an issue (e.g. one submitted during Awaiting AI fallback)."""

    permission_classes = [IsGovernmentStaff]

    @extend_schema(request=None, responses=CivicIssueDetailSerializer)
    @transaction.atomic
    def post(self, request, pk: int):
        issue = get_object_or_404(CivicIssue, pk=pk)
        first_photo = issue.images.filter(image_type=IssueImage.ImageType.REPORT_PHOTO).first()
        if not first_photo or not first_photo.image:
            return Response(
                {'detail': 'No citizen report photograph found on this issue.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with first_photo.image.open('rb') as f:
            raw_bytes = f.read()

        ai_res = analyze_civic_image(
            image_bytes=raw_bytes,
            mime_type=first_photo.mime_type or 'image/jpeg',
            user_hint=issue.description,
        )
        if not ai_res.success:
            return Response(
                {
                    'detail': ai_res.error_message,
                    'error_code': ai_res.error_code,
                    'ai_status': ai_res.ai_status,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        analysis = ai_res.analysis or {}
        issue.ai_status = ai_res.ai_status
        issue.ai_analysis = analysis
        issue.ai_confidence = analysis.get('confidence')
        if analysis.get('recommended_action'):
            issue.recommended_action = analysis['recommended_action']
        issue.save(update_fields=['ai_status', 'ai_analysis', 'ai_confidence', 'recommended_action', 'updated_at'])

        StatusHistory.objects.create(
            issue=issue,
            from_status=issue.status,
            to_status=issue.status,
            changed_by=request.user,
            actor_role=request.user.role,
            note=f'Staff triggered Gemini AI re-analysis ({ai_res.ai_status}).',
            metadata={'model_name': ai_res.model_name},
        )

        refreshed = CivicIssueViewSet.queryset.get(pk=issue.pk)
        return Response(CivicIssueDetailSerializer(refreshed, context={'request': request}).data)


class StaffMergeDuplicateView(APIView):
    """Allow government staff to merge a duplicate issue into a canonical CivicIssue."""

    permission_classes = [IsGovernmentStaff]

    @extend_schema(request=StaffMergeDuplicateSerializer, responses=CivicIssueDetailSerializer)
    @transaction.atomic
    def post(self, request, pk: int):
        source_issue = get_object_or_404(CivicIssue, pk=pk)
        serializer = StaffMergeDuplicateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        canonical_id = serializer.validated_data['canonical_issue_id']
        if canonical_id == source_issue.id:
            return Response(
                {'detail': 'Cannot merge an issue into itself.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        canonical_issue = get_object_or_404(CivicIssue, pk=canonical_id)

        dist_m = round(
            haversine_distance_km(
                source_issue.latitude,
                source_issue.longitude,
                canonical_issue.latitude,
                canonical_issue.longitude,
            )
            * 1000.0,
            1,
        )

        dup_group = canonical_issue.duplicate_group
        if dup_group is None:
            dup_group = DuplicateGroup.objects.create(
                canonical_issue=canonical_issue,
                similarity_summary='Staff verified duplicate merge',
                member_count=canonical_issue.report_count + source_issue.report_count,
            )
            canonical_issue.duplicate_group = dup_group

        # Move reports and images onto canonical issue
        source_issue.reports.update(
            issue=canonical_issue,
            is_primary=False,
            link_type=IssueReport.LinkType.MERGED_DUPLICATE,
            distance_meters=dist_m,
        )
        source_issue.images.update(issue=canonical_issue)

        canonical_issue.report_count = canonical_issue.reports.count()
        canonical_issue.save(update_fields=['duplicate_group', 'report_count', 'updated_at'])

        dup_group.member_count = canonical_issue.report_count
        dup_group.save(update_fields=['member_count', 'updated_at'])

        prev_status = source_issue.status
        source_issue.status = IssueStatus.REJECTED
        source_issue.duplicate_group = dup_group
        source_issue.resolution_notes = f'Merged as duplicate into {canonical_issue.tracking_id}.'
        source_issue.save(update_fields=['status', 'duplicate_group', 'resolution_notes', 'updated_at'])

        StatusHistory.objects.create(
            issue=source_issue,
            from_status=prev_status,
            to_status=IssueStatus.REJECTED,
            changed_by=request.user,
            actor_role=request.user.role,
            note=serializer.validated_data.get('note') or f'Merged into canonical issue {canonical_issue.tracking_id}.',
            metadata={'canonical_tracking_id': canonical_issue.tracking_id},
        )
        StatusHistory.objects.create(
            issue=canonical_issue,
            from_status=canonical_issue.status,
            to_status=canonical_issue.status,
            changed_by=request.user,
            actor_role=request.user.role,
            note=f'Staff merged duplicate issue {source_issue.tracking_id} into this group.',
            metadata={'merged_tracking_id': source_issue.tracking_id},
        )

        refreshed = CivicIssueViewSet.queryset.get(pk=canonical_issue.pk)
        return Response(CivicIssueDetailSerializer(refreshed, context={'request': request}).data)

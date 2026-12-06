"""
Automated tests for CivicLens image validation, Gemini analysis & fallback,
5 km geospatial radius queries, multi-signal duplicate detection, citizen
confirmations, and government staff permissions/audit trail.
"""

from io import BytesIO
import shutil
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from PIL import Image, ImageDraw
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Department, GovernmentStaff, User
from issues.models import (
    AiAnalysisStatus,
    CivicIssue,
    DuplicateGroup,
    IssueCategory,
    IssueConfirmation,
    IssueImage,
    IssueReport,
    IssueSeverity,
    IssueStatus,
)
from issues.services.geospatial import build_postgis_dwithin_sql


def make_test_image_bytes(color=(60, 65, 72), draw_circle=True, fmt='JPEG') -> bytes:
    img = Image.new('RGB', (160, 120), color)
    draw = ImageDraw.Draw(img)
    if draw_circle:
        draw.ellipse([45, 30, 115, 90], fill=(25, 22, 20), outline=(220, 190, 80), width=3)
    else:
        draw.rectangle([20, 20, 140, 100], fill=(20, 140, 80))
    buf = BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


TEMP_MEDIA = tempfile.mkdtemp(prefix='civiclens_test_media_')


@override_settings(MEDIA_ROOT=TEMP_MEDIA)
class CivicLensWorkflowTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TEMP_MEDIA, ignore_errors=True)

    def setUp(self):
        self.dept_roads = Department.objects.create(name='Roads & Infrastructure', code='ROADS')
        self.dept_sanitation = Department.objects.create(name='Sanitation & Solid Waste', code='SANITATION')

        self.citizen = User.objects.create_user(
            username='citizen_one',
            email='citizen1@example.com',
            password='Password@123',
            role=User.Role.CITIZEN,
        )
        self.citizen_two = User.objects.create_user(
            username='citizen_two',
            email='citizen2@example.com',
            password='Password@123',
            role=User.Role.CITIZEN,
        )
        self.staff_user = User.objects.create_user(
            username='staff_one',
            email='staff1@civiclens.gov',
            password='Password@123',
            role=User.Role.STAFF,
        )
        self.staff = GovernmentStaff.objects.create(
            user=self.staff_user,
            department=self.dept_roads,
            employee_id='EMP-TEST-1',
            designation='Road Engineer',
        )

    def _auth_as(self, user: User):
        self.client.force_authenticate(user=user)

    def test_upload_validation_rejects_fake_image_bytes(self):
        self._auth_as(self.citizen)
        fake_file = SimpleUploadedFile('evil.jpg', b'<html>not an image</html>', content_type='image/jpeg')
        resp = self.client.post(reverse('analyze-image'), {'image': fake_file}, format='multipart')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('valid image', resp.data['detail'].lower())

    @override_settings(GEMINI_API_KEY='')
    def test_analyze_image_missing_key_triggers_graceful_manual_fallback(self):
        self._auth_as(self.citizen)
        img_file = SimpleUploadedFile('pothole.jpg', make_test_image_bytes(), content_type='image/jpeg')
        resp = self.client.post(reverse('analyze-image'), {'image': img_file}, format='multipart')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data['fallback_required'])
        self.assertEqual(resp.data['ai_status'], AiAnalysisStatus.AWAITING_AI)
        self.assertEqual(resp.data['error_code'], 'MISSING_API_KEY')
        self.assertIsNone(resp.data['analysis'])

        # Citizen can still submit manually and report is labeled AWAITING_AI
        create_resp = self.client.post(
            reverse('issue-list'),
            {
                'title': 'Pothole near Central Market',
                'description': 'Deep pothole in center lane reported manually.',
                'category': IssueCategory.POTHOLE,
                'severity': IssueSeverity.HIGH,
                'latitude': 12.9716,
                'longitude': 77.5946,
                'temp_image_id': resp.data['temp_image_id'],
            },
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_resp.data['issue']['ai_status'], AiAnalysisStatus.AWAITING_AI)
        self.assertEqual(create_resp.data['issue']['status'], IssueStatus.SUBMITTED)

    @override_settings(GEMINI_API_KEY='test-configured-key')
    @patch('issues.services.gemini_analyzer.genai.Client')
    def test_gemini_structured_json_analysis_and_non_civic_rejection(self, mock_client_cls):
        self._auth_as(self.citizen)

        # 1) Valid civic image
        valid_json = (
            '{"is_civic_issue": true, "is_clear_image": true, "issue_type": "POTHOLE", '
            '"title": "Large Asphalt Pothole", "description": "Deep crater on main road.", '
            '"severity": "HIGH", "department": "ROADS", '
            '"recommended_action": "Patch asphalt promptly.", "confidence": 0.93, "rejection_reason": ""}'
        )
        mock_instance = mock_client_cls.return_value
        mock_instance.models.generate_content.return_value = SimpleNamespace(text=valid_json)

        img_file = SimpleUploadedFile('pothole.jpg', make_test_image_bytes(), content_type='image/jpeg')
        resp = self.client.post(reverse('analyze-image'), {'image': img_file}, format='multipart')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertFalse(resp.data['fallback_required'])
        self.assertEqual(resp.data['ai_status'], AiAnalysisStatus.ANALYZED)
        self.assertEqual(resp.data['analysis']['issue_type'], 'POTHOLE')
        self.assertEqual(resp.data['analysis']['severity'], 'HIGH')

        # 2) Non-civic image flagged & blocked from false complaint creation
        non_civic_json = (
            '{"is_civic_issue": false, "is_clear_image": true, "issue_type": "NON_CIVIC", '
            '"title": "Indoor Selfie", "description": "Photo shows a person indoors.", '
            '"severity": "LOW", "department": "GENERAL", '
            '"recommended_action": "Upload an outdoor civic issue photo.", "confidence": 0.97, '
            '"rejection_reason": "Selfie detected, not a public civic problem."}'
        )
        mock_instance.models.generate_content.return_value = SimpleNamespace(text=non_civic_json)
        selfie_file = SimpleUploadedFile('selfie.jpg', make_test_image_bytes(draw_circle=False), content_type='image/jpeg')
        flag_resp = self.client.post(reverse('analyze-image'), {'image': selfie_file}, format='multipart')
        self.assertEqual(flag_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(flag_resp.data['ai_status'], AiAnalysisStatus.FLAGGED_UNCLEAR)

        blocked = self.client.post(
            reverse('issue-list'),
            {
                'title': 'Trying to submit selfie',
                'description': 'Should be blocked',
                'category': IssueCategory.OTHER,
                'severity': IssueSeverity.LOW,
                'latitude': 12.9716,
                'longitude': 77.5946,
                'temp_image_id': flag_resp.data['temp_image_id'],
            },
            format='json',
        )
        self.assertEqual(blocked.status_code, status.HTTP_400_BAD_REQUEST)

    def test_five_km_geospatial_search_and_duplicate_grouping(self):
        # Create canonical pothole at MG Road (12.9716, 77.5946)
        self._auth_as(self.citizen)
        pothole_bytes = make_test_image_bytes(color=(60, 65, 72), draw_circle=True)
        with override_settings(GEMINI_API_KEY=''):
            analyze = self.client.post(
                reverse('analyze-image'),
                {'image': SimpleUploadedFile('p1.jpg', pothole_bytes, content_type='image/jpeg')},
                format='multipart',
            )
            created_pothole = self.client.post(
                reverse('issue-list'),
                {
                    'title': 'Deep pothole near MG Road metro',
                    'description': 'Wide asphalt pothole filled with water near metro entrance',
                    'category': IssueCategory.POTHOLE,
                    'severity': IssueSeverity.HIGH,
                    'latitude': 12.9716,
                    'longitude': 77.5946,
                    'temp_image_id': analyze.data['temp_image_id'],
                },
                format='json',
            )
            self.assertEqual(created_pothole.status_code, status.HTTP_201_CREATED)
            pothole_id = created_pothole.data['issue']['id']

            # Create distant garbage issue ~15 km away (outside 5 km radius)
            far_analyze = self.client.post(
                reverse('analyze-image'),
                {'image': SimpleUploadedFile('far.jpg', make_test_image_bytes(draw_circle=False), content_type='image/jpeg')},
                format='multipart',
            )
            self.client.post(
                reverse('issue-list'),
                {
                    'title': 'Garbage dump Electronic City',
                    'description': 'Overflowing garbage far away',
                    'category': IssueCategory.GARBAGE,
                    'severity': IssueSeverity.MEDIUM,
                    'latitude': 12.8452,
                    'longitude': 77.6602,
                    'temp_image_id': far_analyze.data['temp_image_id'],
                },
                format='json',
            )

        # Verify 5 km nearby query includes MG Road issue and excludes 15 km Electronic City issue
        nearby_resp = self.client.get(reverse('issue-nearby'), {'lat': 12.9720, 'lng': 77.5950, 'radius_km': 5})
        self.assertEqual(nearby_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(nearby_resp.data['count'], 1)
        self.assertEqual(nearby_resp.data['results'][0]['id'], pothole_id)

        # Verify PostGIS SQL generator syntax as well
        where_sql, dist_sql = build_postgis_dwithin_sql()
        self.assertIn('ST_DWithin', where_sql)
        self.assertIn('geography', where_sql)
        self.assertIn('ST_Distance', dist_sql)

        # Citizen 2 checks duplicates for matching pothole 40m away -> should match
        self._auth_as(self.citizen_two)
        with override_settings(GEMINI_API_KEY=''):
            dup_analyze = self.client.post(
                reverse('analyze-image'),
                {'image': SimpleUploadedFile('p2.jpg', pothole_bytes, content_type='image/jpeg')},
                format='multipart',
            )
        dup_check = self.client.post(
            reverse('check-duplicates'),
            {
                'latitude': 12.9718,
                'longitude': 77.5948,
                'category': IssueCategory.POTHOLE,
                'title': 'Pothole outside MG Road metro',
                'description': 'Asphalt pothole with standing water near metro gate',
                'temp_image_id': dup_analyze.data['temp_image_id'],
            },
            format='json',
        )
        self.assertEqual(dup_check.status_code, status.HTTP_200_OK)
        self.assertEqual(dup_check.data['count'], 1)
        self.assertEqual(dup_check.data['candidates'][0]['id'], pothole_id)

        # Check that a GARBAGE report at the SAME GPS location is NOT falsely treated as a pothole duplicate
        non_dup_check = self.client.post(
            reverse('check-duplicates'),
            {
                'latitude': 12.9718,
                'longitude': 77.5948,
                'category': IssueCategory.GARBAGE,
                'title': 'Overflowing garbage bin',
                'description': 'Trash pile near curb',
            },
            format='json',
        )
        self.assertEqual(non_dup_check.status_code, status.HTTP_200_OK)
        self.assertEqual(non_dup_check.data['count'], 0)

        # Link Citizen 2's report to canonical pothole -> creates DuplicateGroup + individual IssueReport
        link_resp = self.client.post(
            reverse('issue-list'),
            {
                'title': 'Pothole outside MG Road metro',
                'description': 'Asphalt pothole with water',
                'category': IssueCategory.POTHOLE,
                'severity': IssueSeverity.HIGH,
                'latitude': 12.9718,
                'longitude': 77.5948,
                'temp_image_id': dup_analyze.data['temp_image_id'],
                'link_to_issue_id': pothole_id,
                'similarity_score': dup_check.data['candidates'][0]['similarity_score'],
            },
            format='json',
        )
        self.assertEqual(link_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(link_resp.data['linked_to_existing'])
        self.assertEqual(link_resp.data['issue']['report_count'], 2)
        self.assertEqual(DuplicateGroup.objects.count(), 1)
        self.assertEqual(IssueReport.objects.filter(issue_id=pothole_id).count(), 2)

    def test_citizen_confirmations_and_staff_permission_boundaries(self):
        issue = CivicIssue.objects.create(
            title='Broken Pole',
            description='Tilted pole',
            category=IssueCategory.BROKEN_ELECTRIC_POLE,
            severity=IssueSeverity.CRITICAL,
            latitude=12.97,
            longitude=77.59,
            created_by=self.citizen,
        )

        # Citizen can confirm still exists, then switch to fixed
        self._auth_as(self.citizen_two)
        c1 = self.client.post(
            reverse('issue-confirm', args=[issue.id]),
            {'confirmation_type': IssueConfirmation.ConfirmationType.STILL_EXISTS},
            format='json',
        )
        self.assertEqual(c1.status_code, status.HTTP_200_OK)
        self.assertEqual(c1.data['confirmation_still_exists_count'], 1)

        c2 = self.client.post(
            reverse('issue-confirm', args=[issue.id]),
            {'confirmation_type': IssueConfirmation.ConfirmationType.REPORTED_FIXED},
            format='json',
        )
        self.assertEqual(c2.data['confirmation_still_exists_count'], 0)
        self.assertEqual(c2.data['confirmation_fixed_count'], 1)

        # Citizen MUST be blocked from staff endpoints (403 Forbidden)
        forbidden_assign = self.client.post(
            reverse('staff-assign-issue', args=[issue.id]),
            {'department_id': self.dept_roads.id, 'staff_id': self.staff.id},
            format='json',
        )
        self.assertEqual(forbidden_assign.status_code, status.HTTP_403_FORBIDDEN)

        forbidden_status = self.client.patch(
            reverse('staff-update-status', args=[issue.id]),
            {'status': IssueStatus.RESOLVED},
            format='json',
        )
        self.assertEqual(forbidden_status.status_code, status.HTTP_403_FORBIDDEN)

        # Staff CAN assign, update status, and upload proof-of-resolution photo
        self._auth_as(self.staff_user)
        assign_resp = self.client.post(
            reverse('staff-assign-issue', args=[issue.id]),
            {'department_id': self.dept_roads.id, 'staff_id': self.staff.id, 'note': 'Urgent dispatch'},
            format='json',
        )
        self.assertEqual(assign_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(assign_resp.data['status'], IssueStatus.ASSIGNED)

        proof_resp = self.client.post(
            reverse('staff-resolution-proof', args=[issue.id]),
            {
                'image': SimpleUploadedFile('proof.png', make_test_image_bytes(fmt='PNG'), content_type='image/png'),
                'resolution_notes': 'Replaced damaged pole and secured cables.',
                'mark_resolved': True,
            },
            format='multipart',
        )
        self.assertEqual(proof_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(proof_resp.data['issue']['status'], IssueStatus.RESOLVED)
        self.assertEqual(
            IssueImage.objects.filter(issue=issue, image_type=IssueImage.ImageType.PROOF_OF_RESOLUTION).count(),
            1,
        )
        self.assertGreaterEqual(len(proof_resp.data['issue']['status_history']), 2)

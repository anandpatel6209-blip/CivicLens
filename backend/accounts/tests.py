"""Automated tests for CivicLens authentication, role enforcement, and profiles."""

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import Department, GovernmentStaff, User


class AuthAndPermissionsTests(APITestCase):
    def setUp(self):
        self.dept = Department.objects.create(name='Roads & Infrastructure', code='ROADS')
        self.staff_user = User.objects.create_user(
            username='roads_officer',
            email='roads@civiclens.gov',
            password='Password@123',
            role=User.Role.STAFF,
        )
        self.staff_profile = GovernmentStaff.objects.create(
            user=self.staff_user,
            department=self.dept,
            employee_id='EMP-001',
            designation='Inspector',
        )

    def test_citizen_registration_always_enforces_citizen_role(self):
        url = reverse('auth-register')
        payload = {
            'username': 'new_citizen',
            'email': 'citizen@example.com',
            'password': 'StrongPassword@123',
            'first_name': 'Asha',
            'role': 'STAFF',  # Attempted privilege escalation must be ignored
            'city': 'Bengaluru',
        }
        resp = self.client.post(url, payload, format='json')
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data['user']['role'], User.Role.CITIZEN)
        self.assertIn('access', resp.data)
        user = User.objects.get(username='new_citizen')
        self.assertEqual(user.role, User.Role.CITIZEN)
        self.assertFalse(user.is_government_staff)

    def test_staff_login_rejects_citizen_and_allows_staff(self):
        citizen = User.objects.create_user(
            username='normal_citizen',
            email='c1@example.com',
            password='Password@123',
            role=User.Role.CITIZEN,
        )
        staff_login_url = reverse('auth-staff-login')

        resp_citizen = self.client.post(
            staff_login_url,
            {'identifier': citizen.email, 'password': 'Password@123'},
            format='json',
        )
        self.assertEqual(resp_citizen.status_code, status.HTTP_403_FORBIDDEN)

        resp_staff = self.client.post(
            staff_login_url,
            {'identifier': self.staff_user.username, 'password': 'Password@123'},
            format='json',
        )
        self.assertEqual(resp_staff.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_staff.data['user']['role'], User.Role.STAFF)
        self.assertEqual(resp_staff.data['user']['staff_profile']['employee_id'], 'EMP-001')

    def test_profile_update_updates_citizen_fields(self):
        self.client.post(
            reverse('auth-register'),
            {
                'username': 'profile_user',
                'email': 'profile@example.com',
                'password': 'StrongPassword@123',
            },
            format='json',
        )
        login_resp = self.client.post(
            reverse('auth-login'),
            {'identifier': 'profile_user', 'password': 'StrongPassword@123'},
            format='json',
        )
        token = login_resp.data['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')

        patch_resp = self.client.patch(
            reverse('auth-me'),
            {'ward_or_area': 'Indiranagar', 'city': 'Bengaluru', 'phone_number': '9999988888'},
            format='json',
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data['citizen_profile']['ward_or_area'], 'Indiranagar')
        self.assertEqual(patch_resp.data['phone_number'], '9999988888')

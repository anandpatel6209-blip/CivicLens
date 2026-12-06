"""
Account, role, citizen profile, department, and government staff models for CivicLens.
"""

from django.contrib.auth.models import AbstractUser
from django.core.validators import MinValueValidator
from django.db import models


class User(AbstractUser):
    """Custom user model with explicit Citizen / Government Staff / Admin roles."""

    class Role(models.TextChoices):
        CITIZEN = 'CITIZEN', 'Citizen'
        STAFF = 'STAFF', 'Government Staff'
        ADMIN = 'ADMIN', 'Platform Admin'

    email = models.EmailField(unique=True, db_index=True)
    phone_number = models.CharField(max_length=20, blank=True)
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.CITIZEN,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-date_joined']
        indexes = [
            models.Index(fields=['role', 'is_active']),
        ]

    @property
    def is_citizen(self) -> bool:
        return self.role == self.Role.CITIZEN

    @property
    def is_government_staff(self) -> bool:
        return self.role in {self.Role.STAFF, self.Role.ADMIN} or self.is_superuser

    @property
    def display_name(self) -> str:
        full = self.get_full_name().strip()
        return full or self.username

    def __str__(self) -> str:
        return f'{self.display_name} ({self.role})'


class Department(models.Model):
    """Municipal / government department responsible for civic issue resolution."""

    name = models.CharField(max_length=120, unique=True)
    code = models.CharField(max_length=40, unique=True, db_index=True)
    description = models.TextField(blank=True)
    contact_email = models.EmailField(blank=True)
    contact_phone = models.CharField(max_length=24, blank=True)
    sla_hours = models.PositiveIntegerField(
        default=72,
        validators=[MinValueValidator(1)],
        help_text='Target service-level resolution window in hours.',
    )
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self) -> str:
        return f'{self.name} ({self.code})'


class CitizenProfile(models.Model):
    """Extended profile and civic reputation details for citizen accounts."""

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='citizen_profile',
    )
    address = models.CharField(max_length=255, blank=True)
    ward_or_area = models.CharField(max_length=120, blank=True)
    city = models.CharField(max_length=100, blank=True)
    trust_score = models.FloatField(default=1.0, validators=[MinValueValidator(0.0)])
    verified_reports_count = models.PositiveIntegerField(default=0)
    email_notifications = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'CitizenProfile({self.user.username})'


class GovernmentStaff(models.Model):
    """Authorized municipal / government staff member tied to a Department."""

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='staff_profile',
    )
    department = models.ForeignKey(
        Department,
        on_delete=models.PROTECT,
        related_name='staff_members',
    )
    employee_id = models.CharField(max_length=40, unique=True, db_index=True)
    designation = models.CharField(max_length=120)
    assigned_zone = models.CharField(max_length=120, blank=True)
    can_assign_issues = models.BooleanField(default=True)
    can_resolve_issues = models.BooleanField(default=True)
    is_active_duty = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = 'Government staff'
        ordering = ['department__name', 'user__first_name', 'user__username']

    def __str__(self) -> str:
        return f'{self.user.display_name} — {self.designation} ({self.department.code})'

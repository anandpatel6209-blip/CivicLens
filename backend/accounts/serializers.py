"""
Serializers for CivicLens authentication, user profiles, departments, and staff.
"""

from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken

from .models import CitizenProfile, Department, GovernmentStaff, User


class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = (
            'id',
            'name',
            'code',
            'description',
            'contact_email',
            'contact_phone',
            'sla_hours',
            'is_active',
        )


class CitizenProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = CitizenProfile
        fields = (
            'address',
            'ward_or_area',
            'city',
            'trust_score',
            'verified_reports_count',
            'email_notifications',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('trust_score', 'verified_reports_count', 'created_at', 'updated_at')


class GovernmentStaffSerializer(serializers.ModelSerializer):
    department = DepartmentSerializer(read_only=True)
    display_name = serializers.CharField(source='user.display_name', read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)

    class Meta:
        model = GovernmentStaff
        fields = (
            'id',
            'employee_id',
            'designation',
            'assigned_zone',
            'department',
            'display_name',
            'username',
            'email',
            'can_assign_issues',
            'can_resolve_issues',
            'is_active_duty',
        )


class UserSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(read_only=True)
    citizen_profile = CitizenProfileSerializer(read_only=True)
    staff_profile = GovernmentStaffSerializer(read_only=True)

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'display_name',
            'phone_number',
            'role',
            'date_joined',
            'citizen_profile',
            'staff_profile',
        )
        read_only_fields = ('id', 'username', 'role', 'date_joined')


class CitizenRegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    phone_number = serializers.CharField(max_length=20, required=False, allow_blank=True, default='')
    address = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')
    ward_or_area = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default='')

    def validate_username(self, value: str) -> str:
        clean = value.strip()
        if User.objects.filter(username__iexact=clean).exists():
            raise serializers.ValidationError('This username is already taken.')
        return clean

    def validate_email(self, value: str) -> str:
        clean = value.strip().lower()
        if User.objects.filter(email__iexact=clean).exists():
            raise serializers.ValidationError('An account with this email already exists.')
        return clean

    def validate_password(self, value: str) -> str:
        validate_password(value)
        return value

    @transaction.atomic
    def create(self, validated_data):
        user = User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=validated_data.get('first_name', '').strip(),
            last_name=validated_data.get('last_name', '').strip(),
            phone_number=validated_data.get('phone_number', '').strip(),
            role=User.Role.CITIZEN,  # Strictly enforce citizen role on self-registration
        )
        CitizenProfile.objects.create(
            user=user,
            address=validated_data.get('address', '').strip(),
            ward_or_area=validated_data.get('ward_or_area', '').strip(),
            city=validated_data.get('city', '').strip(),
        )
        return user


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(
        help_text='Username or email address.',
        required=False,
    )
    username = serializers.CharField(required=False)
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        identifier = (attrs.get('identifier') or attrs.get('username') or '').strip()
        password = attrs.get('password') or ''
        if not identifier or not password:
            raise serializers.ValidationError({'detail': 'Username/email and password are required.'})

        user_obj = User.objects.filter(email__iexact=identifier).first()
        auth_username = user_obj.username if user_obj else identifier
        user = authenticate(username=auth_username, password=password)
        if not user:
            raise serializers.ValidationError({'detail': 'Invalid credentials. Please check your login details.'})
        if not user.is_active:
            raise serializers.ValidationError({'detail': 'This account has been deactivated.'})

        attrs['user'] = user
        return attrs


class ProfileUpdateSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    phone_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    email = serializers.EmailField(required=False)
    address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    ward_or_area = serializers.CharField(max_length=120, required=False, allow_blank=True)
    city = serializers.CharField(max_length=100, required=False, allow_blank=True)
    email_notifications = serializers.BooleanField(required=False)

    def validate_email(self, value: str) -> str:
        clean = value.strip().lower()
        user = self.context['request'].user
        if User.objects.filter(email__iexact=clean).exclude(pk=user.pk).exists():
            raise serializers.ValidationError('Another account already uses this email.')
        return clean

    @transaction.atomic
    def update(self, instance: User, validated_data):
        for field in ('first_name', 'last_name', 'phone_number', 'email'):
            if field in validated_data:
                setattr(instance, field, validated_data[field].strip() if isinstance(validated_data[field], str) else validated_data[field])
        instance.save()

        if instance.is_citizen:
            profile, _ = CitizenProfile.objects.get_or_create(user=instance)
            for field in ('address', 'ward_or_area', 'city', 'email_notifications'):
                if field in validated_data:
                    val = validated_data[field]
                    setattr(profile, field, val.strip() if isinstance(val, str) else val)
            profile.save()
        return instance


def build_auth_response(user: User) -> dict:
    refresh = RefreshToken.for_user(user)
    refresh['role'] = user.role
    return {
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'user': UserSerializer(user).data,
    }


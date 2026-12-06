"""
API views for authentication, profile management, departments, and government staff lists.
"""

from drf_spectacular.utils import extend_schema
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Department, GovernmentStaff
from .permissions import IsGovernmentStaff
from .serializers import (
    CitizenRegisterSerializer,
    DepartmentSerializer,
    GovernmentStaffSerializer,
    LoginSerializer,
    ProfileUpdateSerializer,
    UserSerializer,
    build_auth_response,
)


class CitizenRegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(request=CitizenRegisterSerializer, responses=UserSerializer)
    def post(self, request):
        serializer = CitizenRegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(build_auth_response(user), status=status.HTTP_201_CREATED)


class CitizenLoginView(APIView):
    permission_classes = [permissions.AllowAny]

    @extend_schema(request=LoginSerializer, responses=UserSerializer)
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data['user']
        return Response(build_auth_response(user), status=status.HTTP_200_OK)


class StaffLoginView(APIView):
    """Dedicated login endpoint for Government Staff and Admin accounts."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(request=LoginSerializer, responses=UserSerializer)
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data['user']
        if not user.is_government_staff:
            return Response(
                {
                    'detail': (
                        'This portal is reserved for authorized government staff. '
                        'Please use the Citizen Login page instead.'
                    )
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(build_auth_response(user), status=status.HTTP_200_OK)


class CurrentUserProfileView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=UserSerializer)
    def get(self, request):
        return Response(UserSerializer(request.user).data, status=status.HTTP_200_OK)

    @extend_schema(request=ProfileUpdateSerializer, responses=UserSerializer)
    def patch(self, request):
        serializer = ProfileUpdateSerializer(
            instance=request.user,
            data=request.data,
            partial=True,
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data, status=status.HTTP_200_OK)


class DepartmentListView(generics.ListAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = DepartmentSerializer
    pagination_class = None

    def get_queryset(self):
        return Department.objects.filter(is_active=True).order_by('name')


class GovernmentStaffListView(generics.ListAPIView):
    permission_classes = [IsGovernmentStaff]
    serializer_class = GovernmentStaffSerializer
    pagination_class = None

    def get_queryset(self):
        qs = GovernmentStaff.objects.filter(is_active_duty=True).select_related('user', 'department')
        dept_id = self.request.query_params.get('department')
        if dept_id:
            qs = qs.filter(department_id=dept_id)
        return qs

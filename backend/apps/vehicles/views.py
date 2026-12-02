from django.db.models.deletion import ProtectedError
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import RentalShop
from apps.accounts.permissions import IsApprovedShopOwner, is_platform_admin

from .models import Vehicle
from .permissions import VehicleAccessPermission
from .serializers import VehicleSerializer


class VehicleViewSet(viewsets.ModelViewSet):
    serializer_class = VehicleSerializer
    permission_classes = [VehicleAccessPermission]
    filterset_fields = {
        'category': ('exact',),
        'brand': ('exact',),
        'is_available': ('exact',),
        'daily_price': ('gte', 'lte'),
    }
    search_fields = ('name', 'brand', 'description', 'shop__shop_name')
    ordering_fields = ('daily_price', 'created_at', 'name')
    ordering = ('-created_at',)

    def get_queryset(self):
        vehicles = Vehicle.objects.select_related('shop', 'shop__owner').prefetch_related('images')
        user = self.request.user
        if is_platform_admin(user):
            return vehicles

        shop = RentalShop.objects.filter(
            owner=user,
            approval_status=RentalShop.ApprovalStatus.APPROVED,
        ).first() if user.is_authenticated and user.role == 'SHOP_OWNER' else None

        if self.action == 'mine':
            return vehicles.filter(shop=shop) if shop else vehicles.none()

        if shop and self.action in ('retrieve', 'update', 'partial_update', 'destroy'):
            return vehicles.filter(shop=shop)

        return vehicles.filter(
            is_active=True,
            is_available=True,
            shop__approval_status=RentalShop.ApprovalStatus.APPROVED,
        )

    def perform_create(self, serializer):
        user = self.request.user
        if is_platform_admin(user):
            shop_id = serializer.validated_data.get('shop_id')
            if not shop_id:
                raise serializers.ValidationError({'shop_id': 'Choose a rental shop for this vehicle.'})
            try:
                shop = RentalShop.objects.get(pk=shop_id)
            except RentalShop.DoesNotExist:
                raise serializers.ValidationError({'shop_id': 'Rental shop not found.'}) from None
        else:
            shop = RentalShop.objects.get(
                owner=user,
                approval_status=RentalShop.ApprovalStatus.APPROVED,
            )
        serializer.save(shop=shop)

    def destroy(self, request, *args, **kwargs):
        vehicle = self.get_object()
        try:
            self.perform_destroy(vehicle)
        except ProtectedError:
            return Response(
                {'detail': 'This vehicle has booking history and cannot be deleted.'},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=False,
        methods=['get'],
        permission_classes=[IsAuthenticated, IsApprovedShopOwner],
    )
    def mine(self, request):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        return Response(self.get_serializer(queryset, many=True).data)

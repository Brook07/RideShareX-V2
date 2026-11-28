from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.accounts.permissions import IsApprovedShopOwner, is_platform_admin
from apps.accounts.models import RentalShop


class VehicleAccessPermission(BasePermission):
    message = 'Only approved rental shop owners can manage their own vehicles.'

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return IsApprovedShopOwner().has_permission(request, view)

    def has_object_permission(self, request, view, vehicle):
        if is_platform_admin(request.user):
            return True
        owns_approved_shop = (
            request.user.is_authenticated
            and request.user.role == 'SHOP_OWNER'
            and vehicle.shop.owner_id == request.user.pk
            and vehicle.shop.approval_status == RentalShop.ApprovalStatus.APPROVED
        )
        if request.method in SAFE_METHODS:
            return owns_approved_shop or (
                vehicle.is_active
                and vehicle.shop.approval_status == RentalShop.ApprovalStatus.APPROVED
            )
        return owns_approved_shop

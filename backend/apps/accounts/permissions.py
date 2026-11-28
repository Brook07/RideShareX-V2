from rest_framework.permissions import BasePermission

from .models import RentalShop


def is_platform_admin(user):
    return bool(user and user.is_authenticated and (user.is_staff or user.is_superuser))


class IsPlatformAdmin(BasePermission):
    message = 'Platform administrator access is required.'

    def has_permission(self, request, view):
        return is_platform_admin(request.user)


class IsApprovedShopOwner(BasePermission):
    message = 'An approved rental shop is required to manage vehicle listings.'

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated and (
                is_platform_admin(user)
                or user.role == 'SHOP_OWNER'
                and RentalShop.objects.filter(owner=user, approval_status=RentalShop.ApprovalStatus.APPROVED).exists()
            )
        )

    def has_object_permission(self, request, view, obj):
        if is_platform_admin(request.user):
            return True
        shop = getattr(obj, 'shop', None) or getattr(obj, 'rental_shop', None)
        return bool(shop and shop.owner_id == request.user.pk and shop.approval_status == RentalShop.ApprovalStatus.APPROVED)

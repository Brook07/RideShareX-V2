from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.utils import timezone

from .models import RentalShop, User


@admin.register(User)
class RideShareXUserAdmin(UserAdmin):
    list_display = ('username', 'email', 'role', 'is_staff', 'is_active', 'is_verified')
    list_filter = ('role', 'is_staff', 'is_superuser', 'is_active', 'is_verified')
    search_fields = ('username', 'email', 'first_name', 'last_name')
    fieldsets = UserAdmin.fieldsets + (
        ('RideShareX profile', {'fields': ('role', 'phone_number', 'profile_picture', 'google_sub', 'google_picture_url', 'is_verified')}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ('RideShareX profile', {'fields': ('email', 'role', 'phone_number', 'is_verified')}),
    )


@admin.action(description='Approve selected rental shops')
def approve_shops(modeladmin, request, queryset):
    for shop in queryset.select_related('owner'):
        shop.approval_status = RentalShop.ApprovalStatus.APPROVED
        shop.verified_by = request.user
        shop.reviewed_at = timezone.now()
        shop.save(update_fields=['approval_status', 'verified_by', 'reviewed_at', 'updated_at'])
        shop.owner.role = 'SHOP_OWNER'
        shop.owner.save(update_fields=['role'])


@admin.action(description='Reject selected rental shops')
def reject_shops(modeladmin, request, queryset):
    for shop in queryset.select_related('owner'):
        shop.approval_status = RentalShop.ApprovalStatus.REJECTED
        shop.verified_by = request.user
        shop.reviewed_at = timezone.now()
        shop.save(update_fields=['approval_status', 'verified_by', 'reviewed_at', 'updated_at'])
        shop.owner.role = 'CUSTOMER'
        shop.owner.save(update_fields=['role'])


@admin.register(RentalShop)
class RentalShopAdmin(admin.ModelAdmin):
    list_display = ('shop_name', 'owner', 'approval_status', 'created_at', 'reviewed_at', 'verified_by')
    list_filter = ('approval_status', 'created_at', 'reviewed_at')
    search_fields = ('shop_name', 'owner__email', 'owner__first_name', 'business_registration_number')
    readonly_fields = ('created_at', 'updated_at', 'approval_status', 'reviewed_at', 'verified_by')
    actions = (approve_shops, reject_shops)

from django.contrib import admin

from .models import Vehicle, VehicleImage


class VehicleImageInline(admin.TabularInline):
    model = VehicleImage
    extra = 0


@admin.register(Vehicle)
class VehicleAdmin(admin.ModelAdmin):
    list_display = ('name', 'brand', 'model', 'category', 'shop', 'daily_price', 'pricing_unit', 'is_available', 'is_active', 'created_at')
    list_filter = ('category', 'fuel_type', 'transmission', 'is_available', 'is_active', 'shop__approval_status')
    search_fields = ('name', 'brand', 'model', 'registration_number', 'shop__shop_name')
    readonly_fields = ('created_at', 'updated_at')
    inlines = (VehicleImageInline,)


@admin.register(VehicleImage)
class VehicleImageAdmin(admin.ModelAdmin):
    list_display = ('vehicle', 'position', 'alt_text')
    search_fields = ('vehicle__name', 'vehicle__shop__shop_name')

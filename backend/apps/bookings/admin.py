from django.contrib import admin

from .models import Booking


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ('id', 'vehicle', 'customer', 'starts_at', 'ends_at', 'status', 'expires_at')
    list_filter = ('status', 'vehicle__category')
    search_fields = ('vehicle__name', 'vehicle__brand', 'customer__email')
    readonly_fields = ('created_at', 'updated_at', 'responded_at', 'cancelled_at')

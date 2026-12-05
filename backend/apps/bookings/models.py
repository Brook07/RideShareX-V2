from django.conf import settings
from django.db import models


class Booking(models.Model):
    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending'
        APPROVED = 'approved', 'Approved; awaiting payment'
        CONFIRMED = 'confirmed', 'Confirmed'
        ONGOING = 'ongoing', 'Ongoing'
        REJECTED = 'rejected', 'Rejected'
        CANCELLED = 'cancelled', 'Cancelled'
        EXPIRED = 'expired', 'Expired'
        COMPLETED = 'completed', 'Completed'

    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='vehicle_bookings',
    )
    vehicle = models.ForeignKey(
        'vehicles.Vehicle',
        on_delete=models.PROTECT,
        related_name='bookings',
    )
    starts_at = models.DateTimeField(db_index=True)
    ends_at = models.DateTimeField(db_index=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING, db_index=True)
    expires_at = models.DateTimeField(db_index=True)
    payment_expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    quoted_price = models.DecimalField(max_digits=10, decimal_places=2)
    customer_note = models.CharField(max_length=500, blank=True)
    owner_response_note = models.CharField(max_length=500, blank=True)
    responded_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['vehicle', 'status', 'starts_at', 'ends_at']),
            models.Index(fields=['customer', 'status', 'created_at']),
        ]

    def __str__(self):
        return f'{self.vehicle} booking #{self.pk} ({self.status})'


class BookingNotification(models.Model):
    class Event(models.TextChoices):
        REQUESTED = 'requested', 'Booking requested'
        APPROVED = 'approved', 'Booking approved; payment required'
        CONFIRMED = 'confirmed', 'Booking confirmed'
        REJECTED = 'rejected', 'Booking rejected'
        CANCELLED = 'cancelled', 'Booking cancelled'
        COMPLETED = 'completed', 'Rental completed'
        PAYMENT_EXPIRED = 'payment_expired', 'Payment window expired'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='booking_notifications')
    booking = models.ForeignKey(Booking, on_delete=models.CASCADE, related_name='notifications')
    event = models.CharField(max_length=16, choices=Event.choices)
    title = models.CharField(max_length=160)
    message = models.CharField(max_length=500)
    is_read = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['user', 'booking', 'event'], name='unique_booking_notification_event')]

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.vehicles.models import Vehicle

from .models import Booking, BookingNotification
from .notifications import notify_booking


def sync_vehicle_availability(vehicle):
    has_reserved_dates = Booking.objects.filter(
        vehicle=vehicle,
        status__in=(Booking.Status.CONFIRMED, Booking.Status.ONGOING),
    ).exists()
    available = not has_reserved_dates
    if vehicle.is_available != available:
        vehicle.is_available = available
        vehicle.save(update_fields=['is_available', 'updated_at'])


def confirm_booking_after_payment(payment_id):
    from apps.payments.models import Payment

    try:
        vehicle_id = Payment.objects.values_list('booking__vehicle_id', flat=True).get(pk=payment_id)
    except Payment.DoesNotExist:
        raise ValidationError({'payment': 'Payment attempt not found.'}) from None

    with transaction.atomic():
        vehicle = Vehicle.objects.select_for_update().get(pk=vehicle_id)
        booking = Booking.objects.select_for_update().select_related(
            'customer', 'vehicle__shop__owner',
        ).get(vehicle=vehicle, payments__pk=payment_id)
        payment = Payment.objects.select_for_update().get(pk=payment_id, booking=booking)

        if payment.status != Payment.Status.SUCCESS or payment.verified_at is None:
            raise ValidationError({'payment': 'Only a successfully verified payment can confirm a booking.'})
        if payment.amount != booking.quoted_price:
            raise ValidationError({'payment': 'Payment amount does not match the booking quote.'})
        if booking.status == Booking.Status.CONFIRMED:
            return booking
        if booking.status != Booking.Status.APPROVED:
            raise ValidationError({'status': 'Only an approved booking can be confirmed after payment.'})

        now = timezone.now()
        if (
            payment.expires_at <= now
            or booking.payment_expires_at is None
            or booking.payment_expires_at <= now
            or booking.starts_at <= now
        ):
            raise ValidationError({'status': 'The booking payment window has expired.'})

        conflict = Booking.objects.select_for_update().filter(
            vehicle=vehicle,
            status__in=(Booking.Status.APPROVED, Booking.Status.CONFIRMED, Booking.Status.ONGOING),
            starts_at__lt=booking.ends_at,
            ends_at__gt=booking.starts_at,
        ).exclude(pk=booking.pk).exists()
        if conflict:
            raise ValidationError({'status': 'Another booking now reserves these dates.'})

        booking.status = Booking.Status.CONFIRMED
        booking.save(update_fields=['status', 'updated_at'])
        vehicle.is_available = False
        vehicle.save(update_fields=['is_available', 'updated_at'])
        notify_booking(booking, BookingNotification.Event.CONFIRMED, [booking.customer, booking.vehicle.shop.owner])
        return booking

import logging

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.template.loader import render_to_string

from .models import BookingNotification

logger = logging.getLogger(__name__)


def notify_booking(booking, event, recipients):
    """Create one in-app notification and queue best-effort email per recipient."""
    labels = {
        BookingNotification.Event.REQUESTED: ('New booking request', 'A customer requested this vehicle.'),
        BookingNotification.Event.APPROVED: ('Booking approved; payment required', 'The rental shop approved your booking. Complete payment before the payment deadline.'),
        BookingNotification.Event.CONFIRMED: ('Booking confirmed', 'Your booking has been confirmed.'),
        BookingNotification.Event.REJECTED: ('Booking declined', 'The rental shop declined your request.'),
        BookingNotification.Event.CANCELLED: ('Booking cancelled', 'This booking was cancelled.'),
        BookingNotification.Event.COMPLETED: ('Rental completed', 'This rental is complete.'),
        BookingNotification.Event.PAYMENT_EXPIRED: ('Payment window expired', 'The approved booking expired because payment was not completed in time.'),
    }
    title, message = labels[event]
    targets = []
    for user in recipients:
        notification, created = BookingNotification.objects.get_or_create(
            user=user, booking=booking, event=event,
            defaults={'title': title, 'message': message},
        )
        if created:
            targets.append(user)
    if targets:
        transaction.on_commit(lambda: _send_emails(booking, event, targets))


def _send_emails(booking, event, recipients):
    for recipient in recipients:
        if not recipient.email:
            continue
        context = {'booking': booking, 'recipient': recipient, 'event': event, 'site_name': 'RideShareX'}
        try:
            send_mail(
                subject=f"RideShareX · {BookingNotification.Event(event).label} · Booking #{booking.pk}",
                message=render_to_string('bookings/email.txt', context),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[recipient.email],
                fail_silently=False,
            )
        except Exception:
            logger.exception('Could not send booking notification email for booking %s', booking.pk)

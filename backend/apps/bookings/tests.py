from datetime import datetime, timedelta
from urllib.parse import urlencode
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase
from django.test.utils import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.accounts.models import RentalShop
from apps.payments.models import Payment
from apps.vehicles.models import Vehicle

from .models import Booking, BookingNotification
from .services import confirm_booking_after_payment
from .views import refresh_booking_statuses

User = get_user_model()


class BookingApiTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username='owner@example.com', email='owner@example.com', password='StrongPass123!', role='SHOP_OWNER'
        )
        self.other_owner = User.objects.create_user(
            username='other@example.com', email='other@example.com', password='StrongPass123!', role='SHOP_OWNER'
        )
        self.customer = User.objects.create_user(
            username='customer@example.com', email='customer@example.com', password='StrongPass123!', role='CUSTOMER'
        )
        self.shop = self.make_shop(self.owner, 'Owner Rentals')
        self.other_shop = self.make_shop(self.other_owner, 'Other Rentals')
        self.vehicle = Vehicle.objects.create(
            shop=self.shop,
            name='City Car',
            brand='Honda',
            category='car',
            daily_price='50.00',
            description='A comfortable rental car.',
        )
        self.other_vehicle = Vehicle.objects.create(
            shop=self.other_shop,
            name='Other Car',
            brand='Toyota',
            category='car',
            daily_price='45.00',
            description='A second rental car.',
        )
        self.client = APIClient()
        self.starts_at = timezone.now() + timedelta(days=2)
        self.ends_at = self.starts_at + timedelta(days=2)

    def make_shop(self, owner, name):
        return RentalShop.objects.create(
            owner=owner,
            shop_name=name,
            contact_number='+977 9800000000',
            address='Kathmandu, Nepal',
            business_registration_number=f'REG-{owner.pk}',
            approval_status=RentalShop.ApprovalStatus.APPROVED,
        )

    def request_data(self, vehicle=None, **overrides):
        return {
            'vehicle_id': vehicle or self.vehicle.pk,
            'starts_at': self.starts_at.isoformat(),
            'ends_at': self.ends_at.isoformat(),
            **overrides,
        }

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def create_approved_booking(self):
        self.authenticate(self.customer)
        created = self.client.post('/api/bookings/', self.request_data(), format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.authenticate(self.owner)
        approved = self.client.post(f"/api/bookings/{created.data['id']}/accept/", {}, format='json')
        self.assertEqual(approved.status_code, status.HTTP_200_OK, approved.data)
        return Booking.objects.get(pk=approved.data['id'])

    def create_payment(self, booking, **overrides):
        values = {
            'booking': booking,
            'transaction_uuid': uuid4().hex,
            'amount': booking.quoted_price,
            'expires_at': timezone.now() + timedelta(minutes=15),
        }
        values.update(overrides)
        return Payment.objects.create(**values)

    def test_customer_can_create_and_cancel_booking_request(self):
        self.authenticate(self.customer)
        response = self.client.post('/api/bookings/', self.request_data(), format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        booking = Booking.objects.get(pk=response.data['id'])
        self.assertEqual(booking.status, Booking.Status.PENDING)
        self.assertAlmostEqual((booking.expires_at - booking.created_at).total_seconds(), 300, delta=2)
        self.assertEqual(str(booking.quoted_price), '100.00')
        self.assertTrue(response.data['can_cancel'])
        self.assertEqual(BookingNotification.objects.filter(booking=booking, event='requested').count(), 2)

        response = self.client.post(f'/api/bookings/{booking.pk}/cancel/', {}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        booking.refresh_from_db()
        self.assertEqual(booking.status, Booking.Status.CANCELLED)
        self.assertEqual(self.client.get('/api/bookings/mine/').data[0]['status'], Booking.Status.CANCELLED)

    def test_overlapping_requests_conflict_and_owner_can_accept(self):
        self.authenticate(self.customer)
        created = self.client.post('/api/bookings/', self.request_data(), format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        conflict = self.client.post('/api/bookings/', self.request_data(), format='json')
        self.assertEqual(conflict.status_code, status.HTTP_409_CONFLICT)

        self.authenticate(self.owner)
        listed = self.client.get('/api/bookings/owner/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(len(listed.data), 1)
        accepted = self.client.post(f"/api/bookings/{created.data['id']}/accept/", {}, format='json')
        self.assertEqual(accepted.status_code, status.HTTP_200_OK, accepted.data)
        self.assertEqual(accepted.data['status'], Booking.Status.APPROVED)
        self.assertAlmostEqual(
            (timezone.datetime.fromisoformat(accepted.data['payment_expires_at']) - timezone.now()).total_seconds(),
            900,
            delta=2,
        )
        self.vehicle.refresh_from_db()
        self.assertTrue(self.vehicle.is_available)

    def test_approved_booking_blocks_an_overlapping_request(self):
        self.create_approved_booking()

        self.authenticate(self.customer)
        overlapping = self.client.post('/api/bookings/', self.request_data(), format='json')

        self.assertEqual(overlapping.status_code, status.HTTP_409_CONFLICT)

    def test_only_verified_successful_matching_payment_confirms_approved_booking_once(self):
        booking = self.create_approved_booking()
        payment = self.create_payment(booking)

        with self.assertRaises(ValidationError):
            confirm_booking_after_payment(payment.pk)

        payment.status = Payment.Status.SUCCESS
        payment.verified_at = timezone.now()
        payment.amount = booking.quoted_price + 1
        payment.save(update_fields=['status', 'verified_at', 'amount', 'updated_at'])
        with self.assertRaises(ValidationError):
            confirm_booking_after_payment(payment.pk)
        booking.refresh_from_db()
        self.assertEqual(booking.status, Booking.Status.APPROVED)

        payment.amount = booking.quoted_price
        payment.save(update_fields=['amount', 'updated_at'])
        confirmed = confirm_booking_after_payment(payment.pk)
        repeated = confirm_booking_after_payment(payment.pk)
        self.assertEqual(confirmed.status, Booking.Status.CONFIRMED)
        self.assertEqual(repeated.status, Booking.Status.CONFIRMED)
        self.assertEqual(BookingNotification.objects.filter(
            booking=booking,
            user=self.customer,
            event=BookingNotification.Event.CONFIRMED,
        ).count(), 1)
        self.vehicle.refresh_from_db()
        self.assertFalse(self.vehicle.is_available)

    def test_expired_approval_expires_active_payment_and_releases_dates_once(self):
        booking = self.create_approved_booking()
        payment = self.create_payment(booking, status=Payment.Status.VERIFICATION_REQUIRED)
        booking.payment_expires_at = timezone.now() - timedelta(seconds=1)
        booking.save(update_fields=['payment_expires_at'])

        refresh_booking_statuses(self.vehicle.pk)
        refresh_booking_statuses(self.vehicle.pk)
        booking.refresh_from_db()
        payment.refresh_from_db()

        self.assertEqual(booking.status, Booking.Status.EXPIRED)
        self.assertEqual(payment.status, Payment.Status.EXPIRED)
        self.assertEqual(BookingNotification.objects.filter(
            booking=booking,
            user=self.customer,
            event=BookingNotification.Event.PAYMENT_EXPIRED,
        ).count(), 1)
        self.authenticate(self.customer)
        replacement = self.client.post('/api/bookings/', self.request_data(), format='json')
        self.assertEqual(replacement.status_code, status.HTTP_201_CREATED, replacement.data)

    def test_cancelled_booking_cannot_be_confirmed_and_successful_payment_is_preserved(self):
        booking = self.create_approved_booking()
        payment = self.create_payment(
            booking,
            status=Payment.Status.SUCCESS,
            verified_at=timezone.now(),
        )
        self.authenticate(self.customer)
        cancelled = self.client.post(f'/api/bookings/{booking.pk}/cancel/', {}, format='json')
        self.assertEqual(cancelled.status_code, status.HTTP_200_OK)

        with self.assertRaises(ValidationError):
            confirm_booking_after_payment(payment.pk)
        booking.refresh_from_db()
        payment.refresh_from_db()
        self.assertEqual(booking.status, Booking.Status.CANCELLED)
        self.assertEqual(payment.status, Payment.Status.SUCCESS)
        marketplace = self.client.get('/api/vehicles/')
        self.assertIn(self.vehicle.pk, [item['id'] for item in marketplace.data])

    def test_confirmed_booking_can_be_cancelled_without_automatic_refund(self):
        booking = self.create_approved_booking()
        payment = self.create_payment(
            booking,
            status=Payment.Status.SUCCESS,
            verified_at=timezone.now(),
        )
        confirm_booking_after_payment(payment.pk)

        self.authenticate(self.customer)
        cancelled = self.client.post(f'/api/bookings/{booking.pk}/cancel/', {}, format='json')
        self.assertEqual(cancelled.status_code, status.HTTP_200_OK)
        booking.refresh_from_db()
        payment.refresh_from_db()
        self.assertEqual(booking.status, Booking.Status.CANCELLED)
        self.assertEqual(payment.status, Payment.Status.SUCCESS)
        self.vehicle.refresh_from_db()
        self.assertTrue(self.vehicle.is_available)

    def test_owner_cannot_manage_another_shops_booking_and_customer_cannot_accept(self):
        self.authenticate(self.customer)
        created = self.client.post('/api/bookings/', self.request_data(), format='json')
        self.authenticate(self.other_owner)
        response = self.client.post(f"/api/bookings/{created.data['id']}/accept/", {}, format='json')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get('/api/bookings/owner/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get('/api/bookings/owner/').data, [])

        self.authenticate(self.customer)
        response = self.client.post(f"/api/bookings/{created.data['id']}/accept/", {}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_expired_pending_request_is_not_kept_as_pending(self):
        self.authenticate(self.customer)
        created = self.client.post('/api/bookings/', self.request_data(), format='json')
        booking = Booking.objects.get(pk=created.data['id'])
        booking.expires_at = timezone.now() - timedelta(seconds=1)
        booking.save(update_fields=['expires_at'])

        self.client.get('/api/bookings/mine/')

        booking.refresh_from_db()
        self.assertEqual(booking.status, Booking.Status.EXPIRED)

    def test_unavailable_vehicle_cannot_be_booked(self):
        self.vehicle.is_available = False
        self.vehicle.save(update_fields=['is_available'])
        self.authenticate(self.customer)

        response = self.client.post('/api/bookings/', self.request_data(), format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_invalid_dates_are_rejected_and_backend_availability_returns_quote(self):
        self.authenticate(self.customer)
        invalid = self.client.post('/api/bookings/', self.request_data(ends_at=self.starts_at.isoformat()), format='json')
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        query = '/api/bookings/availability/?' + urlencode({'vehicle_id': self.vehicle.pk, 'starts_at': self.starts_at.isoformat(), 'ends_at': self.ends_at.isoformat()})
        available = self.client.get(query)
        self.assertEqual(available.status_code, status.HTTP_200_OK)
        self.assertEqual(available.data['quoted_price'], '100.00')
        self.assertTrue(available.data['available'])

    def test_notification_read_is_scoped_to_authenticated_user(self):
        self.authenticate(self.customer)
        created = self.client.post('/api/bookings/', self.request_data(), format='json')
        notification = BookingNotification.objects.filter(booking_id=created.data['id'], user=self.customer).first()
        self.assertIsNotNone(notification)
        self.authenticate(self.other_owner)
        response = self.client.post(f'/api/bookings/notifications/{notification.pk}/read/', {}, format='json')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        notification.refresh_from_db()
        self.assertFalse(notification.is_read)

    @override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
    def test_booking_request_email_is_sent_after_commit(self):
        self.authenticate(self.customer)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post('/api/bookings/', self.request_data(), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(mail.outbox), 2)
        self.assertIn(str(response.data['id']), mail.outbox[0].subject)

    def test_owner_rejection_notifies_customer_and_releases_period(self):
        self.authenticate(self.customer)
        created = self.client.post('/api/bookings/', self.request_data(), format='json')
        self.authenticate(self.owner)
        rejected = self.client.post(f"/api/bookings/{created.data['id']}/reject/", {}, format='json')
        self.assertEqual(rejected.status_code, status.HTTP_200_OK)
        self.assertEqual(rejected.data['status'], Booking.Status.REJECTED)
        self.assertTrue(BookingNotification.objects.filter(booking_id=created.data['id'], user=self.customer, event='rejected').exists())
        self.authenticate(self.customer)
        replacement = self.client.post('/api/bookings/', self.request_data(), format='json')
        self.assertEqual(replacement.status_code, status.HTTP_201_CREATED)

    def test_vehicle_delete_is_protected_after_a_booking_exists(self):
        self.authenticate(self.customer)
        response = self.client.post('/api/bookings/', self.request_data(), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        self.authenticate(self.owner)
        response = self.client.delete(f'/api/vehicles/{self.vehicle.pk}/')

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(Vehicle.objects.filter(pk=self.vehicle.pk).exists())

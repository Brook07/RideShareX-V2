import base64
import hashlib
import hmac
import json
from datetime import timedelta
from decimal import Decimal
from urllib.parse import quote
import requests
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import RentalShop
from apps.bookings.models import Booking, BookingNotification
from apps.vehicles.models import Vehicle

from .models import Payment
from .services import build_esewa_form_fields, generate_esewa_signature, parse_gateway_amount


@override_settings(ESEWA_SECRET_KEY='fixture-only-signing-key', ESEWA_PRODUCT_CODE='EPAYTEST')
class EsewaSignatureTests(SimpleTestCase):
	def test_signature_matches_independent_sandbox_hmac_vector(self):
		signature = generate_esewa_signature(Decimal('100'), '11-201-13')

		self.assertEqual(signature, 'VIVvZcNhm1do/W/6dAzj9je3NffkUfLsw0sIK82L9fw=')

	def test_signature_changes_when_signed_values_change(self):
		baseline = generate_esewa_signature(Decimal('100'), '11-201-13')

		self.assertNotEqual(generate_esewa_signature(Decimal('101'), '11-201-13'), baseline)
		self.assertNotEqual(generate_esewa_signature(Decimal('100'), '11-201-14'), baseline)
		self.assertNotEqual(generate_esewa_signature(Decimal('100'), '11-201-13', 'OTHER'), baseline)

	def test_signature_rejects_unsupported_transaction_uuid_characters(self):
		with self.assertRaises(ValidationError):
			generate_esewa_signature(Decimal('100'), 'invalid/uuid')

	def test_gateway_amount_parser_accepts_documented_grouping_and_rejects_bad_commas(self):
		self.assertEqual(parse_gateway_amount('1,000.0'), Decimal('1000.0'))
		with self.assertRaises(ValidationError):
			parse_gateway_amount('10,00.0')


@override_settings(
	ESEWA_SECRET_KEY='sandbox-test-secret',
	ESEWA_PRODUCT_CODE='EPAYTEST',
	ESEWA_FORM_URL='https://rc-epay.esewa.com.np/api/epay/main/v2/form',
	ESEWA_STATUS_URL='https://rc.esewa.com.np/api/epay/transaction/status/',
	BACKEND_PUBLIC_URL='https://ridesharex.example.test',
)
class PaymentFoundationTests(TestCase):
	def setUp(self):
		user_model = get_user_model()
		owner = user_model.objects.create_user(
			username='owner@example.com', email='owner@example.com', password='StrongPass123!', role='SHOP_OWNER'
		)
		customer = user_model.objects.create_user(
			username='customer@example.com', email='customer@example.com', password='StrongPass123!'
		)
		shop = RentalShop.objects.create(
			owner=owner,
			shop_name='Payment Test Rentals',
			contact_number='+977 9800000000',
			address='Kathmandu, Nepal',
			business_registration_number='PAYMENT-TEST-1',
			approval_status=RentalShop.ApprovalStatus.APPROVED,
		)
		vehicle = Vehicle.objects.create(
			shop=shop,
			name='Payment Test Car',
			brand='Honda',
			category=Vehicle.Category.CAR,
			daily_price=Decimal('123.45'),
			description='Payment test vehicle.',
		)
		now = timezone.now()
		self.booking = Booking.objects.create(
			customer=customer,
			vehicle=vehicle,
			starts_at=now + timedelta(days=2),
			ends_at=now + timedelta(days=3),
			expires_at=now + timedelta(minutes=5),
			quoted_price=Decimal('123.45'),
		)

	def make_payment(self, **overrides):
		values = {
			'booking': self.booking,
			'transaction_uuid': 'payment-test-uuid-1',
			'amount': Decimal('123.45'),
			'expires_at': timezone.now() + timedelta(minutes=15),
		}
		values.update(overrides)
		if values.get('status') == Payment.Status.SUCCESS and 'verified_at' not in values:
			values['verified_at'] = timezone.now()
		return Payment.objects.create(**values)

	def test_payment_defaults_and_decimal_precision(self):
		payment = self.make_payment()

		self.assertEqual(payment.provider, Payment.Provider.ESEWA)
		self.assertEqual(payment.status, Payment.Status.PENDING)
		self.assertEqual(payment.currency, 'NPR')
		self.assertEqual(payment.amount, Decimal('123.45'))
		self.assertIsNone(payment.verified_at)

	def test_transaction_uuid_is_unique(self):
		self.make_payment()

		with self.assertRaises(IntegrityError):
			with transaction.atomic():
				self.make_payment()

	def test_invalid_payment_status_is_rejected_by_database_constraint(self):
		with self.assertRaises(IntegrityError):
			with transaction.atomic():
				self.make_payment(status='NOT_A_PAYMENT_STATUS')

	def test_successful_payment_requires_verification_timestamp(self):
		with self.assertRaises(IntegrityError):
			with transaction.atomic():
				self.make_payment(status=Payment.Status.SUCCESS, verified_at=None)

	def test_only_one_active_attempt_per_booking(self):
		self.make_payment()

		with self.assertRaises(IntegrityError):
			with transaction.atomic():
				self.make_payment(transaction_uuid='payment-test-uuid-2')

	def test_only_one_successful_attempt_per_booking(self):
		self.make_payment(transaction_uuid='payment-test-uuid-1', status=Payment.Status.SUCCESS)

		with self.assertRaises(IntegrityError):
			with transaction.atomic():
				self.make_payment(transaction_uuid='payment-test-uuid-2', status=Payment.Status.SUCCESS)

	def test_terminal_attempt_allows_a_new_historical_attempt(self):
		first = self.make_payment(status=Payment.Status.FAILED)
		second = self.make_payment(transaction_uuid='payment-test-uuid-2')

		self.assertEqual(first.booking_id, second.booking_id)
		self.assertEqual(self.booking.payments.count(), 2)

	def test_form_fields_use_stored_amount_and_backend_signature(self):
		payment = self.make_payment()

		fields = build_esewa_form_fields(payment)

		self.assertEqual(fields['amount'], '123.45')
		self.assertEqual(fields['total_amount'], '123.45')
		self.assertEqual(fields['product_code'], 'EPAYTEST')
		self.assertEqual(fields['signed_field_names'], 'total_amount,transaction_uuid,product_code')
		self.assertEqual(fields['success_url'], 'https://ridesharex.example.test/api/payments/esewa/success/')
		self.assertEqual(fields['failure_url'], 'https://ridesharex.example.test/api/payments/esewa/failure/')
		self.assertEqual(fields['signature'], generate_esewa_signature(payment.amount, payment.transaction_uuid))
		self.assertNotIn('sandbox-test-secret', fields.values())

	def test_non_pending_or_expired_attempt_cannot_build_checkout_fields(self):
		payment = self.make_payment(status=Payment.Status.FAILED)
		with self.assertRaises(ValidationError):
			build_esewa_form_fields(payment)

		payment.status = Payment.Status.PENDING
		payment.expires_at = timezone.now() - timedelta(seconds=1)
		with self.assertRaises(ValidationError):
			build_esewa_form_fields(payment)


@override_settings(
	ESEWA_SECRET_KEY='sandbox-test-secret', ESEWA_PRODUCT_CODE='EPAYTEST',
	ESEWA_FORM_URL='https://checkout.example.test',
	ESEWA_STATUS_URL='https://status.example.test', BACKEND_PUBLIC_URL='https://ridesharex.example.test',
	FRONTEND_BASE_URL='https://ridesharex.example.test',
)
class PaymentApiTests(PaymentFoundationTests):
	def setUp(self):
		super().setUp()
		self.client = APIClient()
		self.customer = self.booking.customer
		self.booking.status = Booking.Status.APPROVED
		self.booking.payment_expires_at = timezone.now() + timedelta(minutes=15)
		self.booking.save(update_fields=['status', 'payment_expires_at'])

	def test_checkout_uses_quote_and_reuses_pending_attempt(self):
		self.client.force_authenticate(self.customer)
		url = f'/api/payments/bookings/{self.booking.pk}/esewa/checkout/'
		first = self.client.post(url, {'amount': '0.01'}, format='json')
		second = self.client.post(url, {}, format='json')
		self.assertEqual(first.status_code, 200)
		self.assertEqual(second.data['payment_id'], first.data['payment_id'])
		self.assertEqual(first.data['fields']['total_amount'], '123.45')
		self.assertNotIn('sandbox-test-secret', str(first.data))
		self.assertEqual(Payment.objects.filter(booking=self.booking).count(), 1)

	def test_checkout_requires_owner_and_approved_booking(self):
		other = get_user_model().objects.create_user(username='other@example.com', email='other@example.com', password='StrongPass123!')
		self.client.force_authenticate(other)
		url = f'/api/payments/bookings/{self.booking.pk}/esewa/checkout/'
		self.assertEqual(self.client.post(url, {}, format='json').status_code, 404)
		self.client.force_authenticate(self.customer)
		self.booking.status = Booking.Status.PENDING
		self.booking.save(update_fields=['status'])
		self.assertEqual(self.client.post(url, {}, format='json').status_code, 400)
		self.booking.status = Booking.Status.CANCELLED
		self.booking.save(update_fields=['status'])
		self.assertEqual(self.client.post(url, {}, format='json').status_code, 400)
		self.booking.status = Booking.Status.APPROVED
		self.booking.payment_expires_at = timezone.now() - timedelta(seconds=1)
		self.booking.save(update_fields=['status', 'payment_expires_at'])
		self.assertEqual(self.client.post(url, {}, format='json').status_code, 400)

	def test_owner_cannot_initiate_customer_checkout(self):
		self.client.force_authenticate(self.booking.vehicle.shop.owner)
		response = self.client.post(f'/api/payments/bookings/{self.booking.pk}/esewa/checkout/', {}, format='json')
		self.assertEqual(response.status_code, 403)

	def test_successful_payment_cannot_be_checked_out_again(self):
		self.make_payment(status=Payment.Status.SUCCESS, verified_at=timezone.now())
		self.client.force_authenticate(self.customer)
		response = self.client.post(f'/api/payments/bookings/{self.booking.pk}/esewa/checkout/', {}, format='json')
		self.assertEqual(response.status_code, 400)

	def test_callback_rejects_invalid_signature_without_gateway_query(self):
		payment = self.make_payment()
		payload = {'transaction_uuid': payment.transaction_uuid, 'product_code': 'EPAYTEST', 'total_amount': '123.45', 'signed_field_names': 'transaction_uuid,product_code,total_amount', 'signature': 'invalid'}
		encoded = base64.b64encode(json.dumps(payload).encode()).decode()
		with patch('apps.payments.services.requests.get') as gateway:
			response = self.client.get(f'/api/payments/esewa/success/?data={quote(encoded)}')
		self.assertEqual(response.status_code, 302)
		gateway.assert_not_called()
		payment.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.PENDING)

	def test_invalid_base64_and_unknown_signed_uuid_are_safe(self):
		response = self.client.get('/api/payments/esewa/success/?data=not-base64')
		self.assertEqual(response.status_code, 302)
		payload = {'transaction_uuid': 'unknown-transaction', 'product_code': 'EPAYTEST', 'total_amount': '100', 'signed_field_names': 'transaction_uuid,product_code,total_amount'}
		message = ','.join(f'{name}={payload[name]}' for name in payload['signed_field_names'].split(','))
		payload['signature'] = base64.b64encode(hmac.new(b'sandbox-test-secret', message.encode(), hashlib.sha256).digest()).decode()
		encoded = quote(base64.b64encode(json.dumps(payload).encode()).decode())
		with patch('apps.payments.services.requests.get') as gateway:
			response = self.client.get(f'/api/payments/esewa/success/?data={encoded}')
		self.assertEqual(response.status_code, 302)
		gateway.assert_not_called()

	def test_signed_callback_verifies_gateway_and_is_idempotent(self):
		payment = self.make_payment()
		field_names = 'transaction_uuid,product_code,total_amount'
		payload = {
			'transaction_uuid': payment.transaction_uuid, 'product_code': 'EPAYTEST',
			'total_amount': '123.45', 'status': 'COMPLETE', 'signed_field_names': field_names,
		}
		message = ','.join(f'{name}={payload[name]}' for name in field_names.split(','))
		digest = hmac.new(b'sandbox-test-secret', message.encode(), hashlib.sha256).digest()
		payload['signature'] = base64.b64encode(digest).decode()
		encoded = quote(base64.b64encode(json.dumps(payload).encode()).decode())
		mock_response = type('Response', (), {'raise_for_status': lambda self: None, 'json': lambda self: {
			'status': 'COMPLETE', 'product_code': 'EPAYTEST', 'transaction_uuid': payment.transaction_uuid,
			'total_amount': '123.45', 'ref_id': 'verified-ref',
		}})()
		with patch('apps.payments.services.requests.get', return_value=mock_response) as gateway:
			first = self.client.get(f'/api/payments/esewa/success/?data={encoded}')
			second = self.client.get(f'/api/payments/esewa/success/?data={encoded}')
		self.assertEqual(first.status_code, 302)
		self.assertIn('payment=success', first.url)
		self.assertEqual(second.status_code, 302)
		self.assertEqual(gateway.call_count, 1)
		payment.refresh_from_db(); self.booking.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.SUCCESS)
		self.assertEqual(self.booking.status, Booking.Status.CONFIRMED)
		self.assertEqual(BookingNotification.objects.filter(booking=self.booking, event=BookingNotification.Event.CONFIRMED).count(), 2)

	def test_manual_verification_completes_payment_and_booking(self):
		payment = self.make_payment()
		self.client.force_authenticate(self.customer)
		mock_response = type('Response', (), {'raise_for_status': lambda self: None, 'json': lambda self: {
			'status': 'COMPLETE', 'product_code': 'EPAYTEST', 'transaction_uuid': payment.transaction_uuid,
			'total_amount': '123.45', 'ref_id': 'gateway-ref-1',
		}})()
		with patch('apps.payments.services.requests.get', return_value=mock_response):
			response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
		self.assertEqual(response.status_code, 200)
		payment.refresh_from_db(); self.booking.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.SUCCESS)
		self.assertEqual(payment.gateway_reference, 'gateway-ref-1')
		self.assertIsNotNone(payment.verified_at)
		self.assertEqual(self.booking.status, Booking.Status.CONFIRMED)

	def test_pending_gateway_response_keeps_booking_unconfirmed(self):
		payment = self.make_payment()
		self.client.force_authenticate(self.customer)
		mock_response = type('Response', (), {'raise_for_status': lambda self: None, 'json': lambda self: {'status': 'PENDING'}})()
		with patch('apps.payments.services.requests.get', return_value=mock_response):
			response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
		self.assertEqual(response.status_code, 200)
		payment.refresh_from_db(); self.booking.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.VERIFICATION_REQUIRED)
		self.assertEqual(self.booking.status, Booking.Status.APPROVED)

	def test_mismatched_complete_status_does_not_confirm(self):
		payment = self.make_payment()
		self.client.force_authenticate(self.customer)
		mock_response = type('Response', (), {'raise_for_status': lambda self: None, 'json': lambda self: {
			'status': 'COMPLETE', 'product_code': 'WRONG-PRODUCT', 'transaction_uuid': payment.transaction_uuid,
			'total_amount': '123.45', 'ref_id': 'wrong-ref',
		}})()
		with patch('apps.payments.services.requests.get', return_value=mock_response):
			response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
		self.assertEqual(response.status_code, 200)
		payment.refresh_from_db(); self.booking.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.VERIFICATION_REQUIRED)
		self.assertEqual(payment.gateway_status, 'MISMATCH')
		self.assertEqual(self.booking.status, Booking.Status.APPROVED)

	def test_matching_canceled_status_marks_payment_failed(self):
		payment = self.make_payment()
		self.client.force_authenticate(self.customer)
		mock_response = type('Response', (), {'raise_for_status': lambda self: None, 'json': lambda self: {
			'status': 'CANCELED', 'product_code': 'EPAYTEST', 'transaction_uuid': payment.transaction_uuid,
			'total_amount': '123.45', 'ref_id': None,
		}})()
		with patch('apps.payments.services.requests.get', return_value=mock_response):
			response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
		self.assertEqual(response.status_code, 200)
		payment.refresh_from_db(); self.booking.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.FAILED)
		self.assertEqual(self.booking.status, Booking.Status.APPROVED)

	def test_gateway_timeout_keeps_payment_unresolved(self):
		payment = self.make_payment()
		self.client.force_authenticate(self.customer)
		with patch('apps.payments.services.requests.get', side_effect=requests.Timeout('timed out')):
			response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
		self.assertEqual(response.status_code, 200)
		payment.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.VERIFICATION_REQUIRED)
		self.assertEqual(payment.gateway_status, 'UNAVAILABLE')

	def test_connection_error_and_invalid_json_keep_payment_unresolved(self):
		payment = self.make_payment()
		self.client.force_authenticate(self.customer)
		with patch('apps.payments.services.requests.get', side_effect=requests.ConnectionError('connection failed')):
			response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
		self.assertEqual(response.status_code, 200)
		payment.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.VERIFICATION_REQUIRED)
		invalid_json = type('Response', (), {'raise_for_status': lambda self: None, 'json': lambda self: (_ for _ in ()).throw(ValueError('invalid json'))})()
		with patch('apps.payments.services.requests.get', return_value=invalid_json):
			response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
		self.assertEqual(response.status_code, 200)
		payment.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.VERIFICATION_REQUIRED)

	def test_unresolved_gateway_statuses_never_mark_payment_success(self):
		payment = self.make_payment()
		self.client.force_authenticate(self.customer)
		for gateway_status in ('NOT_FOUND', 'AMBIGUOUS', 'FULL_REFUND', 'PARTIAL_REFUND'):
			with self.subTest(status=gateway_status):
				mock_response = type('Response', (), {'raise_for_status': lambda self: None, 'json': lambda self: {
					'status': gateway_status, 'product_code': 'EPAYTEST',
					'transaction_uuid': payment.transaction_uuid, 'total_amount': '123.45',
					'ref_id': 'provider-ref',
				}})()
				with patch('apps.payments.services.requests.get', return_value=mock_response):
					response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
				self.assertEqual(response.status_code, 200)
				payment.refresh_from_db()
				self.assertIn(payment.status, (Payment.Status.VERIFICATION_REQUIRED, Payment.Status.FAILED))
				self.assertNotEqual(payment.status, Payment.Status.SUCCESS)
				payment.status = Payment.Status.FAILED
				payment.save(update_fields=['status'])

	def test_payment_completed_after_cancellation_is_preserved_for_manual_review(self):
		payment = self.make_payment(status=Payment.Status.VERIFICATION_REQUIRED)
		payment.expires_at = timezone.now() - timedelta(minutes=2)
		payment.save(update_fields=['expires_at'])
		self.booking.status = Booking.Status.CANCELLED
		self.booking.save(update_fields=['status'])
		self.client.force_authenticate(self.customer)
		mock_response = type('Response', (), {'raise_for_status': lambda self: None, 'json': lambda self: {
			'status': 'COMPLETE', 'product_code': 'EPAYTEST', 'transaction_uuid': payment.transaction_uuid,
			'total_amount': '123.45', 'ref_id': 'late-ref',
		}})()
		with patch('apps.payments.services.requests.get', return_value=mock_response):
			response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
		self.assertEqual(response.status_code, 200)
		payment.refresh_from_db(); self.booking.refresh_from_db()
		self.assertEqual(payment.status, Payment.Status.SUCCESS)
		self.assertEqual(payment.gateway_status, 'COMPLETE_MANUAL_REVIEW')
		self.assertEqual(self.booking.status, Booking.Status.CANCELLED)

	def test_payment_history_is_customer_scoped(self):
		self.make_payment()
		other = get_user_model().objects.create_user(username='history@example.com', email='history@example.com', password='StrongPass123!')
		self.client.force_authenticate(other)
		self.assertEqual(self.client.get('/api/payments/mine/').data, [])
		self.client.force_authenticate(self.customer)
		self.assertEqual(len(self.client.get('/api/payments/mine/').data), 1)

	def test_manual_verification_rejects_another_customer(self):
		payment = self.make_payment()
		other = get_user_model().objects.create_user(username='verify@example.com', email='verify@example.com', password='StrongPass123!')
		self.client.force_authenticate(other)
		with patch('apps.payments.services.requests.get') as gateway:
			response = self.client.post(f'/api/payments/{payment.pk}/verify/', {}, format='json')
		self.assertEqual(response.status_code, 404)
		gateway.assert_not_called()

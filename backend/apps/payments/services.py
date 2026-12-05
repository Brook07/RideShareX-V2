import base64
import hashlib
import hmac
import re
import json
from decimal import Decimal, InvalidOperation

import requests

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.utils import timezone

from .models import Payment

SIGNED_FIELD_NAMES = ('total_amount', 'transaction_uuid', 'product_code')
TRANSACTION_UUID_PATTERN = re.compile(r'^[A-Za-z0-9-]+$')
GATEWAY_AMOUNT_PATTERN = re.compile(r'^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$')


def _format_amount(value):
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationError('The payment amount must be a valid decimal.') from None
    if not amount.is_finite() or amount <= 0:
        raise ValidationError('The payment amount must be greater than zero.')
    return format(amount, 'f')


def parse_gateway_amount(value):
    """Parse eSewa numeric amounts, including the comma-grouped callback example."""
    text = str(value).strip()
    if not GATEWAY_AMOUNT_PATTERN.fullmatch(text):
        raise ValidationError('The eSewa amount is invalid.')
    try:
        amount = Decimal(text.replace(',', ''))
    except InvalidOperation:
        raise ValidationError('The eSewa amount is invalid.') from None
    if not amount.is_finite() or amount <= 0:
        raise ValidationError('The eSewa amount is invalid.')
    return amount


def generate_esewa_signature(total_amount, transaction_uuid, product_code=None):
    secret_key = settings.ESEWA_SECRET_KEY
    product_code = product_code or settings.ESEWA_PRODUCT_CODE
    if not secret_key:
        raise ImproperlyConfigured('ESEWA_SECRET_KEY must be configured on the backend.')
    if not product_code:
        raise ImproperlyConfigured('ESEWA_PRODUCT_CODE must be configured on the backend.')
    if not isinstance(transaction_uuid, str) or not TRANSACTION_UUID_PATTERN.fullmatch(transaction_uuid):
        raise ValidationError('The eSewa transaction UUID contains unsupported characters.')

    amount = _format_amount(total_amount)
    signed_message = ','.join((
        f'total_amount={amount}',
        f'transaction_uuid={transaction_uuid}',
        f'product_code={product_code}',
    ))
    digest = hmac.new(secret_key.encode('utf-8'), signed_message.encode('utf-8'), hashlib.sha256).digest()
    return base64.b64encode(digest).decode('ascii')


def build_esewa_form_fields(payment):
    if payment.provider != Payment.Provider.ESEWA:
        raise ValidationError('Only eSewa payments can use the eSewa checkout form.')
    if payment.status != Payment.Status.PENDING:
        raise ValidationError('Only pending payments can be submitted to eSewa.')
    if payment.expires_at <= timezone.now():
        raise ValidationError('This payment attempt has expired.')

    backend_url = settings.BACKEND_PUBLIC_URL.rstrip('/')
    if not backend_url:
        raise ImproperlyConfigured('BACKEND_PUBLIC_URL must be configured for eSewa callbacks.')

    total_amount = _format_amount(payment.amount)
    product_code = settings.ESEWA_PRODUCT_CODE
    signed_field_names = ','.join(SIGNED_FIELD_NAMES)
    return {
        'amount': total_amount,
        'tax_amount': '0',
        'total_amount': total_amount,
        'transaction_uuid': payment.transaction_uuid,
        'product_code': product_code,
        'product_service_charge': '0',
        'product_delivery_charge': '0',
        'success_url': f'{backend_url}/api/payments/esewa/success/',
        'failure_url': f'{backend_url}/api/payments/esewa/failure/',
        'signed_field_names': signed_field_names,
        'signature': generate_esewa_signature(total_amount, payment.transaction_uuid, product_code),
    }


def validate_esewa_response(encoded_response):
    """Decode and authenticate eSewa's browser-return payload."""
    try:
        # Query-string '+' may be decoded as a space by form-style URL parsers.
        encoded_response = encoded_response.replace(' ', '+')
        decoded = base64.b64decode(encoded_response, validate=True).decode('utf-8')
        payload = json.loads(decoded)
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
        raise ValidationError('The eSewa response could not be decoded.') from None
    if not isinstance(payload, dict):
        raise ValidationError('The eSewa response is invalid.')
    names = payload.get('signed_field_names')
    if not isinstance(names, str) or not names:
        raise ValidationError('The eSewa response does not declare signed fields.')
    fields = names.split(',')
    if len(fields) != len(set(fields)) or any(name not in payload for name in fields):
        raise ValidationError('The eSewa response has invalid signed fields.')
    if not {'transaction_uuid', 'product_code', 'total_amount'}.issubset(fields):
        raise ValidationError('The eSewa response does not sign the transaction details.')
    if not settings.ESEWA_SECRET_KEY:
        raise ValidationError('eSewa response verification is not configured.')
    message = ','.join(f'{name}={payload[name]}' for name in fields)
    digest = hmac.new(
        settings.ESEWA_SECRET_KEY.encode('utf-8'), message.encode('utf-8'), hashlib.sha256,
    ).digest()
    expected = base64.b64encode(digest).decode('ascii')
    if not hmac.compare_digest(expected, str(payload.get('signature', ''))):
        raise ValidationError('The eSewa response signature is invalid.')
    required = ('transaction_uuid', 'product_code', 'total_amount')
    if any(not payload.get(key) for key in required):
        raise ValidationError('The eSewa response is missing transaction details.')
    if not TRANSACTION_UUID_PATTERN.fullmatch(str(payload['transaction_uuid'])):
        raise ValidationError('The eSewa transaction UUID is invalid.')
    return payload


def verify_esewa_transaction(payment):
    """Query eSewa without holding database locks; raise only for transport/format issues."""
    timeout = getattr(settings, 'ESEWA_STATUS_TIMEOUT', 10)
    try:
        response = requests.get(settings.ESEWA_STATUS_URL, params={
            'product_code': settings.ESEWA_PRODUCT_CODE,
            'total_amount': _format_amount(payment.amount),
            'transaction_uuid': payment.transaction_uuid,
        }, timeout=timeout)
        response.raise_for_status()
        payload = response.json()
    except (requests.RequestException, ValueError) as exc:
        return {'status': 'UNAVAILABLE', 'error': str(exc)[:200]}
    if not isinstance(payload, dict):
        return {'status': 'UNAVAILABLE', 'error': 'Invalid status response'}
    gateway_status = str(payload.get('status', '')).upper()
    try:
        response_amount = parse_gateway_amount(payload.get('total_amount'))
    except ValidationError:
        response_amount = None
    matches = (
        payload.get('product_code') == settings.ESEWA_PRODUCT_CODE
        and payload.get('transaction_uuid') == payment.transaction_uuid
        and response_amount == payment.amount
    )
    if gateway_status == 'COMPLETE' and not matches:
        return {'status': 'MISMATCH', 'payload': payload}
    return {'status': gateway_status or 'UNAVAILABLE', 'payload': payload, 'matches': matches}


def reconcile_payment(payment_id):
    """Fetch provider state, persist it, then attempt the existing booking transition."""
    from django.db import transaction
    from django.utils import timezone
    from rest_framework.exceptions import ValidationError as APIValidationError
    from apps.bookings.models import Booking
    from apps.bookings.services import confirm_booking_after_payment
    from apps.vehicles.models import Vehicle

    payment = Payment.objects.select_related('booking').get(pk=payment_id)
    if payment.status == Payment.Status.SUCCESS and payment.verified_at:
        try:
            booking = confirm_booking_after_payment(payment.pk)
            return payment, booking.status == booking.Status.CONFIRMED
        except APIValidationError:
            Payment.objects.filter(pk=payment.pk).update(gateway_status='COMPLETE_MANUAL_REVIEW', updated_at=timezone.now())
            payment.gateway_status = 'COMPLETE_MANUAL_REVIEW'
            return payment, False
    result = verify_esewa_transaction(payment)
    state = result['status']
    with transaction.atomic():
        vehicle = Vehicle.objects.select_for_update().get(pk=payment.booking.vehicle_id)
        booking = Booking.objects.select_for_update().get(pk=payment.booking_id, vehicle=vehicle)
        locked = Payment.objects.select_for_update().get(pk=payment_id, booking=booking)
        # A concurrent verifier may already have completed this attempt.
        if locked.status == Payment.Status.SUCCESS and locked.verified_at:
            payment = locked
        elif state == 'COMPLETE' and result.get('matches'):
            locked.status = Payment.Status.SUCCESS
            locked.gateway_status = 'COMPLETE'
            locked.gateway_reference = str(result['payload'].get('ref_id') or '')[:100]
            locked.verified_at = timezone.now()
            locked.save(update_fields=['status', 'gateway_status', 'gateway_reference', 'verified_at', 'updated_at'])
            payment = locked
        elif state in ('CANCELED', 'CANCELLED') and result.get('matches'):
            locked.status = Payment.Status.FAILED
            locked.gateway_status = state
            locked.save(update_fields=['status', 'gateway_status', 'updated_at'])
            return locked, False
        elif locked.status in (Payment.Status.FAILED, Payment.Status.EXPIRED):
            # Do not let a slower stale PENDING response undo a newer terminal result.
            return locked, False
        else:
            locked.status = Payment.Status.VERIFICATION_REQUIRED
            locked.gateway_status = state[:32]
            locked.save(update_fields=['status', 'gateway_status', 'updated_at'])
            return locked, False
    try:
        booking = confirm_booking_after_payment(payment.pk)
        return payment, booking.status == booking.Status.CONFIRMED
    except APIValidationError:
        # Preserve an actual late/canceled payment for operator reconciliation.
        Payment.objects.filter(pk=payment.pk).update(gateway_status='COMPLETE_MANUAL_REVIEW', updated_at=timezone.now())
        payment.gateway_status = 'COMPLETE_MANUAL_REVIEW'
        return payment, False

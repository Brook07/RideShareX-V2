from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.http import HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.bookings.models import Booking
from .models import Payment
from .serializers import PaymentHistorySerializer
from .services import build_esewa_form_fields, parse_gateway_amount, reconcile_payment, validate_esewa_response


def _customer_only(user):
    if user.role != 'CUSTOMER':
        raise PermissionDenied('Customer accounts only.')


def _checkout_data(payment, retry_permitted=False):
    return {
        'payment_id': payment.pk,
        'checkout_url': settings.ESEWA_FORM_URL,
        'fields': build_esewa_form_fields(payment),
        'status': payment.status,
        'retry_permitted': retry_permitted,
    }


class CheckoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, booking_id):
        _customer_only(request.user)
        retry_permitted = False
        with transaction.atomic():
            booking = get_object_or_404(
                Booking.objects.select_for_update().filter(customer=request.user), pk=booking_id,
            )
            now = timezone.now()
            if booking.status != Booking.Status.APPROVED:
                raise ValidationError({'booking': 'Only approved bookings can be paid.'})
            if booking.payment_expires_at is None or booking.payment_expires_at <= now or booking.starts_at <= now:
                raise ValidationError({'booking': 'The payment window has expired.'})
            existing = Payment.objects.filter(booking=booking).order_by('-created_at').first()
            if existing and existing.status == Payment.Status.SUCCESS:
                raise ValidationError({'payment': 'This booking has already been paid.'})
            if existing and existing.status in (Payment.Status.PENDING, Payment.Status.VERIFICATION_REQUIRED):
                if existing.status == Payment.Status.PENDING and existing.expires_at > now:
                    payment = existing
                else:
                    raise ValidationError({'payment': 'An existing payment attempt must be verified before retrying.'})
            else:
                retry_permitted = bool(existing and existing.status in (Payment.Status.FAILED, Payment.Status.EXPIRED))
                payment = Payment.objects.create(
                    booking=booking,
                    transaction_uuid=f'rsx-{booking.pk}-{timezone.now().strftime("%y%m%d%H%M%S%f")}',
                    amount=booking.quoted_price,
                    expires_at=booking.payment_expires_at,
                )
        return Response(_checkout_data(payment, retry_permitted), status=status.HTTP_200_OK)


class PaymentVerifyView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'payment_verify'

    def post(self, request, payment_id):
        _customer_only(request.user)
        payment = get_object_or_404(Payment.objects.select_related('booking'), pk=payment_id, booking__customer=request.user)
        payment, confirmed = reconcile_payment(payment.pk)
        return Response({
            'payment': PaymentHistorySerializer(payment).data,
            'booking_status': Booking.objects.values_list('status', flat=True).get(pk=payment.booking_id),
            'booking_confirmed': confirmed,
            'retry_permitted': bool(
                payment.status == Payment.Status.FAILED
                and payment.booking.status == Booking.Status.APPROVED
                and payment.booking.payment_expires_at
                and payment.booking.payment_expires_at > timezone.now()
            ),
        })


class PaymentHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        _customer_only(request.user)
        payments = Payment.objects.filter(booking__customer=request.user).select_related('booking__vehicle')
        return Response(PaymentHistorySerializer(payments, many=True).data)


def _return_url(payment, outcome):
    base = settings.FRONTEND_BASE_URL.rstrip('/')
    if payment:
        return f'{base}/bookings/{payment.booking_id}?payment={outcome}'
    return f'{base}/bookings?payment={outcome}'


class EsewaReturnView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, outcome):
        encoded = request.query_params.get('data', '')
        try:
            payload = validate_esewa_response(encoded)
        except (ValidationError, DjangoValidationError):
            return HttpResponseRedirect(_return_url(None, 'verification-pending'))
        payment = Payment.objects.select_related('booking').filter(
            transaction_uuid=payload['transaction_uuid'], provider=Payment.Provider.ESEWA,
        ).first()
        if not payment:
            return HttpResponseRedirect(_return_url(None, 'verification-pending'))
        if (
            payload['product_code'] != settings.ESEWA_PRODUCT_CODE
            or payload['transaction_uuid'] != payment.transaction_uuid
        ):
            return HttpResponseRedirect(_return_url(payment, 'verification-pending'))
        try:
            if parse_gateway_amount(payload['total_amount']) != payment.amount:
                return HttpResponseRedirect(_return_url(payment, 'verification-pending'))
        except DjangoValidationError:
            return HttpResponseRedirect(_return_url(payment, 'verification-pending'))
        # The failure URL is only a browser hint. The same direct provider query is authoritative.
        payment, confirmed = reconcile_payment(payment.pk)
        state = 'success' if payment.status == Payment.Status.SUCCESS and confirmed else 'verification-pending'
        if payment.status == Payment.Status.FAILED:
            state = 'failed'
        return HttpResponseRedirect(_return_url(payment, state))


class EsewaSuccessView(EsewaReturnView):
    def get(self, request):
        return super().get(request, 'success')


class EsewaFailureView(EsewaReturnView):
    def get(self, request):
        return super().get(request, 'failure')

from decimal import Decimal, ROUND_CEILING
from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import RentalShop
from apps.accounts.permissions import IsApprovedShopOwner, is_platform_admin
from apps.vehicles.models import Vehicle

from .models import Booking, BookingNotification
from .notifications import notify_booking
from .serializers import BookingCreateSerializer, BookingNotificationSerializer, BookingSerializer
from .services import sync_vehicle_availability

BOOKING_REQUEST_TTL = timedelta(minutes=5)
PAYMENT_WINDOW = timedelta(minutes=15)
BLOCKING_STATUSES = (Booking.Status.PENDING, Booking.Status.APPROVED, Booking.Status.CONFIRMED, Booking.Status.ONGOING)


class BookingConflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = 'This vehicle already has a booking for part of that time.'
    default_code = 'booking_conflict'


def refresh_booking_statuses(vehicle_id=None):
    now = timezone.now()
    pending = Booking.objects.filter(status=Booking.Status.PENDING, expires_at__lte=now)
    approved = Booking.objects.filter(status=Booking.Status.APPROVED).filter(
        Q(payment_expires_at__lte=now) | Q(starts_at__lte=now)
    )
    completed = Booking.objects.filter(status=Booking.Status.CONFIRMED, ends_at__lte=now)
    ongoing = Booking.objects.filter(status=Booking.Status.CONFIRMED, starts_at__lte=now, ends_at__gt=now)
    if vehicle_id is not None:
        pending = pending.filter(vehicle_id=vehicle_id)
        approved = approved.filter(vehicle_id=vehicle_id)
        completed = completed.filter(vehicle_id=vehicle_id)
        ongoing = ongoing.filter(vehicle_id=vehicle_id)
    pending.update(status=Booking.Status.EXPIRED, updated_at=now)
    ongoing.update(status=Booking.Status.ONGOING, updated_at=now)
    for booking_id, vehicle_id in approved.values_list('pk', 'vehicle_id'):
        with transaction.atomic():
            vehicle = Vehicle.objects.select_for_update().get(pk=vehicle_id)
            booking = Booking.objects.select_for_update().select_related('customer').get(pk=booking_id)
            if (
                booking.status != Booking.Status.APPROVED
                or (
                    booking.payment_expires_at is not None
                    and booking.payment_expires_at > now
                    and booking.starts_at > now
                )
            ):
                continue
            booking.status = Booking.Status.EXPIRED
            booking.save(update_fields=['status', 'updated_at'])
            from apps.payments.models import Payment
            Payment.objects.select_for_update().filter(
                booking=booking,
                status__in=(Payment.Status.PENDING, Payment.Status.VERIFICATION_REQUIRED),
            ).update(
                status=Payment.Status.EXPIRED,
                gateway_status='PAYMENT_WINDOW_EXPIRED',
                updated_at=now,
            )
            sync_vehicle_availability(vehicle)
            notify_booking(booking, BookingNotification.Event.PAYMENT_EXPIRED, [booking.customer])
    for booking_id, vehicle_id in completed.values_list('pk', 'vehicle_id'):
        with transaction.atomic():
            vehicle = Vehicle.objects.select_for_update().get(pk=vehicle_id)
            booking = Booking.objects.select_for_update().select_related('customer', 'vehicle__shop__owner').get(pk=booking_id)
            if booking.status != Booking.Status.CONFIRMED or booking.ends_at > now:
                continue
            booking.status = Booking.Status.COMPLETED
            booking.save(update_fields=['status', 'updated_at'])
            sync_vehicle_availability(vehicle)
            notify_booking(booking, BookingNotification.Event.COMPLETED, [booking.customer, booking.vehicle.shop.owner])


def quote_price(vehicle, starts_at, ends_at):
    seconds_per_unit = {
        Vehicle.PricingUnit.HOUR: Decimal(60 * 60),
        Vehicle.PricingUnit.DAY: Decimal(24 * 60 * 60),
        Vehicle.PricingUnit.WEEK: Decimal(7 * 24 * 60 * 60),
    }[vehicle.pricing_unit]
    duration = Decimal(str((ends_at - starts_at).total_seconds()))
    units = max(Decimal(1), (duration / seconds_per_unit).to_integral_value(rounding=ROUND_CEILING))
    return vehicle.daily_price * units


class BookingViewSet(viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = BookingSerializer

    def get_queryset(self):
        bookings = Booking.objects.select_related(
            'vehicle', 'vehicle__shop', 'customer',
        ).prefetch_related('vehicle__images', 'payments')
        user = self.request.user
        if is_platform_admin(user):
            return bookings
        if user.role == 'SHOP_OWNER':
            shop = RentalShop.objects.filter(
                owner=user,
                approval_status=RentalShop.ApprovalStatus.APPROVED,
            ).first()
            return bookings.filter(vehicle__shop=shop) if shop else bookings.none()
        return bookings.filter(customer=user)

    def list(self, request):
        refresh_booking_statuses()
        queryset = self.filter_queryset(self.get_queryset())
        return Response(self.get_serializer(queryset, many=True).data)

    def create(self, request):
        serializer = BookingCreateSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        vehicle = serializer.context['vehicle']
        starts_at = serializer.validated_data['starts_at']
        ends_at = serializer.validated_data['ends_at']
        now = timezone.now()

        with transaction.atomic():
            vehicle = Vehicle.objects.select_for_update().select_related('shop').get(pk=vehicle.pk)
            if not vehicle.is_active or not vehicle.is_available or vehicle.shop.approval_status != RentalShop.ApprovalStatus.APPROVED:
                raise ValidationError({'vehicle_id': 'This vehicle is not available for booking.'})
            refresh_booking_statuses(vehicle.pk)
            conflict = Booking.objects.select_for_update().filter(
                vehicle=vehicle,
                status__in=BLOCKING_STATUSES,
                starts_at__lt=ends_at,
                ends_at__gt=starts_at,
            ).exists()
            if conflict:
                raise BookingConflict()
            booking = Booking.objects.create(
                customer=request.user,
                vehicle=vehicle,
                starts_at=starts_at,
                ends_at=ends_at,
                status=Booking.Status.PENDING,
                expires_at=now + BOOKING_REQUEST_TTL,
                quoted_price=quote_price(vehicle, starts_at, ends_at),
                customer_note=serializer.validated_data.get('customer_note', '').strip(),
            )
            notify_booking(booking, BookingNotification.Event.REQUESTED, [booking.customer, vehicle.shop.owner])
        return Response(
            BookingSerializer(booking, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=['get'], permission_classes=[IsAuthenticated, IsApprovedShopOwner])
    def owner(self, request):
        refresh_booking_statuses()
        bookings = self.filter_queryset(self.get_queryset())
        return Response(self.get_serializer(bookings, many=True).data)

    @action(detail=False, methods=['get'], url_path='mine')
    def mine(self, request):
        refresh_booking_statuses()
        bookings = Booking.objects.filter(customer=request.user).select_related(
            'vehicle', 'vehicle__shop', 'customer',
        ).prefetch_related('vehicle__images', 'payments')
        return Response(self.get_serializer(bookings, many=True).data)

    def _owner_booking(self, request, pk):
        if not IsApprovedShopOwner().has_permission(request, self):
            raise PermissionDenied(IsApprovedShopOwner.message)
        if is_platform_admin(request.user):
            queryset = Booking.objects.select_related('vehicle', 'vehicle__shop', 'customer').prefetch_related('vehicle__images', 'payments')
        else:
            queryset = Booking.objects.filter(
                vehicle__shop__owner=request.user,
                vehicle__shop__approval_status=RentalShop.ApprovalStatus.APPROVED,
            ).select_related('vehicle', 'vehicle__shop', 'customer').prefetch_related('vehicle__images', 'payments')
        return get_object_or_404(queryset, pk=pk)

    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated, IsApprovedShopOwner])
    def accept(self, request, pk=None):
        booking = self._owner_booking(request, pk)
        expired = False
        with transaction.atomic():
            locked_vehicle = Vehicle.objects.select_for_update().get(pk=booking.vehicle_id)
            locked_booking = Booking.objects.select_for_update().get(pk=booking.pk)
            if locked_booking.status != Booking.Status.PENDING:
                raise ValidationError({'status': 'Only pending booking requests can be accepted.'})
            now = timezone.now()
            if locked_booking.expires_at <= now or locked_booking.starts_at <= now:
                locked_booking.status = Booking.Status.EXPIRED
                locked_booking.save(update_fields=['status', 'updated_at'])
                expired = True
            else:
                conflict = Booking.objects.select_for_update().filter(
                    vehicle=locked_vehicle,
                    status__in=(Booking.Status.APPROVED, Booking.Status.CONFIRMED, Booking.Status.ONGOING),
                    starts_at__lt=locked_booking.ends_at,
                    ends_at__gt=locked_booking.starts_at,
                ).exclude(pk=locked_booking.pk).exists()
                if conflict:
                    raise BookingConflict('Another booking is already reserved for this time.')
                locked_booking.status = Booking.Status.APPROVED
                locked_booking.responded_at = now
                locked_booking.payment_expires_at = now + PAYMENT_WINDOW
                locked_booking.owner_response_note = str(request.data.get('note', '')).strip()[:500]
                locked_booking.save(update_fields=['status', 'responded_at', 'payment_expires_at', 'owner_response_note', 'updated_at'])
                booking = locked_booking
                notify_booking(booking, BookingNotification.Event.APPROVED, [booking.customer])
        if expired:
            raise BookingConflict('This request expired after five minutes and can no longer be accepted.')
        return Response(BookingSerializer(booking, context={'request': request}).data)
    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated, IsApprovedShopOwner])
    def reject(self, request, pk=None):
        booking = self._owner_booking(request, pk)
        with transaction.atomic():
            locked_booking = Booking.objects.select_for_update().get(pk=booking.pk)
            if locked_booking.status == Booking.Status.PENDING and locked_booking.expires_at <= timezone.now():
                locked_booking.status = Booking.Status.EXPIRED
                locked_booking.save(update_fields=['status', 'updated_at'])
                expired = True
            else:
                if locked_booking.status != Booking.Status.PENDING:
                    raise ValidationError({'status': 'Only pending booking requests can be rejected.'})
                locked_booking.status = Booking.Status.REJECTED
                locked_booking.responded_at = timezone.now()
                locked_booking.owner_response_note = str(request.data.get('note', '')).strip()[:500]
                locked_booking.save(update_fields=['status', 'responded_at', 'owner_response_note', 'updated_at'])
                booking = locked_booking
                notify_booking(booking, BookingNotification.Event.REJECTED, [booking.customer])
                expired = False
        if expired:
            raise BookingConflict('This request expired after five minutes.')
        return Response(BookingSerializer(booking, context={'request': request}).data)

    @action(detail=False, methods=['get'])
    def dashboard(self, request):
        if request.user.role != 'CUSTOMER':
            raise PermissionDenied('Customer accounts only.')
        refresh_booking_statuses()
        qs = Booking.objects.filter(customer=request.user)
        now = timezone.now()
        return Response({'total': qs.count(), 'upcoming': qs.filter(status=Booking.Status.CONFIRMED, starts_at__gt=now).count(), 'active': qs.filter(status=Booking.Status.ONGOING).count(), 'completed': qs.filter(status=Booking.Status.COMPLETED).count(), 'pending': qs.filter(status=Booking.Status.PENDING).count(), 'awaiting_payment': qs.filter(status=Booking.Status.APPROVED).count()})

    @action(detail=False, methods=['get'], url_path='availability')
    def availability(self, request):
        from rest_framework import serializers

        class AvailabilityQuerySerializer(serializers.Serializer):
            vehicle_id = serializers.IntegerField(min_value=1)
            starts_at = serializers.DateTimeField()
            ends_at = serializers.DateTimeField()

        params = AvailabilityQuerySerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        values = params.validated_data
        vehicle = get_object_or_404(Vehicle.objects.select_related('shop'), pk=values['vehicle_id'], is_active=True, is_available=True, shop__approval_status=RentalShop.ApprovalStatus.APPROVED)
        start, end = values['starts_at'], values['ends_at']
        if start <= timezone.now() or end <= start:
            raise ValidationError({'dates': 'Choose a future pickup and a return after pickup.'})
        refresh_booking_statuses(vehicle.pk)
        available = not Booking.objects.filter(vehicle=vehicle, status__in=BLOCKING_STATUSES, starts_at__lt=end, ends_at__gt=start).exists()
        return Response({'available': available, 'quoted_price': str(quote_price(vehicle, start, end)), 'currency': 'NPR', 'pricing_unit': vehicle.pricing_unit})

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel(self, request, pk=None):
        booking = get_object_or_404(
            Booking.objects.filter(customer=request.user).select_related('vehicle', 'vehicle__shop', 'customer').prefetch_related('vehicle__images'),
            pk=pk,
        )
        refresh_booking_statuses(booking.vehicle_id)
        with transaction.atomic():
            locked_vehicle = Vehicle.objects.select_for_update().get(pk=booking.vehicle_id)
            locked_booking = Booking.objects.select_for_update().get(pk=booking.pk)
            if locked_booking.status == Booking.Status.PENDING and locked_booking.expires_at <= timezone.now():
                locked_booking.status = Booking.Status.EXPIRED
                locked_booking.save(update_fields=['status', 'updated_at'])
                expired = True
            else:
                if locked_booking.status not in (Booking.Status.PENDING, Booking.Status.APPROVED, Booking.Status.CONFIRMED):
                    raise ValidationError({'status': 'This booking can no longer be cancelled.'})
                if locked_booking.starts_at <= timezone.now():
                    raise ValidationError({'status': 'A rental that has already started cannot be cancelled here.'})
                if locked_booking.status == Booking.Status.APPROVED:
                    from apps.payments.models import Payment
                    Payment.objects.select_for_update().filter(
                        booking=locked_booking,
                        status=Payment.Status.PENDING,
                    ).update(
                        status=Payment.Status.VERIFICATION_REQUIRED,
                        gateway_status='BOOKING_CANCELLED_REQUIRES_CHECK',
                        updated_at=timezone.now(),
                    )
                locked_booking.status = Booking.Status.CANCELLED
                locked_booking.cancelled_at = timezone.now()
                locked_booking.save(update_fields=['status', 'cancelled_at', 'updated_at'])
                booking = locked_booking
                sync_vehicle_availability(locked_vehicle)
                notify_booking(booking, BookingNotification.Event.CANCELLED, [booking.customer, booking.vehicle.shop.owner])
                expired = False
        if expired:
            raise BookingConflict('This request expired after five minutes.')
        return Response(BookingSerializer(booking, context={'request': request}).data)


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = BookingNotification.objects.filter(user=request.user).select_related('booking')
        return Response({'unread_count': queryset.filter(is_read=False).count(), 'results': BookingNotificationSerializer(queryset, many=True).data})


class NotificationReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        notification = get_object_or_404(BookingNotification, pk=pk, user=request.user)
        notification.is_read = True
        notification.save(update_fields=['is_read'])
        return Response(BookingNotificationSerializer(notification).data)

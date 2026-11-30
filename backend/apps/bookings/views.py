from decimal import Decimal, ROUND_CEILING
from datetime import timedelta

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import RentalShop
from apps.accounts.permissions import IsApprovedShopOwner, is_platform_admin
from apps.vehicles.models import Vehicle

from .models import Booking
from .serializers import BookingCreateSerializer, BookingSerializer

BOOKING_REQUEST_TTL = timedelta(minutes=5)
BLOCKING_STATUSES = (Booking.Status.PENDING, Booking.Status.CONFIRMED)


class BookingConflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = 'This vehicle already has a booking for part of that time.'
    default_code = 'booking_conflict'


def refresh_booking_statuses(vehicle_id=None):
    now = timezone.now()
    pending = Booking.objects.filter(status=Booking.Status.PENDING, expires_at__lte=now)
    completed = Booking.objects.filter(status=Booking.Status.CONFIRMED, ends_at__lte=now)
    if vehicle_id is not None:
        pending = pending.filter(vehicle_id=vehicle_id)
        completed = completed.filter(vehicle_id=vehicle_id)
    pending.update(status=Booking.Status.EXPIRED, updated_at=now)
    completed.update(status=Booking.Status.COMPLETED, updated_at=now)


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
        ).prefetch_related('vehicle__images')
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
        ).prefetch_related('vehicle__images')
        return Response(self.get_serializer(bookings, many=True).data)

    def _owner_booking(self, request, pk):
        if not IsApprovedShopOwner().has_permission(request, self):
            raise PermissionDenied(IsApprovedShopOwner.message)
        if is_platform_admin(request.user):
            queryset = Booking.objects.select_related('vehicle', 'vehicle__shop', 'customer').prefetch_related('vehicle__images')
        else:
            queryset = Booking.objects.filter(
                vehicle__shop__owner=request.user,
                vehicle__shop__approval_status=RentalShop.ApprovalStatus.APPROVED,
            ).select_related('vehicle', 'vehicle__shop', 'customer').prefetch_related('vehicle__images')
        return get_object_or_404(queryset, pk=pk)

    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated, IsApprovedShopOwner])
    def accept(self, request, pk=None):
        booking = self._owner_booking(request, pk)
        now = timezone.now()
        expired = False
        with transaction.atomic():
            locked_vehicle = Vehicle.objects.select_for_update().get(pk=booking.vehicle_id)
            locked_booking = Booking.objects.select_for_update().get(pk=booking.pk)
            if locked_booking.status != Booking.Status.PENDING:
                raise ValidationError({'status': 'Only pending booking requests can be accepted.'})
            if locked_booking.expires_at <= now or locked_booking.starts_at <= now:
                locked_booking.status = Booking.Status.EXPIRED
                locked_booking.save(update_fields=['status', 'updated_at'])
                expired = True
            else:
                conflict = Booking.objects.select_for_update().filter(
                    vehicle=locked_vehicle,
                    status=Booking.Status.CONFIRMED,
                    starts_at__lt=locked_booking.ends_at,
                    ends_at__gt=locked_booking.starts_at,
                ).exclude(pk=locked_booking.pk).exists()
                if conflict:
                    raise BookingConflict('Another rental was confirmed for this time.')
                locked_booking.status = Booking.Status.CONFIRMED
                locked_booking.responded_at = now
                locked_booking.owner_response_note = str(request.data.get('note', '')).strip()[:500]
                locked_booking.save(update_fields=['status', 'responded_at', 'owner_response_note', 'updated_at'])
                booking = locked_booking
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
                expired = False
        if expired:
            raise BookingConflict('This request expired after five minutes.')
        return Response(BookingSerializer(booking, context={'request': request}).data)

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel(self, request, pk=None):
        booking = get_object_or_404(
            Booking.objects.filter(customer=request.user).select_related('vehicle', 'vehicle__shop', 'customer').prefetch_related('vehicle__images'),
            pk=pk,
        )
        with transaction.atomic():
            locked_booking = Booking.objects.select_for_update().get(pk=booking.pk)
            if locked_booking.status == Booking.Status.PENDING and locked_booking.expires_at <= timezone.now():
                locked_booking.status = Booking.Status.EXPIRED
                locked_booking.save(update_fields=['status', 'updated_at'])
                expired = True
            else:
                if locked_booking.status not in (Booking.Status.PENDING, Booking.Status.CONFIRMED):
                    raise ValidationError({'status': 'This booking can no longer be cancelled.'})
                if locked_booking.starts_at <= timezone.now():
                    raise ValidationError({'status': 'A rental that has already started cannot be cancelled here.'})
                locked_booking.status = Booking.Status.CANCELLED
                locked_booking.cancelled_at = timezone.now()
                locked_booking.save(update_fields=['status', 'cancelled_at', 'updated_at'])
                booking = locked_booking
                expired = False
        if expired:
            raise BookingConflict('This request expired after five minutes.')
        return Response(BookingSerializer(booking, context={'request': request}).data)

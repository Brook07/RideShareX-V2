from rest_framework import serializers
from django.utils import timezone

from apps.accounts.models import RentalShop
from apps.vehicles.models import Vehicle

from .models import Booking, BookingNotification


class BookingVehicleSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()
    shop_name = serializers.CharField(source='shop.shop_name', read_only=True)

    class Meta:
        model = Vehicle
        fields = ('id', 'name', 'brand', 'model', 'category', 'image', 'shop_name', 'daily_price', 'pricing_unit')

    def get_image(self, vehicle):
        image = vehicle.images.first()
        if not image:
            return None
        request = self.context.get('request')
        url = image.image.url
        return request.build_absolute_uri(url) if request else url


class BookingSerializer(serializers.ModelSerializer):
    vehicle = BookingVehicleSerializer(read_only=True)
    customer_name = serializers.SerializerMethodField()
    customer_email = serializers.EmailField(source='customer.email', read_only=True)
    can_cancel = serializers.SerializerMethodField()
    duration_units = serializers.SerializerMethodField()
    payment_status = serializers.SerializerMethodField()
    payment_reference = serializers.SerializerMethodField()
    payment_amount = serializers.SerializerMethodField()
    payment_verified_at = serializers.SerializerMethodField()
    payment_can_start = serializers.SerializerMethodField()
    shop_name = serializers.CharField(source='vehicle.shop.shop_name', read_only=True)

    class Meta:
        model = Booking
        fields = (
            'id', 'vehicle', 'customer_name', 'customer_email', 'starts_at', 'ends_at',
            'status', 'expires_at', 'payment_expires_at', 'quoted_price', 'customer_note',
            'owner_response_note', 'responded_at', 'cancelled_at', 'created_at', 'can_cancel',
            'duration_units', 'shop_name', 'payment_status', 'payment_reference', 'payment_amount', 'payment_verified_at', 'payment_can_start',
        )
        read_only_fields = fields

    def get_customer_name(self, booking):
        return booking.customer.get_full_name().strip() or booking.customer.email

    def get_can_cancel(self, booking):
        return (
            booking.status in (Booking.Status.PENDING, Booking.Status.APPROVED, Booking.Status.CONFIRMED)
            and booking.starts_at > timezone.now()
        )

    def get_payment_status(self, booking):
        payment = next(iter(booking.payments.all()), None)
        return payment.status if payment else None

    def get_payment_reference(self, booking):
        payment = next(iter(booking.payments.all()), None)
        return payment.gateway_reference if payment else None

    def get_payment_amount(self, booking):
        payment = next(iter(booking.payments.all()), None)
        return str(payment.amount) if payment else None

    def get_payment_verified_at(self, booking):
        payment = next(iter(booking.payments.all()), None)
        return payment.verified_at if payment else None

    def get_payment_can_start(self, booking):
        return (
            booking.status == Booking.Status.APPROVED
            and booking.payment_expires_at is not None
            and booking.payment_expires_at > timezone.now()
            and booking.starts_at > timezone.now()
        )

    def get_duration_units(self, booking):
        seconds = (booking.ends_at - booking.starts_at).total_seconds()
        divisor = {'hour': 3600, 'day': 86400, 'week': 604800}[booking.vehicle.pricing_unit]
        from decimal import Decimal, ROUND_CEILING
        return int(max(Decimal(1), (Decimal(str(seconds)) / divisor).to_integral_value(rounding=ROUND_CEILING)))


class BookingCreateSerializer(serializers.Serializer):
    vehicle_id = serializers.IntegerField(min_value=1)
    starts_at = serializers.DateTimeField()
    ends_at = serializers.DateTimeField()
    customer_note = serializers.CharField(required=False, allow_blank=True, max_length=500)

    def validate_vehicle_id(self, value):
        request = self.context['request']
        try:
            vehicle = Vehicle.objects.select_related('shop').get(pk=value)
        except Vehicle.DoesNotExist:
            raise serializers.ValidationError('This vehicle is not available.') from None
        if not vehicle.is_active or not vehicle.is_available or vehicle.shop.approval_status != RentalShop.ApprovalStatus.APPROVED:
            raise serializers.ValidationError('This vehicle is not available for booking.')
        if request.user.role != 'CUSTOMER':
            raise serializers.ValidationError('Only customer accounts can request a booking.')
        self.context['vehicle'] = vehicle
        return value

    def validate(self, attrs):
        starts_at = attrs['starts_at']
        ends_at = attrs['ends_at']
        if starts_at <= timezone.now():
            raise serializers.ValidationError({'starts_at': 'Choose a future start time.'})
        if ends_at <= starts_at:
            raise serializers.ValidationError({'ends_at': 'The end time must be after the start time.'})
        return attrs


class BookingNotificationSerializer(serializers.ModelSerializer):
    booking_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = BookingNotification
        fields = ('id', 'booking_id', 'event', 'title', 'message', 'is_read', 'created_at')


from django.db.models import Case, FloatField, Q, Value, When
from django.db.models.deletion import ProtectedError
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import RentalShop
from apps.accounts.geo import nearby_shop_distances, parse_location_query
from apps.accounts.permissions import IsApprovedShopOwner, is_platform_admin

from .models import Vehicle
from .permissions import VehicleAccessPermission
from .serializers import VehicleSerializer


class VehicleViewSet(viewsets.ModelViewSet):
    serializer_class = VehicleSerializer
    permission_classes = [VehicleAccessPermission]
    filterset_fields = {
        'category': ('exact',),
        'brand': ('exact',),
        'is_available': ('exact',),
        'daily_price': ('gte', 'lte'),
    }
    search_fields = ('name', 'brand', 'description', 'shop__shop_name', 'shop__address')
    ordering_fields = ('daily_price', 'created_at', 'name')
    ordering = ('-created_at',)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if getattr(self, '_shop_distances', None) is not None:
            context['shop_distances'] = self._shop_distances
        return context

    def _availability_interval(self):
        params = self.request.query_params
        starts_value = params.get('starts_at')
        ends_value = params.get('ends_at')
        if starts_value is None and ends_value is None:
            return None
        if not starts_value or not ends_value:
            raise ValidationError({'starts_at': 'Provide both starts_at and ends_at.'})
        starts_at = parse_datetime(starts_value)
        ends_at = parse_datetime(ends_value)
        if starts_at is None or ends_at is None:
            raise ValidationError({'starts_at': 'Use ISO 8601 date-time values.'})
        if timezone.is_naive(starts_at):
            starts_at = timezone.make_aware(starts_at, timezone.get_current_timezone())
        if timezone.is_naive(ends_at):
            ends_at = timezone.make_aware(ends_at, timezone.get_current_timezone())
        if starts_at <= timezone.now() or ends_at <= starts_at:
            raise ValidationError({'starts_at': 'Choose a future start and an end after the start.'})
        return starts_at, ends_at

    def filter_queryset(self, queryset):
        queryset = super().filter_queryset(queryset)
        if self.action != 'list':
            return queryset

        shop_id = self.request.query_params.get('shop_id')
        if shop_id is not None:
            try:
                shop_id = int(shop_id)
            except (TypeError, ValueError):
                raise ValidationError({'shop_id': 'Enter a valid rental shop ID.'}) from None
            if shop_id < 1:
                raise ValidationError({'shop_id': 'Enter a valid rental shop ID.'})
            queryset = queryset.filter(shop_id=shop_id)

        location = parse_location_query(self.request.query_params)
        self._shop_distances = None
        if location is not None:
            self._shop_distances = nearby_shop_distances(location)
            queryset = queryset.filter(shop_id__in=self._shop_distances)

        interval = self._availability_interval()
        if interval:
            from apps.bookings.models import Booking

            starts_at, ends_at = interval
            now = timezone.now()
            blocking_booking = Q(bookings__starts_at__lt=ends_at, bookings__ends_at__gt=starts_at) & (
                Q(bookings__status__in=(Booking.Status.CONFIRMED, Booking.Status.ONGOING))
                | Q(bookings__status=Booking.Status.PENDING, bookings__expires_at__gt=now)
                | Q(
                    bookings__status=Booking.Status.APPROVED,
                    bookings__payment_expires_at__gt=now,
                    bookings__starts_at__gt=now,
                )
            )
            queryset = queryset.exclude(blocking_booking).distinct()

        sort = self.request.query_params.get('sort')
        if sort:
            if sort not in ('default', 'nearest', 'price_asc', 'price_desc', 'relevance'):
                raise ValidationError({'sort': 'Choose default, nearest, price_asc, price_desc, or relevance.'})
            if sort == 'nearest':
                if self._shop_distances is None:
                    raise ValidationError({'sort': 'Nearest sorting requires latitude and longitude.'})
                if self._shop_distances:
                    distance_order = Case(
                        *(When(shop_id=shop_id, then=Value(distance)) for shop_id, distance in self._shop_distances.items()),
                        output_field=FloatField(),
                    )
                    queryset = queryset.order_by(distance_order, 'name', 'pk')
            elif sort == 'price_asc':
                queryset = queryset.order_by('daily_price', 'name', 'pk')
            elif sort == 'price_desc':
                queryset = queryset.order_by('-daily_price', 'name', 'pk')
            elif sort == 'relevance':
                term = self.request.query_params.get('search', '').strip()
                if term:
                    exact_match = Q(name__iexact=term) | Q(brand__iexact=term) | Q(model__iexact=term)
                    prefix_match = Q(name__istartswith=term) | Q(brand__istartswith=term) | Q(model__istartswith=term)
                    queryset = queryset.order_by(
                        Case(When(exact_match, then=Value(0)), When(prefix_match, then=Value(1)), default=Value(2), output_field=FloatField()),
                        '-created_at',
                    )
        return queryset

    def get_queryset(self):
        vehicles = Vehicle.objects.select_related('shop', 'shop__owner').prefetch_related('images')
        user = self.request.user
        if is_platform_admin(user):
            return vehicles

        shop = RentalShop.objects.filter(
            owner=user,
            approval_status=RentalShop.ApprovalStatus.APPROVED,
        ).first() if user.is_authenticated and user.role == 'SHOP_OWNER' else None

        if self.action == 'mine':
            return vehicles.filter(shop=shop) if shop else vehicles.none()

        if shop and self.action in ('retrieve', 'update', 'partial_update', 'destroy'):
            return vehicles.filter(shop=shop)

        public_listings = vehicles.filter(
            is_active=True,
            shop__approval_status=RentalShop.ApprovalStatus.APPROVED,
        )
        if self.action == 'list' and self.request.query_params.get('include_unavailable') == 'true':
            return public_listings
        return public_listings.filter(is_available=True)

    def perform_create(self, serializer):
        user = self.request.user
        if is_platform_admin(user):
            shop_id = serializer.validated_data.get('shop_id')
            if not shop_id:
                raise serializers.ValidationError({'shop_id': 'Choose a rental shop for this vehicle.'})
            try:
                shop = RentalShop.objects.get(pk=shop_id)
            except RentalShop.DoesNotExist:
                raise serializers.ValidationError({'shop_id': 'Rental shop not found.'}) from None
        else:
            shop = RentalShop.objects.get(
                owner=user,
                approval_status=RentalShop.ApprovalStatus.APPROVED,
            )
        serializer.save(shop=shop)

    def destroy(self, request, *args, **kwargs):
        vehicle = self.get_object()
        try:
            self.perform_destroy(vehicle)
        except ProtectedError:
            return Response(
                {'detail': 'This vehicle has booking history and cannot be deleted.'},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=False,
        methods=['get'],
        permission_classes=[IsAuthenticated, IsApprovedShopOwner],
    )
    def mine(self, request):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        return Response(self.get_serializer(queryset, many=True).data)

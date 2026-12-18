from rest_framework import serializers

from .models import RentalShop, RentalShopNotification


class PrivateShopDocumentField(serializers.FileField):
    def to_representation(self, value):
        if not value:
            return None
        return f'/api/auth/shops/{self.parent.instance.pk}/document/'


class RentalShopSerializer(serializers.ModelSerializer):
    business_registration_document = PrivateShopDocumentField(required=False)
    owner_name = serializers.SerializerMethodField()
    owner_email = serializers.EmailField(source='owner.email', read_only=True)
    verified_by_email = serializers.EmailField(source='verified_by.email', read_only=True)

    class Meta:
        model = RentalShop
        fields = [
            'id', 'shop_name', 'owner_name', 'owner_email', 'contact_number',
            'address', 'business_registration_number',
            'latitude', 'longitude',
            'business_registration_details', 'business_registration_document', 'approval_status', 'verified_by_email',
            'reviewed_at', 'review_notes', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'owner_name', 'owner_email', 'approval_status',
            'latitude', 'longitude',
            'verified_by_email', 'reviewed_at', 'review_notes',
            'created_at', 'updated_at',
        ]

    def get_owner_name(self, obj):
        return obj.owner.get_full_name().strip() or obj.owner.email

    def validate_contact_number(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Enter a contact number.')
        return value

    def validate_business_registration_number(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Enter the business registration number.')
        return value

    def validate_business_registration_document(self, value):
        if value and value.size > 10 * 1024 * 1024:
            raise serializers.ValidationError('The registration document must be 10 MB or smaller.')
        return value

    def validate_shop_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Enter the shop name.')
        return value

    def validate_address(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Enter the shop address.')
        return value


class RentalShopNotificationSerializer(serializers.ModelSerializer):
    type = serializers.SerializerMethodField()
    booking_id = serializers.SerializerMethodField()

    class Meta:
        model = RentalShopNotification
        fields = ['id', 'type', 'booking_id', 'title', 'message', 'is_read', 'created_at']

    def get_type(self, obj):
        return 'shop_application'

    def get_booking_id(self, obj):
        return None


class RentalShopLocationSerializer(serializers.ModelSerializer):
    latitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, min_value=-90, max_value=90,
        allow_null=True, required=False,
    )
    longitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, min_value=-180, max_value=180,
        allow_null=True, required=False,
    )
    address = serializers.CharField(max_length=255, required=False)

    class Meta:
        model = RentalShop
        fields = ('id', 'shop_name', 'address', 'latitude', 'longitude', 'approval_status')
        read_only_fields = ('id', 'shop_name', 'approval_status')

    def validate_address(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Choose a location with an address.')
        return value

    def validate(self, attrs):
        latitude = attrs.get('latitude', self.instance.latitude if self.instance else None)
        longitude = attrs.get('longitude', self.instance.longitude if self.instance else None)
        if (latitude is None) != (longitude is None):
            raise serializers.ValidationError('Latitude and longitude must both be set or both be empty.')
        return attrs


class RentalShopLocationPinSerializer(serializers.ModelSerializer):
    available_vehicle_count = serializers.IntegerField(read_only=True)
    distance_km = serializers.SerializerMethodField()

    class Meta:
        model = RentalShop
        fields = ('id', 'shop_name', 'address', 'contact_number', 'latitude', 'longitude', 'available_vehicle_count', 'distance_km')

    def get_fields(self):
        fields = super().get_fields()
        if 'shop_distances' not in self.context:
            fields.pop('distance_km', None)
        return fields

    def get_distance_km(self, obj):
        distance = self.context['shop_distances'].get(obj.pk)
        return round(distance, 1) if distance is not None else None

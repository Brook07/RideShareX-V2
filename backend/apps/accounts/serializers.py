from rest_framework import serializers

from .models import RentalShop, RentalShopNotification


class RentalShopSerializer(serializers.ModelSerializer):
    owner_name = serializers.SerializerMethodField()
    owner_email = serializers.EmailField(source='owner.email', read_only=True)
    verified_by_email = serializers.EmailField(source='verified_by.email', read_only=True)

    class Meta:
        model = RentalShop
        fields = [
            'id', 'shop_name', 'owner_name', 'owner_email', 'contact_number',
            'address', 'business_registration_number',
            'business_registration_details', 'approval_status', 'verified_by_email',
            'reviewed_at', 'review_notes', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'owner_name', 'owner_email', 'approval_status',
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

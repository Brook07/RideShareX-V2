import json

from rest_framework import serializers

from apps.accounts.models import RentalShop
from apps.accounts.permissions import is_platform_admin

from .models import Vehicle, VehicleImage

MAX_IMAGES_PER_VEHICLE = 8
MAX_IMAGE_SIZE = 10 * 1024 * 1024


class SpecificationsField(serializers.JSONField):
    def to_internal_value(self, data):
        if isinstance(data, str):
            try:
                data = json.loads(data)
            except (TypeError, ValueError):
                raise serializers.ValidationError('Enter specifications as a valid JSON object.') from None
        if not isinstance(data, dict):
            raise serializers.ValidationError('Specifications must be a JSON object.')
        return super().to_internal_value(data)


class VehicleImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = VehicleImage
        fields = ('id', 'image', 'alt_text', 'position')


class ShopSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = RentalShop
        fields = ('id', 'shop_name', 'contact_number', 'address')


class VehicleSerializer(serializers.ModelSerializer):
    shop = ShopSummarySerializer(read_only=True)
    shop_id = serializers.IntegerField(write_only=True, required=False, min_value=1)
    images = VehicleImageSerializer(many=True, read_only=True)
    uploaded_images = serializers.ListField(
        child=serializers.ImageField(),
        write_only=True,
        required=False,
        allow_empty=True,
    )
    clear_images = serializers.BooleanField(write_only=True, required=False, default=False)
    specifications = SpecificationsField(required=False)

    class Meta:
        model = Vehicle
        fields = (
            'id', 'name', 'brand', 'category', 'daily_price', 'description',
            'specifications', 'is_active', 'shop', 'shop_id', 'images',
            'uploaded_images', 'clear_images', 'created_at', 'updated_at',
        )
        read_only_fields = ('id', 'shop', 'images', 'created_at', 'updated_at')

    def validate_name(self, value):
        if not value.strip():
            raise serializers.ValidationError('Enter a vehicle name.')
        return value.strip()

    def validate_brand(self, value):
        if not value.strip():
            raise serializers.ValidationError('Enter a vehicle brand.')
        return value.strip()

    def validate_description(self, value):
        if not value.strip():
            raise serializers.ValidationError('Enter a vehicle description.')
        return value.strip()

    def validate_uploaded_images(self, files):
        if len(files) > MAX_IMAGES_PER_VEHICLE:
            raise serializers.ValidationError(f'Upload no more than {MAX_IMAGES_PER_VEHICLE} images at a time.')
        for image in files:
            if image.size > MAX_IMAGE_SIZE:
                raise serializers.ValidationError('Each image must be 10 MB or smaller.')
        return files

    def validate(self, attrs):
        request = self.context.get('request')
        if 'shop_id' in attrs and request and not is_platform_admin(request.user):
            raise serializers.ValidationError({'shop_id': 'Vehicles are always assigned to your approved shop.'})
        if self.instance and 'shop_id' in attrs:
            raise serializers.ValidationError({'shop_id': 'A vehicle cannot be moved to another shop.'})
        return attrs

    def create(self, validated_data):
        uploaded_images = validated_data.pop('uploaded_images', [])
        validated_data.pop('clear_images', None)
        validated_data.pop('shop_id', None)
        vehicle = Vehicle.objects.create(**validated_data)
        self._save_images(vehicle, uploaded_images)
        return vehicle

    def update(self, instance, validated_data):
        uploaded_images = validated_data.pop('uploaded_images', None)
        clear_images = validated_data.pop('clear_images', False)
        validated_data.pop('shop_id', None)
        vehicle = super().update(instance, validated_data)
        if uploaded_images is not None or clear_images:
            for image in vehicle.images.all():
                image.image.delete(save=False)
            vehicle.images.all().delete()
            self._save_images(vehicle, uploaded_images or [])
        return vehicle

    @staticmethod
    def _save_images(vehicle, images):
        VehicleImage.objects.bulk_create([
            VehicleImage(vehicle=vehicle, image=image, position=index)
            for index, image in enumerate(images)
        ])

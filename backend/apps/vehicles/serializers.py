import json
from decimal import Decimal
from uuid import uuid4

from PIL import Image as PILImage, UnidentifiedImageError
from django.db import transaction
from rest_framework import serializers

from apps.accounts.models import RentalShop
from apps.accounts.permissions import is_platform_admin

from .models import Vehicle, VehicleImage

MAX_IMAGES_PER_VEHICLE = 8
MAX_IMAGE_SIZE = 5 * 1024 * 1024
ALLOWED_IMAGE_FORMATS = {'JPEG': 'jpg', 'PNG': 'png', 'WEBP': 'webp'}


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
    distance_km = serializers.SerializerMethodField()
    shop_id = serializers.IntegerField(write_only=True, required=False, min_value=1)
    daily_price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal('0.01'), required=False)
    rental_price = serializers.DecimalField(source='daily_price', max_digits=10, decimal_places=2, min_value=Decimal('0.01'), required=False)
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
            'id', 'name', 'brand', 'model', 'registration_number', 'category',
            'daily_price', 'rental_price', 'pricing_unit', 'fuel_type', 'transmission',
            'seating_capacity', 'description', 'specifications', 'is_active',
            'is_available', 'shop', 'shop_id', 'images', 'distance_km',
            'uploaded_images', 'clear_images', 'created_at', 'updated_at',
        )
        read_only_fields = ('id', 'shop', 'images', 'created_at', 'updated_at')

    def get_fields(self):
        fields = super().get_fields()
        if 'shop_distances' not in self.context:
            fields.pop('distance_km', None)
        return fields

    def get_distance_km(self, obj):
        distances = self.context.get('shop_distances')
        distance = distances.get(obj.shop_id) if distances is not None else None
        return round(distance, 1) if distance is not None else None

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
                raise serializers.ValidationError('Each image must be 5 MB or smaller.')
            try:
                image.seek(0)
                with PILImage.open(image) as decoded:
                    image_format = decoded.format
                    decoded.verify()
            except (UnidentifiedImageError, OSError, ValueError, PILImage.DecompressionBombError):
                raise serializers.ValidationError('Upload a valid JPEG, PNG, or WebP image.') from None
            finally:
                image.seek(0)
            if image_format not in ALLOWED_IMAGE_FORMATS:
                raise serializers.ValidationError('Upload a valid JPEG, PNG, or WebP image.')
            image.name = f'{uuid4().hex}.{ALLOWED_IMAGE_FORMATS[image_format]}'
        return files

    def validate(self, attrs):
        request = self.context.get('request')
        if not self.instance and 'daily_price' not in attrs:
            raise serializers.ValidationError({'rental_price': 'Enter a rental price.'})
        if 'shop_id' in attrs and request and not is_platform_admin(request.user):
            raise serializers.ValidationError({'shop_id': 'Vehicles are always assigned to your approved shop.'})
        if self.instance and 'shop_id' in attrs:
            raise serializers.ValidationError({'shop_id': 'A vehicle cannot be moved to another shop.'})
        if self.instance and attrs.get('is_available') is True:
            from apps.bookings.models import Booking
            if Booking.objects.filter(
                vehicle=self.instance,
                status__in=(Booking.Status.CONFIRMED, Booking.Status.ONGOING),
            ).exists():
                raise serializers.ValidationError({'is_available': 'This vehicle has an active booking and cannot be made available yet.'})
        return attrs

    def create(self, validated_data):
        uploaded_images = validated_data.pop('uploaded_images', [])
        validated_data.pop('clear_images', None)
        validated_data.pop('shop_id', None)
        saved_images = []
        try:
            with transaction.atomic():
                vehicle = Vehicle.objects.create(**validated_data)
                saved_images = self._save_images(vehicle, uploaded_images)
        except Exception:
            for vehicle_image in saved_images:
                vehicle_image.image.delete(save=False)
            raise
        return vehicle

    def update(self, instance, validated_data):
        uploaded_images = validated_data.pop('uploaded_images', None)
        clear_images = validated_data.pop('clear_images', False)
        validated_data.pop('shop_id', None)
        replace_images = uploaded_images is not None or clear_images
        new_images = []
        try:
            with transaction.atomic():
                old_images = list(instance.images.all()) if replace_images else []
                vehicle = super().update(instance, validated_data)
                if uploaded_images:
                    new_images = self._save_images(vehicle, uploaded_images)
                if replace_images:
                    for old_image in old_images:
                        old_image.delete()
        except Exception:
            for vehicle_image in new_images:
                vehicle_image.image.delete(save=False)
            raise
        return vehicle

    @staticmethod
    def _save_images(vehicle, images):
        saved_images = []
        try:
            for index, image in enumerate(images):
                vehicle_image = VehicleImage(vehicle=vehicle, image=image, position=index)
                saved_images.append(vehicle_image)
                vehicle_image.save()
        except Exception:
            for vehicle_image in saved_images:
                vehicle_image.image.delete(save=False)
            raise
        return saved_images

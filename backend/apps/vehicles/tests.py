from io import BytesIO
import os
from datetime import timedelta
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from unittest.mock import patch
from rest_framework import status
from rest_framework.test import APIClient
from PIL import Image

from apps.accounts.models import RentalShop
from apps.bookings.models import Booking

from .models import Vehicle

User = get_user_model()


class VehicleApiTests(TestCase):
    def setUp(self):
        self.media_directory = TemporaryDirectory()
        self.addCleanup(self.media_directory.cleanup)
        media_override = override_settings(MEDIA_ROOT=self.media_directory.name)
        media_override.enable()
        self.addCleanup(media_override.disable)
        self.owner = User.objects.create_user(
            username='owner@example.com', email='owner@example.com', password='StrongPass123!', role='SHOP_OWNER'
        )
        self.other_owner = User.objects.create_user(
            username='other@example.com', email='other@example.com', password='StrongPass123!', role='SHOP_OWNER'
        )
        self.customer = User.objects.create_user(
            username='customer@example.com', email='customer@example.com', password='StrongPass123!'
        )
        self.admin = User.objects.create_superuser(
            username='admin@example.com', email='admin@example.com', password='StrongPass123!'
        )
        self.shop = self.make_shop(self.owner)
        self.other_shop = self.make_shop(self.other_owner, name='Other Motors')
        self.client = APIClient()

    def make_shop(self, owner, name='Valley Motors', approval_status=RentalShop.ApprovalStatus.APPROVED):
        return RentalShop.objects.create(
            owner=owner,
            shop_name=name,
            contact_number='+977 9800000000',
            address='Kathmandu, Nepal',
            business_registration_number=f'REG-{owner.pk}',
            approval_status=approval_status,
        )

    def vehicle_data(self, **overrides):
        return {
            'name': 'Civic',
            'brand': 'Honda',
            'model': 'Civic EX',
            'registration_number': 'BA-1-PA-1234',
            'category': 'car',
            'daily_price': '45.00',
            'pricing_unit': 'day',
            'fuel_type': 'petrol',
            'transmission': 'automatic',
            'seating_capacity': 5,
            'description': 'A comfortable city car.',
            'specifications': {'seats': 5, 'transmission': 'automatic'},
            **overrides,
        }

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    @staticmethod
    def image_upload(name='ride.png', color='teal'):
        image_buffer = BytesIO()
        Image.new('RGB', (2, 2), color).save(image_buffer, format='PNG')
        return SimpleUploadedFile(name, image_buffer.getvalue(), content_type='image/png')

    def test_public_list_only_contains_active_vehicles_from_approved_shops(self):
        public_vehicle = Vehicle.objects.create(shop=self.shop, **self.vehicle_data())
        Vehicle.objects.create(shop=self.shop, is_active=False, **self.vehicle_data(name='Hidden'))
        pending_shop = self.make_shop(self.customer, 'Pending Motors', RentalShop.ApprovalStatus.PENDING)
        Vehicle.objects.create(shop=pending_shop, **self.vehicle_data(name='Unapproved shop car'))

        response = self.client.get('/api/vehicles/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in response.data], [public_vehicle.pk])

    def test_approved_owner_can_create_view_update_and_delete_own_vehicle(self):
        self.authenticate(self.owner)
        payload = self.vehicle_data()
        payload['rental_price'] = payload.pop('daily_price')
        response = self.client.post('/api/vehicles/', payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        vehicle_id = response.data['id']
        vehicle = Vehicle.objects.get(pk=vehicle_id)
        self.assertEqual(vehicle.shop, self.shop)
        self.assertEqual(vehicle.specifications['seats'], 5)
        self.assertEqual(vehicle.model, 'Civic EX')
        self.assertEqual(response.data['rental_price'], '45.00')
        self.assertEqual(response.data['pricing_unit'], 'day')
        self.assertTrue(vehicle.is_available)
        self.assertEqual(self.client.get('/api/vehicles/mine/').status_code, status.HTTP_200_OK)

        response = self.client.patch(
            f'/api/vehicles/{vehicle_id}/', {'daily_price': '52.00'}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        vehicle.refresh_from_db()
        self.assertEqual(str(vehicle.daily_price), '52.00')

        response = self.client.delete(f'/api/vehicles/{vehicle_id}/')
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Vehicle.objects.filter(pk=vehicle_id).exists())

    def test_owner_cannot_access_another_shops_vehicle_or_reassign_create(self):
        other_vehicle = Vehicle.objects.create(shop=self.other_shop, **self.vehicle_data(name='Other car'))
        self.authenticate(self.owner)

        self.assertEqual(self.client.get(f'/api/vehicles/{other_vehicle.pk}/').status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.patch(
            f'/api/vehicles/{other_vehicle.pk}/', {'name': 'Stolen'}, format='json'
        ).status_code, status.HTTP_404_NOT_FOUND)
        response = self.client.post('/api/vehicles/', self.vehicle_data(shop_id=self.other_shop.pk), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        other_vehicle.refresh_from_db()
        self.assertEqual(other_vehicle.name, 'Other car')

    def test_customer_and_unapproved_owner_cannot_manage_vehicles(self):
        self.authenticate(self.customer)
        self.assertEqual(self.client.post('/api/vehicles/', self.vehicle_data(), format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.delete('/api/vehicles/1/').status_code, status.HTTP_403_FORBIDDEN)

        pending_owner = User.objects.create_user(
            username='pending@example.com', email='pending@example.com', password='StrongPass123!', role='SHOP_OWNER'
        )
        self.make_shop(pending_owner, 'Pending Motors', RentalShop.ApprovalStatus.PENDING)
        self.authenticate(pending_owner)
        self.assertEqual(self.client.post('/api/vehicles/', self.vehicle_data(), format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get('/api/vehicles/mine/').status_code, status.HTTP_403_FORBIDDEN)

    def test_vehicle_detail_is_public_only_when_vehicle_and_shop_are_active_and_approved(self):
        active_vehicle = Vehicle.objects.create(shop=self.shop, **self.vehicle_data())
        inactive_vehicle = Vehicle.objects.create(shop=self.shop, is_active=False, **self.vehicle_data(name='Inactive'))
        pending_shop = self.make_shop(self.customer, 'Pending Motors', RentalShop.ApprovalStatus.PENDING)
        pending_vehicle = Vehicle.objects.create(shop=pending_shop, **self.vehicle_data(name='Pending'))

        self.assertEqual(self.client.get(f'/api/vehicles/{active_vehicle.pk}/').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(f'/api/vehicles/{inactive_vehicle.pk}/').status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get(f'/api/vehicles/{pending_vehicle.pk}/').status_code, status.HTTP_404_NOT_FOUND)

    def test_admin_can_create_for_and_manage_any_shop(self):
        self.authenticate(self.admin)
        response = self.client.post(
            '/api/vehicles/', self.vehicle_data(shop_id=self.other_shop.pk), format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        vehicle = Vehicle.objects.get(pk=response.data['id'])
        self.assertEqual(vehicle.shop, self.other_shop)
        self.assertEqual(self.client.delete(f'/api/vehicles/{vehicle.pk}/').status_code, status.HTTP_204_NO_CONTENT)

    def test_listing_validation_and_image_upload(self):
        self.authenticate(self.owner)
        invalid = self.client.post('/api/vehicles/', self.vehicle_data(daily_price='0'), format='json')
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)

        response = self.client.post('/api/vehicles/', {
            **self.vehicle_data(specifications='{"seats": 2}'),
            'uploaded_images': [self.image_upload()],
        }, format='multipart')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(len(response.data['images']), 1)
        vehicle_image = Vehicle.objects.get(pk=response.data['id']).images.get()
        self.assertTrue(vehicle_image.image.name.startswith('vehicles/'))
        self.assertTrue(vehicle_image.image.storage.exists(vehicle_image.image.name))
        self.assertTrue(response.data['images'][0]['image'].startswith('http://testserver/media/vehicles/'))

    def test_replacing_an_image_preserves_old_file_until_update_succeeds(self):
        self.authenticate(self.owner)
        vehicle = Vehicle.objects.create(shop=self.shop, **self.vehicle_data())
        original = vehicle.images.create(image=self.image_upload('original.png'))
        original_path = original.image.path

        unchanged = self.client.patch(f'/api/vehicles/{vehicle.pk}/', {'name': 'Civic update'}, format='json')
        self.assertEqual(unchanged.status_code, status.HTTP_200_OK)
        self.assertTrue(os.path.exists(original_path))

        invalid_image = SimpleUploadedFile('bad.png', b'not an image', content_type='image/png')
        failed_replacement = self.client.patch(
            f'/api/vehicles/{vehicle.pk}/', {'uploaded_images': [invalid_image]}, format='multipart'
        )
        self.assertEqual(failed_replacement.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(os.path.exists(original_path))

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.patch(
                f'/api/vehicles/{vehicle.pk}/',
                {'uploaded_images': [self.image_upload('replacement.png', 'purple')]},
                format='multipart',
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        replacement = vehicle.images.get()
        self.assertNotEqual(replacement.image.path, original_path)
        self.assertTrue(replacement.image.storage.exists(replacement.image.name))
        self.assertFalse(os.path.exists(original_path))

    def test_deleting_a_vehicle_removes_local_image_file(self):
        self.authenticate(self.owner)
        vehicle = Vehicle.objects.create(shop=self.shop, **self.vehicle_data())
        vehicle_image = vehicle.images.create(image=self.image_upload())
        image_path = vehicle_image.image.path

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(f'/api/vehicles/{vehicle.pk}/')

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(os.path.exists(image_path))

    def test_image_upload_rejects_unsupported_and_oversized_files(self):
        self.authenticate(self.owner)
        invalid_image = SimpleUploadedFile('fake.jpg', b'not an image', content_type='image/jpeg')
        response = self.client.post('/api/vehicles/', {
            **self.vehicle_data(specifications='{}'), 'uploaded_images': [invalid_image],
        }, format='multipart')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        with patch('apps.vehicles.serializers.MAX_IMAGE_SIZE', 1):
            response = self.client.post('/api/vehicles/', {
                **self.vehicle_data(specifications='{}'), 'uploaded_images': [self.image_upload()],
            }, format='multipart')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('5 MB or smaller', str(response.data))

    def test_marketplace_can_filter_availability_and_price(self):
        available = Vehicle.objects.create(shop=self.shop, **self.vehicle_data(daily_price='40.00'))
        Vehicle.objects.create(shop=self.shop, is_available=False, **self.vehicle_data(name='Unavailable', daily_price='50.00'))

        response = self.client.get('/api/vehicles/?is_available=true&daily_price__lte=45')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in response.data], [available.pk])

    def test_location_filter_returns_nearby_distance_and_excludes_unlocated_shops(self):
        self.shop.latitude, self.shop.longitude = 27.7172, 85.324
        self.shop.save(update_fields=['latitude', 'longitude', 'updated_at'])
        self.other_shop.latitude, self.other_shop.longitude = 27.72, 85.324
        self.other_shop.save(update_fields=['latitude', 'longitude', 'updated_at'])
        nearby = Vehicle.objects.create(shop=self.shop, **self.vehicle_data(name='Near Civic'))
        closer_shop_vehicle = Vehicle.objects.create(shop=self.other_shop, **self.vehicle_data(name='Close Civic'))
        far_shop = self.make_shop(self.customer, 'Far Motors')
        far_shop.latitude, far_shop.longitude = 27.9, 85.324
        far_shop.save(update_fields=['latitude', 'longitude', 'updated_at'])
        Vehicle.objects.create(shop=far_shop, **self.vehicle_data(name='Far Civic'))
        unlocated_shop = self.make_shop(self.admin, 'Unlocated Motors')
        Vehicle.objects.create(shop=unlocated_shop, **self.vehicle_data(name='Unlocated Civic'))

        response = self.client.get('/api/vehicles/?latitude=27.7172&longitude=85.324&radius_km=5&sort=nearest')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in response.data], [nearby.pk, closer_shop_vehicle.pk])
        self.assertEqual(response.data[0]['distance_km'], 0.0)

    def test_location_filters_combine_with_existing_search_category_price_and_sort_filters(self):
        self.shop.latitude, self.shop.longitude = 27.7172, 85.324
        self.shop.save(update_fields=['latitude', 'longitude', 'updated_at'])
        honda = Vehicle.objects.create(shop=self.shop, **self.vehicle_data(name='Civic', brand='Honda', daily_price='100'))
        Vehicle.objects.create(shop=self.shop, **self.vehicle_data(name='Fit', brand='Honda', category='suv', daily_price='50'))
        Vehicle.objects.create(shop=self.shop, **self.vehicle_data(name='Accord', brand='Honda', daily_price='500'))

        response = self.client.get(
            '/api/vehicles/?latitude=27.7172&longitude=85.324&radius_km=10&search=Honda&category=car&daily_price__lte=200&sort=price_asc'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in response.data], [honda.pk])
        self.assertIn('distance_km', response.data[0])

    def test_invalid_location_radius_and_nearest_sort_without_location_are_rejected(self):
        for query in (
            'latitude=91&longitude=85&radius_km=10',
            'latitude=27&longitude=85&radius_km=0',
            'latitude=nan&longitude=85&radius_km=10',
            'sort=nearest',
        ):
            response = self.client.get(f'/api/vehicles/?{query}')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unavailable_listings_remain_hidden_unless_requested(self):
        available = Vehicle.objects.create(shop=self.shop, **self.vehicle_data(name='Available Civic'))
        unavailable = Vehicle.objects.create(shop=self.shop, is_available=False, **self.vehicle_data(name='Unavailable Civic'))
        ordinary = self.client.get('/api/vehicles/')
        inclusive = self.client.get('/api/vehicles/?include_unavailable=true&sort=price_asc')
        self.assertEqual([item['id'] for item in ordinary.data], [available.pk])
        self.assertEqual({item['id'] for item in inclusive.data}, {available.pk, unavailable.pk})

    def test_public_shop_filter_returns_all_shop_vehicles_and_validates_id(self):
        own = Vehicle.objects.create(shop=self.shop, **self.vehicle_data(name='Valley car'))
        other = Vehicle.objects.create(shop=self.other_shop, **self.vehicle_data(name='Other car'))
        unavailable = Vehicle.objects.create(shop=self.shop, is_available=False, **self.vehicle_data(name='Unavailable car'))

        response = self.client.get(f'/api/vehicles/?shop_id={self.shop.pk}&include_unavailable=true')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({item['id'] for item in response.data}, {own.pk, unavailable.pk})
        self.assertNotIn(other.pk, {item['id'] for item in response.data})
        self.assertEqual(self.client.get('/api/vehicles/?shop_id=nope').status_code, status.HTTP_400_BAD_REQUEST)

    def test_rental_dates_exclude_conflicting_bookings(self):
        reserved = Vehicle.objects.create(shop=self.shop, **self.vehicle_data(name='Reserved Civic'))
        free = Vehicle.objects.create(shop=self.shop, **self.vehicle_data(name='Free Civic'))
        now = timezone.now()
        starts_at = now + timedelta(days=2)
        ends_at = starts_at + timedelta(days=2)
        Booking.objects.create(
            customer=self.customer,
            vehicle=reserved,
            starts_at=starts_at,
            ends_at=ends_at,
            status=Booking.Status.CONFIRMED,
            expires_at=now + timedelta(minutes=5),
            quoted_price='100.00',
        )

        response = self.client.get('/api/vehicles/', {
            'starts_at': (starts_at + timedelta(hours=1)).isoformat(),
            'ends_at': (ends_at + timedelta(hours=1)).isoformat(),
        })

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in response.data], [free.pk])

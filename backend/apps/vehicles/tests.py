from io import BytesIO
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient
from PIL import Image

from apps.accounts.models import RentalShop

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
            'category': 'car',
            'daily_price': '45.00',
            'description': 'A comfortable city car.',
            'specifications': {'seats': 5, 'transmission': 'automatic'},
            **overrides,
        }

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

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
        response = self.client.post('/api/vehicles/', self.vehicle_data(), format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        vehicle_id = response.data['id']
        vehicle = Vehicle.objects.get(pk=vehicle_id)
        self.assertEqual(vehicle.shop, self.shop)
        self.assertEqual(vehicle.specifications['seats'], 5)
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

        image_buffer = BytesIO()
        Image.new('RGB', (2, 2), 'teal').save(image_buffer, format='PNG')
        response = self.client.post('/api/vehicles/', {
            **self.vehicle_data(specifications='{"seats": 2}'),
            'uploaded_images': [SimpleUploadedFile('ride.png', image_buffer.getvalue(), content_type='image/png')],
        }, format='multipart')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(len(response.data['images']), 1)

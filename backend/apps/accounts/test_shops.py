from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch
from rest_framework.test import APIRequestFactory
from rest_framework import status
from rest_framework.test import APIClient

from .models import RentalShop, RentalShopNotification
from .permissions import IsApprovedShopOwner

User = get_user_model()


class RentalShopWorkflowTests(TestCase):
    def setUp(self):
        self.customer = User.objects.create_user(
            username='customer@example.com', email='customer@example.com', password='StrongPass123!'
        )
        self.other_customer = User.objects.create_user(
            username='other@example.com', email='other@example.com', password='StrongPass123!'
        )
        self.admin = User.objects.create_superuser(
            username='admin@example.com', email='admin@example.com', password='StrongPass123!'
        )
        self.client = APIClient()

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def application_data(self, **overrides):
        return {
            'shop_name': 'Valley Rentals',
            'contact_number': '+977 9800000000',
            'address': 'Kathmandu, Nepal',
            'business_registration_number': 'REG-2026-01',
            'business_registration_details': 'Registered local rental business',
            **overrides,
        }

    def test_customer_can_submit_and_read_own_pending_application(self):
        self.authenticate(self.customer)
        response = self.client.post('/api/auth/shops/application/', self.application_data(), format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        shop = RentalShop.objects.get(owner=self.customer)
        self.assertEqual(shop.approval_status, RentalShop.ApprovalStatus.PENDING)
        self.assertEqual(self.customer.role, 'CUSTOMER')
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.account_type, 'RENTAL_SHOP')
        self.assertEqual(response.data['shop']['approval_status'], 'pending')
        self.assertEqual(self.client.get('/api/auth/shops/application/').data['shop']['id'], shop.pk)

    def test_shop_application_accepts_registration_document(self):
        self.authenticate(self.customer)
        document = SimpleUploadedFile('registration.pdf', b'%PDF-1.4 test', content_type='application/pdf')
        with TemporaryDirectory() as media_root, override_settings(MEDIA_ROOT=media_root):
            response = self.client.post(
                '/api/auth/shops/application/',
                {**self.application_data(), 'business_registration_document': document},
                format='multipart',
            )

            self.assertEqual(response.status_code, status.HTTP_201_CREATED)
            shop = RentalShop.objects.get(owner=self.customer)
            self.assertTrue(shop.business_registration_document.name.endswith('registration.pdf'))
            self.assertEqual(response.data['shop']['business_registration_document'], f'/api/auth/shops/{shop.pk}/document/')
            download = self.client.get(response.data['shop']['business_registration_document'])
            self.assertEqual(download.status_code, status.HTTP_200_OK)
            self.assertEqual(b''.join(download.streaming_content), b'%PDF-1.4 test')
            self.authenticate(self.other_customer)
            forbidden = self.client.get(response.data['shop']['business_registration_document'])
            self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)
            shop.business_registration_document.delete(save=False)

    def test_customer_cannot_submit_a_second_pending_application(self):
        RentalShop.objects.create(owner=self.customer, **self.application_data())
        self.authenticate(self.customer)

        response = self.client.post('/api/auth/shops/application/', self.application_data(), format='json')

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_only_staff_can_list_or_review_applications(self):
        shop = RentalShop.objects.create(owner=self.customer, **self.application_data())
        self.authenticate(self.other_customer)

        self.assertEqual(self.client.get('/api/auth/shops/admin/applications/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(
            f'/api/auth/shops/admin/applications/{shop.pk}/review/', {'action': 'approved'}, format='json'
        ).status_code, status.HTTP_403_FORBIDDEN)

    def test_approval_records_admin_and_promotes_shop_owner(self):
        shop = RentalShop.objects.create(owner=self.customer, **self.application_data())
        self.authenticate(self.admin)

        response = self.client.post(
            f'/api/auth/shops/admin/applications/{shop.pk}/review/',
            {'action': 'approved', 'review_notes': 'Registration verified.'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        shop.refresh_from_db()
        self.customer.refresh_from_db()
        self.assertEqual(shop.approval_status, RentalShop.ApprovalStatus.APPROVED)
        self.assertEqual(shop.verified_by, self.admin)
        self.assertIsNotNone(shop.reviewed_at)
        self.assertEqual(shop.review_notes, 'Registration verified.')
        self.assertEqual(self.customer.role, 'SHOP_OWNER')
        notification = RentalShopNotification.objects.get(user=self.customer, shop=shop)
        self.assertIn('approved', notification.title.lower())
        self.authenticate(self.customer)
        notifications = self.client.get('/api/auth/shops/notifications/')
        self.assertEqual(notifications.status_code, status.HTTP_200_OK)
        self.assertEqual(notifications.data['unread_count'], 1)
        notification_id = notifications.data['results'][0]['id']
        read = self.client.post(f'/api/auth/shops/notifications/{notification_id}/read/')
        self.assertEqual(read.status_code, status.HTTP_200_OK)
        self.assertTrue(read.data['is_read'])

    def test_rejection_keeps_customer_access_and_can_be_resubmitted(self):
        shop = RentalShop.objects.create(owner=self.customer, **self.application_data())
        self.authenticate(self.admin)
        response = self.client.post(
            f'/api/auth/shops/admin/applications/{shop.pk}/review/', {'action': 'rejected'}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(RentalShopNotification.objects.filter(user=self.customer, shop=shop).exists())
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.role, 'CUSTOMER')

        self.authenticate(self.customer)
        response = self.client.post(
            '/api/auth/shops/application/', self.application_data(shop_name='Valley Rentals Plus'), format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        shop.refresh_from_db()
        self.assertEqual(shop.approval_status, RentalShop.ApprovalStatus.PENDING)
        self.assertEqual(shop.shop_name, 'Valley Rentals Plus')
        self.assertIsNone(shop.verified_by)

    def test_owner_cannot_read_or_modify_another_shop_by_id(self):
        own_shop = RentalShop.objects.create(owner=self.customer, **self.application_data())
        other_shop = RentalShop.objects.create(owner=self.other_customer, **self.application_data(
            shop_name='Other Rentals', business_registration_number='REG-OTHER'
        ))
        self.authenticate(self.customer)

        # The owner endpoint is always scoped to the authenticated user; submitted IDs are ignored.
        response = self.client.patch(
            '/api/auth/shops/me/',
            {'id': other_shop.pk, 'owner': self.other_customer.pk, 'shop_name': 'Changed by attacker'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        own_shop.refresh_from_db()
        other_shop.refresh_from_db()
        self.assertEqual(own_shop.shop_name, 'Changed by attacker')
        self.assertEqual(other_shop.shop_name, 'Other Rentals')
        self.assertEqual(response.data['shop']['id'], own_shop.pk)

    def test_shop_application_requires_authentication_and_valid_business_fields(self):
        response = self.client.post('/api/auth/shops/application/', self.application_data(), format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        self.authenticate(self.customer)
        response = self.client.post('/api/auth/shops/application/', self.application_data(shop_name='  '), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('shop_name', response.data)

    def test_vehicle_management_permission_requires_an_approved_owned_shop(self):
        pending_shop = RentalShop.objects.create(owner=self.customer, **self.application_data())
        permission = IsApprovedShopOwner()
        request = APIRequestFactory().get('/api/vehicles/')
        request.user = self.customer

        self.assertFalse(permission.has_permission(request, None))
        pending_shop.approval_status = RentalShop.ApprovalStatus.APPROVED
        pending_shop.save(update_fields=['approval_status', 'updated_at'])
        self.customer.role = 'SHOP_OWNER'
        self.customer.save(update_fields=['role'])
        self.assertTrue(permission.has_permission(request, None))

        other_shop = RentalShop.objects.create(owner=self.other_customer, **self.application_data(
            shop_name='Other Rentals', business_registration_number='REG-OTHER',
            approval_status=RentalShop.ApprovalStatus.APPROVED,
        ))
        self.assertTrue(permission.has_object_permission(request, None, type('Vehicle', (), {'shop': pending_shop})()))
        self.assertFalse(permission.has_object_permission(request, None, type('Vehicle', (), {'shop': other_shop})()))


class RentalShopLocationTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username='location-owner@example.com', email='location-owner@example.com', password='StrongPass123!', role='SHOP_OWNER'
        )
        self.other_owner = User.objects.create_user(
            username='location-other@example.com', email='location-other@example.com', password='StrongPass123!', role='SHOP_OWNER'
        )
        self.customer = User.objects.create_user(
            username='location-customer@example.com', email='location-customer@example.com', password='StrongPass123!'
        )
        self.shop = RentalShop.objects.create(
            owner=self.owner, shop_name='Kathmandu Cars', contact_number='9800000000', address='Kathmandu',
            business_registration_number='LOC-1', approval_status=RentalShop.ApprovalStatus.APPROVED,
        )
        RentalShop.objects.create(
            owner=self.other_owner, shop_name='Unlocated Cars', contact_number='9800000001', address='Patan',
            business_registration_number='LOC-2', approval_status=RentalShop.ApprovalStatus.APPROVED,
        )
        self.client = APIClient()

    def test_only_authenticated_approved_shop_owner_can_update_own_location(self):
        self.assertEqual(self.client.get('/api/auth/shops/location/').status_code, status.HTTP_401_UNAUTHORIZED)
        self.client.force_authenticate(self.customer)
        self.assertEqual(self.client.patch('/api/auth/shops/location/', {'latitude': 27.7, 'longitude': 85.3}, format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_authenticate(self.owner)
        response = self.client.patch('/api/auth/shops/location/', {
            'id': 999999, 'latitude': '27.717200', 'longitude': '85.324000', 'address': 'Thamel, Kathmandu',
        }, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.shop.refresh_from_db()
        self.assertEqual(str(self.shop.latitude), '27.717200')
        self.assertEqual(self.shop.address, 'Thamel, Kathmandu')
        self.assertFalse(RentalShop.objects.filter(pk=999999).exists())

    def test_location_coordinates_validate_ranges_and_pairs(self):
        self.client.force_authenticate(self.owner)
        for payload in (
            {'latitude': 91, 'longitude': 85},
            {'latitude': 27, 'longitude': 181},
            {'latitude': 27, 'address': 'Only one coordinate'},
        ):
            response = self.client.patch('/api/auth/shops/location/', payload, format='json')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_public_map_only_returns_approved_shops_with_coordinates(self):
        self.shop.latitude = 27.7172
        self.shop.longitude = 85.324
        self.shop.save(update_fields=['latitude', 'longitude', 'updated_at'])
        response = self.client.get('/api/auth/shops/locations/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([pin['id'] for pin in response.data], [self.shop.pk])

    def test_public_shop_map_supports_radius_and_distance(self):
        self.shop.latitude = 27.7172
        self.shop.longitude = 85.324
        self.shop.save(update_fields=['latitude', 'longitude', 'updated_at'])
        response = self.client.get('/api/auth/shops/locations/?latitude=27.7172&longitude=85.324&radius_km=5')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([pin['id'] for pin in response.data], [self.shop.pk])
        self.assertEqual(response.data[0]['distance_km'], 0.0)

    def test_public_shop_map_rejects_invalid_radius(self):
        response = self.client.get('/api/auth/shops/locations/?latitude=27.7&longitude=85.3&radius_km=500')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_geocode_search_is_cached(self):
        cache.clear()
        mocked_response = Mock()
        mocked_response.json.return_value = [{'lat': '27.7', 'lon': '85.3', 'display_name': 'Kathmandu'}]
        mocked_response.raise_for_status.return_value = None
        with patch('apps.accounts.views.requests.get', return_value=mocked_response) as provider:
            first = self.client.get('/api/auth/geocode/', {'q': 'Kathmandu'})
            second = self.client.get('/api/auth/geocode/', {'q': 'Kathmandu'})
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(second.data, first.data)
        self.assertEqual(provider.call_count, 1)

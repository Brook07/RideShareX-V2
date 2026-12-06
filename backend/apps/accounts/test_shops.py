from django.contrib.auth import get_user_model
from django.test import TestCase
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
        self.assertEqual(response.data['shop']['approval_status'], 'pending')
        self.assertEqual(self.client.get('/api/auth/shops/application/').data['shop']['id'], shop.pk)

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

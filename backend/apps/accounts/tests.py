import re
import smtplib
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.hashers import check_password
from django.core import mail
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import GoogleRegistrationChallenge, User


@override_settings(
	EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
	EMAIL_HOST_USER='sender@gmail.com',
	EMAIL_HOST_PASSWORD='test-google-app-password',
	DEFAULT_FROM_EMAIL='sender@gmail.com',
)
class AccountAuthTests(APITestCase):
	password = 'DistinctHorse!739'

	def register(self, email='rider@example.com', registration_type='CUSTOMER'):
		return self.client.post(
			'/api/auth/register/',
			{'name': 'Taylor Morgan', 'email': email, 'password': self.password, 'registration_type': registration_type},
			format='json',
		)

	def test_rental_shop_choice_survives_otp_without_granting_shop_owner_role(self):
		pending = self.register(registration_type='RENTAL_SHOP')
		self.assertEqual(pending.status_code, status.HTTP_202_ACCEPTED)
		self.assertEqual(pending.data['registration_type'], 'RENTAL_SHOP')
		challenge = GoogleRegistrationChallenge.objects.get(pk=pending.data['challenge_id'])
		self.assertEqual(challenge.registration_type, 'RENTAL_SHOP')

		verified = self.complete_email_registration(pending)
		self.assertEqual(verified.status_code, status.HTTP_201_CREATED)
		self.assertEqual(verified.data['registration_type'], 'RENTAL_SHOP')
		user = User.objects.get(email='rider@example.com')
		self.assertEqual(user.role, 'CUSTOMER')
		self.assertEqual(user.account_type, 'RENTAL_SHOP')

	def test_registration_rejects_unknown_account_type(self):
		response = self.client.post('/api/auth/register/', {
			'name': 'Taylor Morgan', 'email': 'rider@example.com', 'password': self.password,
			'registration_type': 'ADMIN',
		}, format='json')
		self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
		self.assertIn('registration_type', response.data)

	def test_registration_sends_otp_without_creating_user(self):
		response = self.register()

		self.assertEqual(response.status_code, status.HTTP_202_ACCEPTED)
		self.assertTrue(response.data['verification_required'])
		self.assertFalse(User.objects.filter(email='rider@example.com').exists())
		challenge = GoogleRegistrationChallenge.objects.get(pk=response.data['challenge_id'])
		self.assertNotEqual(challenge.password_hash, self.password)
		self.assertTrue(check_password(self.password, challenge.password_hash))
		now = timezone.now()
		self.assertGreater(challenge.expires_at, now)
		self.assertLessEqual(challenge.expires_at, now + timedelta(minutes=5))
		self.assertEqual(len(mail.outbox), 1)
		self.assertEqual(mail.outbox[0].from_email, 'sender@gmail.com')
		self.assertIn('expires in 5 minutes', mail.outbox[0].body)

	def complete_email_registration(self, response):
		return self.client.post('/api/auth/register/verify/', {
			'challenge_id': response.data['challenge_id'],
			'otp': re.search(r'code is (\d{6})', mail.outbox[-1].body).group(1),
		}, format='json')

	def test_registration_creates_user_only_after_verified_otp(self):
		pending = self.register()
		response = self.complete_email_registration(pending)

		self.assertEqual(response.status_code, status.HTTP_201_CREATED)
		user = User.objects.get(email='rider@example.com')
		self.assertTrue(user.check_password(self.password))
		self.assertTrue(user.is_verified)
		self.assertTrue(response.cookies['ridesharex_refresh']['httponly'])

	def test_registration_cooldown_does_not_replace_pending_credentials(self):
		pending = self.register()
		challenge = GoogleRegistrationChallenge.objects.get(pk=pending.data['challenge_id'])
		original_password_hash = challenge.password_hash
		response = self.client.post('/api/auth/register/', {
			'name': 'Different Person',
			'email': 'RIDER@example.com',
			'password': 'AttackerChanged!927',
		}, format='json')

		self.assertEqual(response.status_code, status.HTTP_202_ACCEPTED)
		challenge.refresh_from_db()
		self.assertEqual(challenge.name, 'Taylor Morgan')
		self.assertEqual(challenge.password_hash, original_password_hash)
		self.assertTrue(check_password(self.password, challenge.password_hash))

	def test_registration_does_not_create_user_for_invalid_otp(self):
		pending = self.register()
		response = self.client.post('/api/auth/register/verify/', {
			'challenge_id': pending.data['challenge_id'],
			'otp': '000001',
		}, format='json')

		self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
		self.assertFalse(User.objects.filter(email='rider@example.com').exists())

	def test_registration_rejects_duplicate_email(self):
		User.objects.create_user(username='rider@example.com', email='rider@example.com', password=self.password)

		response = self.register()

		self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

	def test_registration_rejects_common_password_with_field_error(self):
		response = self.client.post(
			'/api/auth/register/',
			{'name': 'Taylor Morgan', 'email': 'rider@example.com', 'password': 'Password123'},
			format='json',
		)

		self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
		self.assertIn('password', response.data)
		self.assertFalse(User.objects.filter(email='rider@example.com').exists())

	@override_settings(EMAIL_HOST_PASSWORD='')
	def test_registration_reports_missing_gmail_app_password(self):
		response = self.register()

		self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
		self.assertFalse(User.objects.filter(email='rider@example.com').exists())

	@override_settings(EMAIL_HOST_USER='')
	def test_registration_reports_missing_gmail_username(self):
		response = self.register()

		self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
		self.assertFalse(User.objects.filter(email='rider@example.com').exists())

	@patch('apps.accounts.views.send_mail', return_value=0)
	def test_registration_reports_gmail_delivery_rejection(self, send_email):
		response = self.register()

		self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
		self.assertIn('Gmail', response.data['detail'])
		self.assertEqual(send_email.call_args.args[2], 'sender@gmail.com')

	def test_password_reset_uses_otp_and_does_not_disclose_account_existence(self):
		user = User.objects.create_user(
			username='rider@example.com',
			email='rider@example.com',
			password=self.password,
		)
		known_response = self.client.post(
			'/api/auth/password/forgot/',
			{'email': 'rider@example.com'},
			format='json',
		)
		unknown_response = self.client.post(
			'/api/auth/password/forgot/',
			{'email': 'unknown@example.com'},
			format='json',
		)

		self.assertEqual(known_response.data['detail'], unknown_response.data['detail'])
		self.assertEqual(known_response.status_code, status.HTTP_202_ACCEPTED)
		self.assertEqual(unknown_response.status_code, status.HTTP_202_ACCEPTED)
		self.assertEqual(len(mail.outbox), 1)
		otp = re.search(r'code is (\d{6})', mail.outbox[0].body).group(1)
		reset = self.client.post('/api/auth/password/reset/', {
			'challenge_id': known_response.data['challenge_id'],
			'otp': otp,
			'password': 'NewRide!8572',
		}, format='json')

		self.assertEqual(reset.status_code, status.HTTP_200_OK)
		user.refresh_from_db()
		self.assertFalse(user.check_password(self.password))
		self.assertTrue(user.check_password('NewRide!8572'))

	def test_login_and_protected_profile(self):
		self.complete_email_registration(self.register())
		response = self.client.post(
			'/api/auth/login/',
			{'email': 'RIDER@example.com', 'password': self.password, 'remember_me': True},
			format='json',
		)

		self.assertEqual(response.status_code, status.HTTP_200_OK)
		self.assertEqual(response.cookies['ridesharex_refresh']['max-age'], 604800)
		self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
		profile = self.client.get('/api/auth/me/')
		self.assertEqual(profile.data['user']['email'], 'rider@example.com')

	def test_authenticated_user_can_update_profile_name_and_phone(self):
		self.complete_email_registration(self.register())
		login = self.client.post('/api/auth/login/', {
			'email': 'rider@example.com',
			'password': self.password,
		}, format='json')
		self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

		response = self.client.patch('/api/auth/me/', {
			'name': 'Taylor Jordan Morgan',
			'phone_number': '+1 555 010 123',
		}, format='json')

		self.assertEqual(response.status_code, status.HTTP_200_OK)
		self.assertEqual(response.data['user']['name'], 'Taylor Jordan Morgan')
		self.assertEqual(response.data['user']['phone_number'], '+1 555 010 123')

	def test_profile_update_rejects_invalid_name(self):
		self.complete_email_registration(self.register())
		login = self.client.post('/api/auth/login/', {
			'email': 'rider@example.com',
			'password': self.password,
		}, format='json')
		self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

		response = self.client.patch('/api/auth/me/', {'name': '  '}, format='json')

		self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
		self.assertIn('name', response.data)

	def test_login_without_remember_me_uses_session_cookie(self):
		self.complete_email_registration(self.register())
		response = self.client.post(
			'/api/auth/login/',
			{'email': 'rider@example.com', 'password': self.password, 'remember_me': False},
			format='json',
		)

		self.assertEqual(response.status_code, status.HTTP_200_OK)
		self.assertEqual(response.cookies['ridesharex_refresh']['max-age'], '')
		refreshed = self.client.post(
			'/api/auth/refresh/',
			{},
			HTTP_ORIGIN='http://localhost:5173',
		)
		self.assertEqual(refreshed.status_code, status.HTTP_200_OK)
		self.assertEqual(refreshed.cookies['ridesharex_refresh']['max-age'], '')

	def test_refresh_without_cookie_returns_no_content(self):
		response = self.client.post(
			'/api/auth/refresh/',
			{},
			HTTP_ORIGIN='http://localhost:5173',
		)

		self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

	def test_refresh_rotates_cookie_and_logout_revokes_it(self):
		registration = self.complete_email_registration(self.register())
		original_refresh = registration.cookies['ridesharex_refresh'].value
		origin = {'HTTP_ORIGIN': 'http://localhost:5173'}

		refreshed = self.client.post('/api/auth/refresh/', {}, **origin)

		self.assertEqual(refreshed.status_code, status.HTTP_200_OK)
		rotated_refresh = refreshed.cookies['ridesharex_refresh'].value
		self.assertNotEqual(rotated_refresh, original_refresh)
		logout = self.client.post('/api/auth/logout/', {}, **origin)
		self.assertEqual(logout.status_code, status.HTTP_204_NO_CONTENT)

		self.client.cookies['ridesharex_refresh'] = rotated_refresh
		revoked = self.client.post('/api/auth/refresh/', {}, **origin)
		self.assertEqual(revoked.status_code, status.HTTP_401_UNAUTHORIZED)

	@override_settings(GOOGLE_OAUTH_CLIENT_ID='test-client-id')
	@patch('apps.accounts.views.id_token.verify_oauth2_token')
	def test_google_sign_in_verifies_claims_and_starts_otp(self, verify_token):
		verify_token.return_value = {
			'sub': 'google-subject-1',
			'email': 'google@example.com',
			'email_verified': True,
			'name': 'Google Rider',
			'picture': 'https://example.com/avatar.png',
		}

		response = self.client.post(
			'/api/auth/google/',
			{'credential': 'signed-id-token'},
			format='json',
		)

		self.assertEqual(response.status_code, status.HTTP_200_OK)
		self.assertTrue(response.data['verification_required'])
		self.assertFalse(User.objects.filter(email='google@example.com').exists())
		self.assertEqual(GoogleRegistrationChallenge.objects.count(), 1)
		self.assertEqual(len(mail.outbox), 1)
		self.assertNotIn('otp', response.data)
		verify_token.assert_called_once()

	@override_settings(GOOGLE_OAUTH_CLIENT_ID='test-client-id')
	@patch('apps.accounts.views.id_token.verify_oauth2_token')
	@patch('apps.accounts.views.send_mail', side_effect=[smtplib.SMTPServerDisconnected(), 1])
	def test_google_sign_in_retries_a_failed_initial_email(self, send_email, verify_token):
		first_attempt = self.start_google_registration(verify_token)
		challenge = GoogleRegistrationChallenge.objects.get(google_sub='google-subject-1')

		self.assertEqual(first_attempt.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
		self.assertIsNone(challenge.last_sent_at)

		retry = self.client.post(
			'/api/auth/google/',
			{'credential': 'signed-id-token'},
			format='json',
		)

		self.assertEqual(retry.status_code, status.HTTP_200_OK)
		self.assertTrue(retry.data['verification_required'])
		self.assertEqual(send_email.call_count, 2)
		challenge.refresh_from_db()
		self.assertIsNotNone(challenge.last_sent_at)

	def google_otp(self):
		return re.search(r'code is (\d{6})', mail.outbox[-1].body).group(1)

	def start_google_registration(self, verify_token, registration_type='CUSTOMER'):
		verify_token.return_value = {
			'sub': 'google-subject-1',
			'email': 'google@example.com',
			'email_verified': True,
			'picture': 'https://example.com/avatar.png',
		}
		return self.client.post(
			'/api/auth/google/',
			{'credential': 'signed-id-token', 'registration_type': registration_type},
			format='json',
		)

	@override_settings(GOOGLE_OAUTH_CLIENT_ID='test-client-id')
	@patch('apps.accounts.views.id_token.verify_oauth2_token')
	def test_google_shop_registration_choice_survives_otp_without_owner_privileges(self, verify_token):
		start = self.start_google_registration(verify_token, registration_type='RENTAL_SHOP')
		self.assertEqual(start.data['registration_type'], 'RENTAL_SHOP')

		response = self.client.post('/api/auth/google/complete/', {
			'challenge_id': start.data['challenge_id'],
			'name': 'Google Rider',
			'password': 'PrivateRide!943',
			'otp': self.google_otp(),
		}, format='json')

		self.assertEqual(response.status_code, status.HTTP_201_CREATED)
		self.assertEqual(response.data['registration_type'], 'RENTAL_SHOP')
		user = User.objects.get(email='google@example.com')
		self.assertEqual(user.role, 'CUSTOMER')
		self.assertEqual(user.account_type, 'RENTAL_SHOP')

	@override_settings(GOOGLE_OAUTH_CLIENT_ID='test-client-id')
	@patch('apps.accounts.views.id_token.verify_oauth2_token')
	def test_correct_otp_creates_verified_google_user(self, verify_token):
		start = self.start_google_registration(verify_token)
		challenge_id = start.data['challenge_id']

		response = self.client.post('/api/auth/google/complete/', {
			'challenge_id': challenge_id,
			'name': 'Google Rider',
			'password': 'PrivateRide!943',
			'otp': self.google_otp(),
		}, format='json')

		self.assertEqual(response.status_code, status.HTTP_201_CREATED)
		user = User.objects.get(email='google@example.com')
		self.assertTrue(user.check_password('PrivateRide!943'))
		self.assertTrue(user.is_verified)
		self.assertEqual(user.google_sub, 'google-subject-1')
		self.assertEqual(response.data['user']['picture'], 'https://example.com/avatar.png')
		self.assertFalse(GoogleRegistrationChallenge.objects.exists())

	@override_settings(GOOGLE_OAUTH_CLIENT_ID='test-client-id')
	@patch('apps.accounts.views.id_token.verify_oauth2_token')
	def test_existing_email_is_linked_and_logged_in_without_otp(self, verify_token):
		user = User.objects.create_user(
			username='google@example.com',
			email='google@example.com',
			password=self.password,
		)
		self.start_google_registration(verify_token)
		user.refresh_from_db()

		self.assertEqual(user.google_sub, 'google-subject-1')
		self.assertTrue(user.is_verified)
		self.assertEqual(self.client.post(
			'/api/auth/google/',
			{'credential': 'signed-id-token'},
			format='json',
		).status_code, status.HTTP_200_OK)
		self.assertFalse(GoogleRegistrationChallenge.objects.exists())

	@override_settings(GOOGLE_OAUTH_CLIENT_ID='test-client-id')
	@patch('apps.accounts.views.id_token.verify_oauth2_token')
	def test_invalid_otp_attempts_are_limited(self, verify_token):
		start = self.start_google_registration(verify_token)
		wrong_otp = '000001' if self.google_otp() != '000001' else '000002'
		payload = {
			'challenge_id': start.data['challenge_id'],
			'name': 'Google Rider',
			'password': 'PrivateRide!943',
			'otp': wrong_otp,
		}

		responses = [self.client.post('/api/auth/google/complete/', payload, format='json') for _ in range(5)]

		self.assertEqual([response.status_code for response in responses[:4]], [status.HTTP_400_BAD_REQUEST] * 4)
		self.assertEqual(responses[4].status_code, status.HTTP_429_TOO_MANY_REQUESTS)
		self.assertGreater(int(responses[4]['Retry-After']), 60)
		self.assertFalse(User.objects.filter(email='google@example.com').exists())

	@override_settings(GOOGLE_OAUTH_CLIENT_ID='test-client-id')
	@patch('apps.accounts.views.id_token.verify_oauth2_token')
	def test_otp_expiration_and_resend_limits(self, verify_token):
		start = self.start_google_registration(verify_token)
		challenge = GoogleRegistrationChallenge.objects.get(pk=start.data['challenge_id'])
		payload = {
			'challenge_id': str(challenge.pk),
			'name': 'Google Rider',
			'password': 'PrivateRide!943',
			'otp': self.google_otp(),
		}
		challenge.expires_at = timezone.now() - timedelta(seconds=1)
		challenge.save(update_fields=['expires_at'])
		expired = self.client.post('/api/auth/google/complete/', payload, format='json')
		self.assertEqual(expired.status_code, status.HTTP_410_GONE)

		cooldown = self.client.post('/api/auth/google/resend/', {'challenge_id': str(challenge.pk)}, format='json')
		self.assertEqual(cooldown.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
		for _ in range(3):
			challenge.refresh_from_db()
			challenge.last_sent_at = timezone.now() - timedelta(seconds=61)
			challenge.save(update_fields=['last_sent_at'])
			resent = self.client.post('/api/auth/google/resend/', {'challenge_id': str(challenge.pk)}, format='json')
			self.assertEqual(resent.status_code, status.HTTP_200_OK)
		challenge.refresh_from_db()
		challenge.last_sent_at = timezone.now() - timedelta(seconds=61)
		challenge.save(update_fields=['last_sent_at'])
		limited = self.client.post('/api/auth/google/resend/', {'challenge_id': str(challenge.pk)}, format='json')
		self.assertEqual(limited.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

	def test_google_sign_in_rejects_invalid_token(self):
		with override_settings(GOOGLE_OAUTH_CLIENT_ID='test-client-id'):
			with patch('apps.accounts.views.id_token.verify_oauth2_token', side_effect=ValueError):
				response = self.client.post(
					'/api/auth/google/',
					{'credential': 'invalid-token'},
					format='json',
				)

		self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

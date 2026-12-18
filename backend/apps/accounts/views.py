import secrets
import logging
import hashlib
from datetime import timedelta
from uuid import UUID

import requests
from django.conf import settings
from django.core.cache import cache
from django.contrib.auth import authenticate
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.core.validators import EmailValidator
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from google.auth.exceptions import GoogleAuthError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken

from .models import GoogleRegistrationChallenge, RentalShop, RentalShopNotification, User
from .geo import nearby_shop_distances, parse_location_query
from .permissions import IsPlatformAdmin, is_platform_admin
from .serializers import (
	RentalShopLocationPinSerializer,
	RentalShopLocationSerializer,
	RentalShopNotificationSerializer,
	RentalShopSerializer,
)

REFRESH_COOKIE_NAME = 'ridesharex_refresh'
OTP_TTL = timedelta(minutes=5)
OTP_WINDOW = timedelta(minutes=15)
OTP_RESEND_COOLDOWN = timedelta(seconds=60)
OTP_MAX_SENDS = 4
OTP_MAX_ATTEMPTS = 5
email_validator = EmailValidator()
logger = logging.getLogger(__name__)


class OTPEmailDeliveryError(Exception):
	def __init__(self, reason):
		self.reason = reason
		super().__init__(reason)


def gmail_configuration_error():
	if not settings.EMAIL_HOST_USER:
		return OTPEmailDeliveryError('missing_gmail_username')
	if not settings.EMAIL_HOST_PASSWORD:
		return OTPEmailDeliveryError('missing_gmail_app_password')
	return None


def user_payload(user):
	shop_application_status = RentalShop.objects.filter(owner_id=user.pk).values_list('approval_status', flat=True).first()
	return {
		'id': user.pk,
		'email': user.email,
		'name': user.get_full_name().strip() or user.email,
		'role': user.role,
		'account_type': user.account_type,
		'phone_number': user.phone_number,
		'picture': user.google_picture_url or None,
		'is_staff': user.is_staff or user.is_superuser,
		'shop_application_status': shop_application_status,
	}


def auth_payload(user, remember=True):
	refresh = RefreshToken.for_user(user)
	refresh['remember_session'] = remember
	return {
		'access': str(refresh.access_token),
		'user': user_payload(user),
		'refresh': str(refresh),
	}


def set_refresh_cookie(response, token, remember=True):
	cookie_options = {
		'httponly': True,
		'secure': not settings.DEBUG,
		'samesite': 'Lax',
		'path': '/api/auth/',
	}
	if remember:
		cookie_options['max_age'] = int(api_settings.REFRESH_TOKEN_LIFETIME.total_seconds())
	response.set_cookie(REFRESH_COOKIE_NAME, token, **cookie_options)
	return response


def request_has_trusted_origin(request):
	origin = request.headers.get('Origin', '').rstrip('/')
	return bool(origin) and origin in settings.CSRF_TRUSTED_ORIGINS


def validate_email(email):
	try:
		email_validator(email)
	except DjangoValidationError:
		return False
	return True


def email_conflict_response():
	return Response(
		{'detail': 'An account with this email already exists.'},
		status=status.HTTP_409_CONFLICT,
	)


def issue_otp(challenge, now, subject, message):
	configuration_error = gmail_configuration_error()
	if configuration_error:
		raise configuration_error
	code = f'{secrets.randbelow(1_000_000):06d}'
	try:
		accepted = send_mail(
			subject,
			message.format(code=code),
			settings.DEFAULT_FROM_EMAIL,
			[challenge.email],
			fail_silently=False,
		)
		if accepted != 1:
			raise RuntimeError('Email provider did not accept the message.')
	except Exception as error:
		raise OTPEmailDeliveryError(type(error).__name__) from None
	challenge.otp_hash = make_password(code)
	challenge.expires_at = now + OTP_TTL
	challenge.last_sent_at = now
	challenge.send_count += 1
	challenge.save(update_fields=['otp_hash', 'expires_at', 'last_sent_at', 'send_count'])


def issue_challenge_otp(challenge, now):
	if challenge.purpose == 'password_reset':
		user_exists = User.objects.filter(email=challenge.email, is_active=True).exists()
		if not user_exists:
			code = f'{secrets.randbelow(1_000_000):06d}'
			challenge.otp_hash = make_password(code)
			challenge.expires_at = now + OTP_TTL
			challenge.last_sent_at = now
			challenge.send_count += 1
			challenge.save(update_fields=['otp_hash', 'expires_at', 'last_sent_at', 'send_count'])
			return
		issue_otp(
			challenge,
			now,
			'Reset your RideShareX password',
			'Your RideShareX password reset code is {code}. It expires in 5 minutes.',
		)
		return

	if challenge.purpose == 'google_registration':
		subject = 'Your RideShareX verification code'
	else:
		subject = 'Verify your RideShareX email'
	issue_otp(
		challenge,
		now,
		subject,
		'Your RideShareX verification code is {code}. It expires in 5 minutes.',
	)


def email_delivery_error(reason=None):
	details = {
		'missing_gmail_username': 'Set EMAIL_HOST_USER to the Gmail account that will send OTP messages.',
		'missing_gmail_app_password': 'Set EMAIL_HOST_PASSWORD to a Google App Password for EMAIL_HOST_USER.',
		'SMTPDataError': 'Gmail rejected the sender or recipient. Check that the sender is the authenticated Gmail account and the recipient address is valid.',
		'RuntimeError': 'Gmail did not accept the email. Check Gmail SMTP settings and the recipient address.',
		'SMTPAuthenticationError': 'Gmail SMTP authentication failed. Use a Google App Password, not your normal account password.',
	}
	return Response(
		{'detail': details.get(reason, 'Gmail could not send the verification email. Check the Gmail SMTP settings and try again.')},
		status=status.HTTP_503_SERVICE_UNAVAILABLE,
	)


def otp_rate_limit_response(detail, retry_after):
	response = Response(
		{'detail': detail, 'retry_after': max(1, retry_after)},
		status=status.HTTP_429_TOO_MANY_REQUESTS,
	)
	response['Retry-After'] = str(max(1, retry_after))
	return response


def google_registration_response(challenge, now):
	resend_at = challenge.last_sent_at + OTP_RESEND_COOLDOWN if challenge.last_sent_at else now
	return Response({
		'verification_required': True,
		'challenge_id': str(challenge.pk),
		'email': challenge.email,
		'purpose': challenge.purpose,
		'registration_type': challenge.registration_type,
		'resend_after': max(0, int((resend_at - now).total_seconds()) + 1),
	})


def password_reset_response(challenge):
	return Response({
		'detail': 'If an account exists for that email, password reset instructions will be sent.',
		'challenge_id': str(challenge.pk),
		'purpose': challenge.purpose,
	}, status=status.HTTP_202_ACCEPTED)


def reset_otp_window_if_expired(challenge, now):
	if now - challenge.window_started_at < OTP_WINDOW:
		return False
	challenge.window_started_at = now
	challenge.send_count = 0
	challenge.attempts = 0
	challenge.last_sent_at = None
	return True


def otp_window_retry_after(challenge, now):
	return max(1, int((challenge.window_started_at + OTP_WINDOW - now).total_seconds()) + 1)


def verify_challenge_otp(challenge, otp, now):
	if challenge.expires_at <= now:
		return Response({'detail': 'The verification code expired. Request a new code.'}, status=status.HTTP_410_GONE)
	if challenge.attempts >= OTP_MAX_ATTEMPTS:
		return otp_rate_limit_response(
			'Too many incorrect codes. Request a new code later.',
			otp_window_retry_after(challenge, now),
		)
	if not check_password(otp, challenge.otp_hash):
		challenge.attempts += 1
		challenge.save(update_fields=['attempts'])
		if challenge.attempts >= OTP_MAX_ATTEMPTS:
			return otp_rate_limit_response(
				'Too many incorrect codes. Request a new code later.',
				otp_window_retry_after(challenge, now),
			)
		return Response({
			'detail': 'That verification code is incorrect.',
			'attempts_remaining': OTP_MAX_ATTEMPTS - challenge.attempts,
		}, status=status.HTTP_400_BAD_REQUEST)
	return None


def auth_response(user, response_status=status.HTTP_200_OK, remember=True):
	payload = auth_payload(user, remember=remember)
	response = Response(
		{'access': payload['access'], 'user': payload['user']},
		status=response_status,
	)
	return set_refresh_cookie(response, payload['refresh'], remember=remember)


class RegisterView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		name = str(request.data.get('name', '')).strip()
		email = str(request.data.get('email', '')).strip().lower()
		password = request.data.get('password', '')
		registration_type = request.data.get('registration_type', 'CUSTOMER')
		if registration_type not in ('CUSTOMER', 'RENTAL_SHOP'):
			return Response({'registration_type': ['Choose Customer or Rental Shop.']}, status=status.HTTP_400_BAD_REQUEST)
		if not name or len(name) > 150:
			return Response({'name': ['Enter your name.']}, status=status.HTTP_400_BAD_REQUEST)
		if not validate_email(email):
			return Response({'email': ['Enter a valid email address.']}, status=status.HTTP_400_BAD_REQUEST)
		if not isinstance(password, str) or not password:
			return Response({'password': ['Enter a password.']}, status=status.HTTP_400_BAD_REQUEST)
		if User.objects.filter(email=email).exists():
			return email_conflict_response()

		name_parts = name.split(maxsplit=1)
		user = User(
			username=email,
			email=email,
			first_name=name_parts[0],
			last_name=name_parts[1] if len(name_parts) > 1 else '',
		)
		try:
			validate_password(password, user=user)
		except DjangoValidationError as error:
			return Response({'password': error.messages}, status=status.HTTP_400_BAD_REQUEST)

		now = timezone.now()
		GoogleRegistrationChallenge.objects.filter(created_at__lt=now - timedelta(days=1)).delete()
		challenge = GoogleRegistrationChallenge.objects.filter(
			email=email,
			purpose='email_registration',
		).first()
		if challenge is not None:
			if reset_otp_window_if_expired(challenge, now):
				challenge.save(update_fields=['window_started_at', 'send_count', 'attempts', 'last_sent_at'])
			elif challenge.last_sent_at:
				return google_registration_response(challenge, now)
		else:
			challenge = GoogleRegistrationChallenge.objects.create(
				email=email,
				purpose='email_registration',
				registration_type=registration_type,
				name=name,
				password_hash=make_password(password),
				otp_hash='',
				expires_at=now,
				window_started_at=now,
			)
		challenge.name = name
		challenge.password_hash = make_password(password)
		challenge.registration_type = registration_type
		challenge.save(update_fields=['name', 'password_hash', 'registration_type'])
		try:
			issue_otp(
				challenge,
				now,
				'Verify your RideShareX email',
				'Your RideShareX verification code is {code}. It expires in 5 minutes.',
			)
		except OTPEmailDeliveryError as error:
			logger.warning('Gmail OTP delivery failed (%s)', error.reason)
			return email_delivery_error(error.reason)
		return Response({
			'verification_required': True,
			'challenge_id': str(challenge.pk),
			'email': challenge.email,
			'purpose': challenge.purpose,
			'registration_type': challenge.registration_type,
			'resend_after': int(OTP_RESEND_COOLDOWN.total_seconds()),
		}, status=status.HTTP_202_ACCEPTED)


class EmailRegistrationCompleteView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		otp = str(request.data.get('otp', '')).strip()
		if len(otp) != 6 or not otp.isdigit():
			return Response({'otp': ['Enter the six-digit verification code.']}, status=status.HTTP_400_BAD_REQUEST)
		try:
			challenge_id = UUID(str(request.data.get('challenge_id', '')))
		except (TypeError, ValueError, AttributeError):
			return Response({'detail': 'This verification session is invalid.'}, status=status.HTTP_400_BAD_REQUEST)

		now = timezone.now()
		try:
			with transaction.atomic():
				challenge = GoogleRegistrationChallenge.objects.select_for_update().get(
					pk=challenge_id,
					purpose='email_registration',
				)
				otp_error = verify_challenge_otp(challenge, otp, now)
				if otp_error:
					return otp_error
				if not challenge.password_hash:
					return Response({'detail': 'This verification session has expired.'}, status=status.HTTP_410_GONE)
				if User.objects.filter(email=challenge.email).exists():
					return email_conflict_response()
				registration_type = challenge.registration_type
				name_parts = challenge.name.split(maxsplit=1)
				user = User.objects.create_user(
					username=challenge.email,
					email=challenge.email,
					first_name=name_parts[0] if name_parts else '',
					last_name=name_parts[1] if len(name_parts) > 1 else '',
					password=None,
				)
				user.password = challenge.password_hash
				user.is_verified = True
				user.account_type = registration_type
				user.save(update_fields=['password', 'is_verified', 'account_type'])
				challenge.delete()
		except GoogleRegistrationChallenge.DoesNotExist:
			return Response({'detail': 'This verification session has expired.'}, status=status.HTTP_410_GONE)
		except IntegrityError:
			return email_conflict_response()
		response = auth_response(user, status.HTTP_201_CREATED)
		response.data['registration_type'] = registration_type
		return response


class LoginView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		email = str(request.data.get('email', '')).strip().lower()
		password = request.data.get('password', '')
		user = authenticate(request, username=email, password=password)
		if user is None:
			return Response(
				{'detail': 'Invalid email or password.'},
				status=status.HTTP_401_UNAUTHORIZED,
			)
		remember = request.data.get('remember_me') in (True, 'true', '1', 'on')
		payload = auth_payload(user, remember=remember)
		response = Response({'access': payload['access'], 'user': payload['user']})
		return set_refresh_cookie(response, payload['refresh'], remember=remember)


class GoogleLoginView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		credential = request.data.get('credential')
		if not isinstance(credential, str) or not credential:
			return Response(
				{'detail': 'A Google credential is required.'},
				status=status.HTTP_400_BAD_REQUEST,
			)
		if not settings.GOOGLE_OAUTH_CLIENT_ID:
			return Response(
				{'detail': 'Google sign-in is not configured on the server.'},
				status=status.HTTP_503_SERVICE_UNAVAILABLE,
			)

		try:
			claims = id_token.verify_oauth2_token(
				credential,
				google_requests.Request(),
				settings.GOOGLE_OAUTH_CLIENT_ID,
			)
		except (ValueError, GoogleAuthError):
			return Response(
				{'detail': 'The Google credential is invalid or expired.'},
				status=status.HTTP_401_UNAUTHORIZED,
			)

		google_sub = claims.get('sub')
		email = str(claims.get('email', '')).strip().lower()
		if claims.get('email_verified') is not True or not google_sub or not validate_email(email):
			return Response(
				{'detail': 'Google did not provide a verified email address.'},
				status=status.HTTP_401_UNAUTHORIZED,
			)

		picture_url = str(claims.get('picture', ''))[:500]
		user = User.objects.filter(google_sub=google_sub).first()
		if user is not None:
			if not user.is_active:
				return Response({'detail': 'This account is disabled.'}, status=status.HTTP_403_FORBIDDEN)
			if picture_url and user.google_picture_url != picture_url:
				user.google_picture_url = picture_url
				user.save(update_fields=['google_picture_url'])
			return auth_response(user)

		registration_type = request.data.get('registration_type', 'CUSTOMER')
		if registration_type not in ('CUSTOMER', 'RENTAL_SHOP'):
			return Response({'registration_type': ['Choose Customer or Rental Shop.']}, status=status.HTTP_400_BAD_REQUEST)

		user = User.objects.filter(email=email).first()
		if user is not None:
			if user.google_sub and user.google_sub != google_sub:
				return email_conflict_response()
			if not user.is_active:
				return Response({'detail': 'This account is disabled.'}, status=status.HTTP_403_FORBIDDEN)
			try:
				with transaction.atomic():
					user.google_sub = google_sub
					user.google_picture_url = picture_url
					user.is_verified = True
					user.save(update_fields=['google_sub', 'google_picture_url', 'is_verified'])
			except IntegrityError:
				return email_conflict_response()
			return auth_response(user)

		now = timezone.now()
		GoogleRegistrationChallenge.objects.filter(created_at__lt=now - timedelta(days=1)).delete()
		challenge = GoogleRegistrationChallenge.objects.filter(google_sub=google_sub).first()
		if challenge is not None:
			challenge.email = email
			challenge.google_picture_url = picture_url
			if reset_otp_window_if_expired(challenge, now):
				challenge.registration_type = registration_type
				challenge.save(update_fields=[
					'email', 'google_picture_url', 'registration_type', 'window_started_at', 'send_count', 'attempts', 'last_sent_at',
				])
			elif challenge.last_sent_at:
				challenge.save(update_fields=['email', 'google_picture_url'])
				return google_registration_response(challenge, now)
			else:
				challenge.registration_type = registration_type
				challenge.save(update_fields=['email', 'google_picture_url', 'registration_type'])
		else:
			challenge = GoogleRegistrationChallenge.objects.create(
				email=email,
				google_sub=google_sub,
				google_picture_url=picture_url,
				registration_type=registration_type,
				otp_hash='',
				expires_at=now,
				window_started_at=now,
			)

		try:
			issue_challenge_otp(challenge, now)
		except OTPEmailDeliveryError as error:
			logger.warning('Gmail OTP delivery failed (%s)', error.reason)
			return email_delivery_error(error.reason)
		return google_registration_response(challenge, now)


class GoogleRegistrationResendView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		try:
			challenge_id = UUID(str(request.data.get('challenge_id', '')))
		except (TypeError, ValueError, AttributeError):
			return Response({'detail': 'This verification session is invalid.'}, status=status.HTTP_400_BAD_REQUEST)

		now = timezone.now()
		with transaction.atomic():
			challenge = GoogleRegistrationChallenge.objects.select_for_update().filter(pk=challenge_id).first()
			if challenge is None:
				return Response({'detail': 'This verification session has expired.'}, status=status.HTTP_410_GONE)
			window_reset = reset_otp_window_if_expired(challenge, now)
			if challenge.attempts >= OTP_MAX_ATTEMPTS:
				retry_after = otp_window_retry_after(challenge, now)
				return otp_rate_limit_response('Too many incorrect codes. Start again later.', retry_after)
			if challenge.send_count >= OTP_MAX_SENDS:
				retry_after = otp_window_retry_after(challenge, now)
				return otp_rate_limit_response('You have requested the maximum number of codes. Try again later.', retry_after)
			if challenge.last_sent_at and not window_reset:
				cooldown = challenge.last_sent_at + OTP_RESEND_COOLDOWN - now
				if cooldown.total_seconds() > 0:
					return otp_rate_limit_response(
						'Please wait before requesting another verification code.',
						int(cooldown.total_seconds()) + 1,
					)
			try:
				issue_challenge_otp(challenge, now)
			except OTPEmailDeliveryError as error:
				logger.warning('Gmail OTP delivery failed (%s)', error.reason)
				return email_delivery_error(error.reason)
		if challenge.purpose == 'password_reset':
			return password_reset_response(challenge)
		return Response({'detail': 'A new verification code was sent.', 'resend_after': int(OTP_RESEND_COOLDOWN.total_seconds())})


class PasswordResetRequestView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		email = str(request.data.get('email', '')).strip().lower()
		if not validate_email(email):
			return Response({'email': ['Enter a valid email address.']}, status=status.HTTP_400_BAD_REQUEST)
		configuration_error = gmail_configuration_error()
		if configuration_error:
			return email_delivery_error(configuration_error.reason)

		now = timezone.now()
		GoogleRegistrationChallenge.objects.filter(created_at__lt=now - timedelta(days=1)).delete()
		challenge = GoogleRegistrationChallenge.objects.filter(
			email=email,
			purpose='password_reset',
		).first()
		if challenge is not None:
			window_reset = reset_otp_window_if_expired(challenge, now)
			if window_reset:
				challenge.save(update_fields=['window_started_at', 'send_count', 'attempts', 'last_sent_at'])
			elif challenge.last_sent_at:
				return password_reset_response(challenge)
		else:
			challenge = GoogleRegistrationChallenge.objects.create(
				email=email,
				purpose='password_reset',
				otp_hash='',
				expires_at=now,
				window_started_at=now,
			)

		try:
			issue_challenge_otp(challenge, now)
		except OTPEmailDeliveryError as error:
			logger.warning('Gmail password reset delivery failed (%s)', error.reason)
			return email_delivery_error(error.reason)
		return password_reset_response(challenge)


class PasswordResetCompleteView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		otp = str(request.data.get('otp', '')).strip()
		password = request.data.get('password', '')
		if len(otp) != 6 or not otp.isdigit():
			return Response({'otp': ['Enter the six-digit verification code.']}, status=status.HTTP_400_BAD_REQUEST)
		if not isinstance(password, str) or not password:
			return Response({'password': ['Enter a new password.']}, status=status.HTTP_400_BAD_REQUEST)
		try:
			challenge_id = UUID(str(request.data.get('challenge_id', '')))
		except (TypeError, ValueError, AttributeError):
			return Response({'detail': 'This verification session is invalid.'}, status=status.HTTP_400_BAD_REQUEST)

		now = timezone.now()
		try:
			with transaction.atomic():
				challenge = GoogleRegistrationChallenge.objects.select_for_update().get(
					pk=challenge_id,
					purpose='password_reset',
				)
				otp_error = verify_challenge_otp(challenge, otp, now)
				if otp_error:
					return otp_error
				user = User.objects.filter(email=challenge.email, is_active=True).first()
				if user is None:
					return Response({'detail': 'The code is invalid or expired. Request a new code.'}, status=status.HTTP_400_BAD_REQUEST)
				try:
					validate_password(password, user=user)
				except DjangoValidationError as error:
					return Response({'password': error.messages}, status=status.HTTP_400_BAD_REQUEST)
				user.set_password(password)
				user.save(update_fields=['password'])
				challenge.delete()
		except GoogleRegistrationChallenge.DoesNotExist:
			return Response({'detail': 'The code is invalid or expired. Request a new code.'}, status=status.HTTP_400_BAD_REQUEST)
		return auth_response(user)


class GoogleRegistrationCompleteView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		name = str(request.data.get('name', '')).strip()
		password = request.data.get('password', '')
		otp = str(request.data.get('otp', '')).strip()
		if not name or len(name) > 150:
			return Response({'name': ['Enter your name.']}, status=status.HTTP_400_BAD_REQUEST)
		if not isinstance(password, str) or not password:
			return Response({'password': ['Enter an application password.']}, status=status.HTTP_400_BAD_REQUEST)
		if len(otp) != 6 or not otp.isdigit():
			return Response({'otp': ['Enter the six-digit verification code.']}, status=status.HTTP_400_BAD_REQUEST)

		try:
			challenge_id = UUID(str(request.data.get('challenge_id', '')))
		except (TypeError, ValueError, AttributeError):
			return Response({'detail': 'This verification session is invalid.'}, status=status.HTTP_400_BAD_REQUEST)

		name_parts = name.split(maxsplit=1)
		now = timezone.now()
		try:
			with transaction.atomic():
				challenge = GoogleRegistrationChallenge.objects.select_for_update().get(
					pk=challenge_id,
					purpose='google_registration',
				)
				if challenge.expires_at <= now:
					return Response({'detail': 'The verification code expired. Request a new code.'}, status=status.HTTP_410_GONE)
				if challenge.attempts >= OTP_MAX_ATTEMPTS:
					return otp_rate_limit_response(
						'Too many incorrect codes. Request a new code later.',
						otp_window_retry_after(challenge, now),
					)
				try:
					validate_password(password, user=User(
						username=challenge.email,
						email=challenge.email,
						first_name=name_parts[0],
						last_name=name_parts[1] if len(name_parts) > 1 else '',
					))
				except DjangoValidationError as error:
					return Response({'password': error.messages}, status=status.HTTP_400_BAD_REQUEST)
				if not check_password(otp, challenge.otp_hash):
					challenge.attempts += 1
					challenge.save(update_fields=['attempts'])
					if challenge.attempts >= OTP_MAX_ATTEMPTS:
						return otp_rate_limit_response(
							'Too many incorrect codes. Request a new code later.',
							otp_window_retry_after(challenge, now),
						)
					return Response({
						'detail': 'That verification code is incorrect.',
					'attempts_remaining': OTP_MAX_ATTEMPTS - challenge.attempts,
					}, status=status.HTTP_400_BAD_REQUEST)

				registration_type = challenge.registration_type
				user = User.objects.create_user(
					username=challenge.email,
					email=challenge.email,
					first_name=name_parts[0],
					last_name=name_parts[1] if len(name_parts) > 1 else '',
					password=password,
				)
				user.google_sub = challenge.google_sub
				user.google_picture_url = challenge.google_picture_url
				user.is_verified = True
				user.account_type = registration_type
				user.save(update_fields=['google_sub', 'google_picture_url', 'is_verified', 'account_type'])
				challenge.delete()
		except GoogleRegistrationChallenge.DoesNotExist:
			return Response({'detail': 'This verification session has expired.'}, status=status.HTTP_410_GONE)
		except IntegrityError:
			return email_conflict_response()
		response = auth_response(user, status.HTTP_201_CREATED)
		response.data['registration_type'] = registration_type
		return response


class MeView(APIView):
	permission_classes = [IsAuthenticated]

	def get(self, request):
		return Response({'user': user_payload(request.user)})

	def patch(self, request):
		updates = []
		if 'name' in request.data:
			name = request.data.get('name')
			if not isinstance(name, str) or not name.strip() or len(name.strip()) > 150:
				return Response({'name': ['Enter a name with 1 to 150 characters.']}, status=status.HTTP_400_BAD_REQUEST)
			name_parts = name.strip().split(maxsplit=1)
			request.user.first_name = name_parts[0]
			request.user.last_name = name_parts[1] if len(name_parts) > 1 else ''
			updates.extend(['first_name', 'last_name'])

		if 'phone_number' in request.data:
			phone_number = request.data.get('phone_number')
			if not isinstance(phone_number, str) or len(phone_number.strip()) > 15:
				return Response({'phone_number': ['Enter a phone number up to 15 characters.']}, status=status.HTTP_400_BAD_REQUEST)
			request.user.phone_number = phone_number.strip()
			updates.append('phone_number')

		if not updates:
			return Response({'detail': 'Provide a name or phone number to update.'}, status=status.HTTP_400_BAD_REQUEST)
		request.user.save(update_fields=updates)
		return Response({'user': user_payload(request.user)})


class RentalShopApplicationView(APIView):
	permission_classes = [IsAuthenticated]

	def get(self, request):
		shop = RentalShop.objects.filter(owner=request.user).first()
		if shop is None:
			return Response({'shop': None})
		return Response({'shop': RentalShopSerializer(shop).data})

	def post(self, request):
		if is_platform_admin(request.user):
			return Response({'detail': 'Platform administrators do not need a rental shop application.'}, status=status.HTTP_400_BAD_REQUEST)
		try:
			with transaction.atomic():
				owner = User.objects.select_for_update().get(pk=request.user.pk)
				shop = RentalShop.objects.filter(owner=owner).first()
				if shop and shop.approval_status != RentalShop.ApprovalStatus.REJECTED:
					return Response({'detail': 'A shop application already exists for this account.'}, status=status.HTTP_409_CONFLICT)
				is_new_application = shop is None
				serializer = RentalShopSerializer(instance=shop, data=request.data)
				serializer.is_valid(raise_exception=True)
				shop = serializer.save(
					owner=owner,
					approval_status=RentalShop.ApprovalStatus.PENDING,
					verified_by=None,
					reviewed_at=None,
					review_notes='',
				)
				if owner.account_type != 'RENTAL_SHOP':
					owner.account_type = 'RENTAL_SHOP'
					owner.save(update_fields=['account_type'])
		except IntegrityError:
			return Response({'detail': 'A shop application already exists for this account.'}, status=status.HTTP_409_CONFLICT)
		return Response({'shop': RentalShopSerializer(shop).data}, status=status.HTTP_201_CREATED if is_new_application else status.HTTP_200_OK)


class MyRentalShopView(APIView):
	permission_classes = [IsAuthenticated]

	def get(self, request):
		shop = RentalShop.objects.filter(owner=request.user).first()
		if shop is None:
			return Response({'detail': 'No rental shop application was found.'}, status=status.HTTP_404_NOT_FOUND)
		return Response({'shop': RentalShopSerializer(shop).data})

	def patch(self, request):
		shop = RentalShop.objects.filter(owner=request.user).first()
		if shop is None:
			return Response({'detail': 'No rental shop application was found.'}, status=status.HTTP_404_NOT_FOUND)
		serializer = RentalShopSerializer(shop, data=request.data, partial=True)
		serializer.is_valid(raise_exception=True)
		shop = serializer.save()
		return Response({'shop': RentalShopSerializer(shop).data})


class RentalShopDocumentView(APIView):
	permission_classes = [IsAuthenticated]

	def get(self, request, shop_id):
		shop = get_object_or_404(RentalShop.objects.select_related('owner'), pk=shop_id)
		if shop.owner_id != request.user.pk and not is_platform_admin(request.user):
			return Response({'detail': 'You do not have access to this registration document.'}, status=status.HTTP_403_FORBIDDEN)
		if not shop.business_registration_document:
			return Response({'detail': 'No registration document was uploaded.'}, status=status.HTTP_404_NOT_FOUND)
		response = FileResponse(
			shop.business_registration_document.open('rb'),
			as_attachment=True,
			filename=shop.business_registration_document.name.rsplit('/', 1)[-1],
			content_type='application/octet-stream',
		)
		response['X-Content-Type-Options'] = 'nosniff'
		return response


class MyRentalShopLocationView(APIView):
	permission_classes = [IsAuthenticated]

	def get_owned_shop(self, request):
		if request.user.role != 'SHOP_OWNER':
			return None
		return RentalShop.objects.filter(
			owner=request.user,
			approval_status=RentalShop.ApprovalStatus.APPROVED,
		).first()

	def get(self, request):
		shop = self.get_owned_shop(request)
		if shop is None:
			return Response({'detail': 'An approved shop owner account is required.'}, status=status.HTTP_403_FORBIDDEN)
		return Response({'shop': RentalShopLocationSerializer(shop).data})

	def patch(self, request):
		with transaction.atomic():
			shop = RentalShop.objects.select_for_update().filter(
				owner=request.user,
				approval_status=RentalShop.ApprovalStatus.APPROVED,
			).first() if request.user.role == 'SHOP_OWNER' else None
			if shop is None:
				return Response({'detail': 'An approved shop owner account is required.'}, status=status.HTTP_403_FORBIDDEN)
			serializer = RentalShopLocationSerializer(shop, data=request.data, partial=True)
			serializer.is_valid(raise_exception=True)
			shop = serializer.save()
		return Response({'shop': RentalShopLocationSerializer(shop).data})


class RentalShopLocationListView(APIView):
	permission_classes = [AllowAny]

	def get(self, request):
		location = parse_location_query(request.query_params)
		shop_distances = nearby_shop_distances(location) if location else None
		shops = RentalShop.objects.filter(
			approval_status=RentalShop.ApprovalStatus.APPROVED,
			latitude__isnull=False,
			longitude__isnull=False,
		)
		if 'vehicle_shop_ids' in request.query_params:
			shop_ids = request.query_params.get('vehicle_shop_ids', '')
			try:
				shop_ids = [int(shop_id) for shop_id in shop_ids.split(',') if shop_id]
			except ValueError:
				return Response({'vehicle_shop_ids': ['Enter valid shop IDs.']}, status=status.HTTP_400_BAD_REQUEST)
			shops = shops.filter(pk__in=shop_ids)
		if shop_distances is not None:
			shops = shops.filter(pk__in=shop_distances)
		shops = shops.annotate(
			available_vehicle_count=Count(
				'vehicles',
				filter=Q(vehicles__is_active=True, vehicles__is_available=True),
				distinct=True,
			),
		).order_by('shop_name')
		context = {'shop_distances': shop_distances} if shop_distances is not None else {}
		return Response(RentalShopLocationPinSerializer(shops, many=True, context=context).data)


class LocationGeocodeView(APIView):
	permission_classes = [AllowAny]

	@staticmethod
	def _query_provider(url, params, cache_key):
		cached = cache.get(cache_key)
		if cached is not None:
			return Response(cached)

		# Public Nominatim permits at most one request per second for the whole
		# application. A shared Django cache keeps this limit across workers.
		if not cache.add('ridesharex:nominatim:global-request-slot', True, timeout=1):
			return Response(
				{'detail': 'Location search is busy. Please wait a moment and try again.'},
				status=status.HTTP_429_TOO_MANY_REQUESTS,
				headers={'Retry-After': '1'},
			)

		try:
			provider_response = requests.get(
				url,
				params=params,
				headers={
					'User-Agent': settings.GEOCODING_USER_AGENT,
					'Accept': 'application/json',
				},
				timeout=8,
			)
			provider_response.raise_for_status()
			data = provider_response.json()
		except (requests.RequestException, ValueError):
			return Response(
				{'detail': 'The address search provider is temporarily unavailable. You can still select a point on the map.'},
				status=status.HTTP_502_BAD_GATEWAY,
			)

		cache.set(cache_key, data, timeout=60 * 60 * 24)
		return Response(data)

	def get(self, request):
		query = request.query_params.get('q', '').strip()
		if not query or len(query) > 255:
			return Response({'q': ['Enter an address up to 255 characters.']}, status=status.HTTP_400_BAD_REQUEST)
		cache_key = f'ridesharex:geocode:search:{hashlib.sha256(query.casefold().encode()).hexdigest()}'
		return self._query_provider(
			settings.GEOCODING_SEARCH_URL,
			{'q': query, 'format': 'jsonv2', 'limit': 5, 'addressdetails': 1},
			cache_key,
		)

	def post(self, request):
		from decimal import Decimal, InvalidOperation

		try:
			latitude = Decimal(str(request.data.get('latitude')))
			longitude = Decimal(str(request.data.get('longitude')))
		except (InvalidOperation, TypeError, ValueError):
			return Response({'detail': 'Enter valid latitude and longitude values.'}, status=status.HTTP_400_BAD_REQUEST)
		if not latitude.is_finite() or not longitude.is_finite():
			return Response({'detail': 'Enter finite latitude and longitude values.'}, status=status.HTTP_400_BAD_REQUEST)
		if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
			return Response({'detail': 'The selected coordinates are outside valid map bounds.'}, status=status.HTTP_400_BAD_REQUEST)
		lat_text = format(latitude, '.6f')
		lon_text = format(longitude, '.6f')
		cache_key = f'ridesharex:geocode:reverse:{lat_text}:{lon_text}'
		return self._query_provider(
			settings.GEOCODING_REVERSE_URL,
			{'lat': lat_text, 'lon': lon_text, 'format': 'jsonv2', 'zoom': 18, 'addressdetails': 1},
			cache_key,
		)


class RentalShopAdminListView(APIView):
	permission_classes = [IsPlatformAdmin]

	def get(self, request):
		shops = RentalShop.objects.select_related('owner', 'verified_by').all()
		status_filter = request.query_params.get('status')
		if status_filter in RentalShop.ApprovalStatus.values:
			shops = shops.filter(approval_status=status_filter)
		return Response({'shops': RentalShopSerializer(shops, many=True).data})


class RentalShopReviewView(APIView):
	permission_classes = [IsPlatformAdmin]

	def post(self, request, shop_id):
		action = request.data.get('action')
		if action not in (RentalShop.ApprovalStatus.APPROVED, RentalShop.ApprovalStatus.REJECTED):
			return Response({'action': ['Choose approved or rejected.']}, status=status.HTTP_400_BAD_REQUEST)
		try:
			shop = RentalShop.objects.select_related('owner').get(pk=shop_id)
		except RentalShop.DoesNotExist:
			return Response({'detail': 'Rental shop application not found.'}, status=status.HTTP_404_NOT_FOUND)
		notes = request.data.get('review_notes', '')
		if not isinstance(notes, str):
			return Response({'review_notes': ['Enter text for review notes.']}, status=status.HTTP_400_BAD_REQUEST)
		with transaction.atomic():
			shop = RentalShop.objects.select_for_update().select_related('owner').get(pk=shop_id)
			shop.approval_status = action
			shop.verified_by = request.user
			shop.reviewed_at = timezone.now()
			shop.review_notes = notes.strip()
			shop.save(update_fields=['approval_status', 'verified_by', 'reviewed_at', 'review_notes', 'updated_at'])
			shop.owner.role = 'SHOP_OWNER' if action == RentalShop.ApprovalStatus.APPROVED else 'CUSTOMER'
			shop.owner.account_type = 'RENTAL_SHOP'
			shop.owner.save(update_fields=['role', 'account_type'])
			approved = action == RentalShop.ApprovalStatus.APPROVED
			RentalShopNotification.objects.create(
				user=shop.owner,
				shop=shop,
				title='Rental partner application approved' if approved else 'Rental partner application update',
				message=(
					f'{shop.shop_name} is approved. You can now manage your shop and list vehicles.'
					if approved else
					f'{shop.shop_name} was not approved yet. Review the administrator notes and update your application.'
				),
			)
		return Response({'shop': RentalShopSerializer(shop).data})


class RentalShopNotificationListView(APIView):
	permission_classes = [IsAuthenticated]

	def get(self, request):
		queryset = RentalShopNotification.objects.filter(user=request.user)
		return Response({
			'unread_count': queryset.filter(is_read=False).count(),
			'results': RentalShopNotificationSerializer(queryset, many=True).data,
		})


class RentalShopNotificationReadView(APIView):
	permission_classes = [IsAuthenticated]

	def post(self, request, pk):
		notification = get_object_or_404(RentalShopNotification, pk=pk, user=request.user)
		if not notification.is_read:
			notification.is_read = True
			notification.save(update_fields=['is_read'])
		return Response(RentalShopNotificationSerializer(notification).data)


class RefreshView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		if not request_has_trusted_origin(request):
			return Response({'detail': 'Untrusted request origin.'}, status=status.HTTP_403_FORBIDDEN)
		refresh_token = request.COOKIES.get(REFRESH_COOKIE_NAME)
		if not refresh_token:
			return Response(status=status.HTTP_204_NO_CONTENT)

		try:
			old_refresh = RefreshToken(refresh_token)
			remember = old_refresh.get('remember_session', True)
			user = User.objects.get(pk=old_refresh['user_id'], is_active=True)
			serializer = TokenRefreshSerializer(data={'refresh': refresh_token})
			if not serializer.is_valid():
				raise TokenError('Invalid refresh token.')
		except (TokenError, User.DoesNotExist, KeyError):
			response = Response({'detail': 'Refresh session is invalid or expired.'}, status=status.HTTP_401_UNAUTHORIZED)
			response.delete_cookie(REFRESH_COOKIE_NAME, path='/api/auth/')
			return response

		response = Response({'access': serializer.validated_data['access'], 'user': user_payload(user)})
		rotated_refresh = serializer.validated_data.get('refresh')
		if rotated_refresh:
			set_refresh_cookie(response, rotated_refresh, remember=remember)
		return response


class LogoutView(APIView):
	permission_classes = [AllowAny]

	def post(self, request):
		if not request_has_trusted_origin(request):
			return Response({'detail': 'Untrusted request origin.'}, status=status.HTTP_403_FORBIDDEN)
		refresh_token = request.COOKIES.get(REFRESH_COOKIE_NAME)
		if refresh_token:
			try:
				RefreshToken(refresh_token).blacklist()
			except TokenError:
				pass
		response = Response(status=status.HTTP_204_NO_CONTENT)
		response.delete_cookie(REFRESH_COOKIE_NAME, path='/api/auth/')
		return response

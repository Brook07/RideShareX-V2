import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone

class User(AbstractUser):

    email = models.EmailField(unique=True)

    google_sub = models.CharField(max_length=255, unique=True, null=True, blank=True)

    google_picture_url = models.URLField(max_length=500, blank=True)

    ROLE_CHOICES = [
        ('RENTER', 'Renter'),
        ('OWNER', 'Owner'),
        ('ADMIN', 'Admin'),
    ]

    role = models.CharField(
        max_length=10,
        choices=ROLE_CHOICES,
        default='RENTER'
    )

    phone_number = models.CharField(
        max_length=15,
        blank=True
    )

    profile_picture = models.ImageField(
        upload_to='profiles/',
        null=True,
        blank=True
    )

    is_verified = models.BooleanField(default=False)


class GoogleRegistrationChallenge(models.Model):
    PURPOSE_CHOICES = [
        ('google_registration', 'Google registration'),
        ('email_registration', 'Email registration'),
        ('password_reset', 'Password reset'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField()
    google_sub = models.CharField(max_length=255, unique=True, null=True, blank=True)
    google_picture_url = models.URLField(max_length=500, blank=True)
    purpose = models.CharField(max_length=32, choices=PURPOSE_CHOICES, default='google_registration')
    name = models.CharField(max_length=150, blank=True)
    password_hash = models.CharField(max_length=128, blank=True)
    otp_hash = models.CharField(max_length=128)
    created_at = models.DateTimeField(auto_now_add=True)
    window_started_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    last_sent_at = models.DateTimeField(null=True, blank=True)
    send_count = models.PositiveSmallIntegerField(default=0)
    attempts = models.PositiveSmallIntegerField(default=0)
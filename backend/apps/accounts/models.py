import uuid

from django.contrib.auth.models import AbstractUser
from django.core.validators import FileExtensionValidator, MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from .storage import PrivateShopDocumentStorage

class User(AbstractUser):

    ACCOUNT_TYPE_CHOICES = [
        ('CUSTOMER', 'Customer'),
        ('RENTAL_SHOP', 'Rental shop applicant'),
    ]

    email = models.EmailField(unique=True)

    account_type = models.CharField(max_length=16, choices=ACCOUNT_TYPE_CHOICES, default='CUSTOMER')

    google_sub = models.CharField(max_length=255, unique=True, null=True, blank=True)

    google_picture_url = models.URLField(max_length=500, blank=True)

    ROLE_CHOICES = [
        ('CUSTOMER', 'Customer'),
        ('SHOP_OWNER', 'Rental shop owner'),
    ]

    role = models.CharField(
        max_length=10,
        choices=ROLE_CHOICES,
        default='CUSTOMER'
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
    REGISTRATION_TYPE_CHOICES = [
        ('CUSTOMER', 'Customer'),
        ('RENTAL_SHOP', 'Rental shop owner'),
    ]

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
    registration_type = models.CharField(max_length=16, choices=REGISTRATION_TYPE_CHOICES, default='CUSTOMER')
    name = models.CharField(max_length=150, blank=True)
    password_hash = models.CharField(max_length=128, blank=True)
    otp_hash = models.CharField(max_length=128)
    created_at = models.DateTimeField(auto_now_add=True)
    window_started_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    last_sent_at = models.DateTimeField(null=True, blank=True)
    send_count = models.PositiveSmallIntegerField(default=0)
    attempts = models.PositiveSmallIntegerField(default=0)


class RentalShop(models.Model):
    class ApprovalStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        APPROVED = 'approved', 'Approved'
        REJECTED = 'rejected', 'Rejected'

    shop_name = models.CharField(max_length=150)
    owner = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name='rental_shop',
    )
    contact_number = models.CharField(max_length=20)
    address = models.CharField(max_length=255)
    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[MinValueValidator(-90), MaxValueValidator(90)],
    )
    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[MinValueValidator(-180), MaxValueValidator(180)],
    )
    business_registration_number = models.CharField(max_length=100)
    business_registration_details = models.TextField(blank=True)
    business_registration_document = models.FileField(
        upload_to='shop-documents/',
        storage=PrivateShopDocumentStorage(),
        blank=True,
        validators=[FileExtensionValidator(['pdf', 'png', 'jpg', 'jpeg'])],
    )
    approval_status = models.CharField(
        max_length=12,
        choices=ApprovalStatus.choices,
        default=ApprovalStatus.PENDING,
        db_index=True,
    )
    verified_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='verified_rental_shops',
        limit_choices_to={'is_staff': True},
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['latitude', 'longitude'], name='shop_lat_lon_idx')]

    def __str__(self):
        return f'{self.shop_name} ({self.get_approval_status_display()})'


class RentalShopNotification(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='rental_shop_notifications')
    shop = models.ForeignKey(RentalShop, on_delete=models.CASCADE, related_name='notifications')
    title = models.CharField(max_length=160)
    message = models.CharField(max_length=500)
    is_read = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.title} ({self.user.email})'

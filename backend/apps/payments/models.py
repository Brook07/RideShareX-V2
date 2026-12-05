from decimal import Decimal

from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q


class Payment(models.Model):
	class Provider(models.TextChoices):
		ESEWA = 'ESEWA', 'eSewa'

	class Status(models.TextChoices):
		PENDING = 'PENDING', 'Pending'
		SUCCESS = 'SUCCESS', 'Success'
		FAILED = 'FAILED', 'Failed'
		EXPIRED = 'EXPIRED', 'Expired'
		VERIFICATION_REQUIRED = 'VERIFICATION_REQUIRED', 'Verification required'

	booking = models.ForeignKey(
		'bookings.Booking',
		on_delete=models.PROTECT,
		related_name='payments',
	)
	provider = models.CharField(max_length=16, choices=Provider.choices, default=Provider.ESEWA)
	transaction_uuid = models.CharField(max_length=64, unique=True)
	amount = models.DecimalField(
		max_digits=10,
		decimal_places=2,
		validators=[MinValueValidator(Decimal('0.01'))],
	)
	currency = models.CharField(max_length=3, default='NPR')
	status = models.CharField(max_length=24, choices=Status.choices, default=Status.PENDING, db_index=True)
	gateway_reference = models.CharField(max_length=100, blank=True)
	gateway_status = models.CharField(max_length=32, blank=True)
	expires_at = models.DateTimeField(db_index=True)
	verified_at = models.DateTimeField(null=True, blank=True)
	created_at = models.DateTimeField(auto_now_add=True)
	updated_at = models.DateTimeField(auto_now=True)

	class Meta:
		ordering = ['-created_at']
		indexes = [
			models.Index(fields=['booking', 'created_at']),
			models.Index(fields=['status', 'expires_at']),
		]
		constraints = [
			models.CheckConstraint(
				condition=Q(status__in=['PENDING', 'SUCCESS', 'FAILED', 'EXPIRED', 'VERIFICATION_REQUIRED']),
				name='payment_status_is_valid',
			),
			models.CheckConstraint(
				condition=~Q(status='SUCCESS') | Q(verified_at__isnull=False),
				name='successful_payment_requires_verification',
			),
			models.UniqueConstraint(
				fields=['booking'],
				condition=Q(status__in=['PENDING', 'VERIFICATION_REQUIRED']),
				name='one_active_payment_per_booking',
			),
			models.UniqueConstraint(
				fields=['booking'],
				condition=Q(status='SUCCESS'),
				name='one_successful_payment_per_booking',
			),
		]

	def __str__(self):
		return f'{self.provider} payment {self.transaction_uuid} ({self.status})'

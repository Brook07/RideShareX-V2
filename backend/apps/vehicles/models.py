from decimal import Decimal

from django.core.validators import MinValueValidator
from django.db import models
from django.db.models.signals import post_delete
from django.dispatch import receiver

from apps.accounts.models import RentalShop


class Vehicle(models.Model):
    class Category(models.TextChoices):
        MOTORCYCLE = 'motorcycle', 'Motorcycle'
        SCOOTER = 'scooter', 'Scooter'
        CAR = 'car', 'Car'
        SUV = 'suv', 'SUV'
        VAN = 'van', 'Van'
        OTHER = 'other', 'Other'

    shop = models.ForeignKey(RentalShop, on_delete=models.CASCADE, related_name='vehicles')
    name = models.CharField(max_length=150)
    brand = models.CharField(max_length=100)
    category = models.CharField(max_length=16, choices=Category.choices, db_index=True)
    daily_price = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(Decimal('0.01'))])
    description = models.TextField()
    specifications = models.JSONField(default=dict, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['shop', 'is_active']),
            models.Index(fields=['category', 'is_active']),
        ]

    def __str__(self):
        return f'{self.brand} {self.name}'


class VehicleImage(models.Model):
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name='images')
    image = models.ImageField(upload_to='vehicles/')
    alt_text = models.CharField(max_length=200, blank=True)
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['position', 'id']

    def __str__(self):
        return f'Image for {self.vehicle}'


@receiver(post_delete, sender=VehicleImage)
def delete_vehicle_image_file(sender, instance, **kwargs):
    if instance.image:
        instance.image.delete(save=False)

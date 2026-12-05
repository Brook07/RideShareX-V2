from rest_framework import serializers

from .models import Payment


class PaymentHistorySerializer(serializers.ModelSerializer):
    booking_id = serializers.IntegerField(read_only=True)
    vehicle = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = (
            'id', 'booking_id', 'vehicle', 'amount', 'currency', 'provider',
            'transaction_uuid', 'gateway_reference', 'status', 'created_at', 'verified_at',
        )

    def get_vehicle(self, payment):
        vehicle = payment.booking.vehicle
        return {'id': vehicle.pk, 'name': vehicle.name, 'brand': vehicle.brand}

from django.urls import path

from .views import CheckoutView, EsewaFailureView, EsewaSuccessView, PaymentHistoryView, PaymentVerifyView

urlpatterns = [
    path('bookings/<int:booking_id>/esewa/checkout/', CheckoutView.as_view(), name='esewa-checkout'),
    path('esewa/success/', EsewaSuccessView.as_view(), name='esewa-success'),
    path('esewa/failure/', EsewaFailureView.as_view(), name='esewa-failure'),
    path('<int:payment_id>/verify/', PaymentVerifyView.as_view(), name='payment-verify'),
    path('mine/', PaymentHistoryView.as_view(), name='payment-mine'),
]

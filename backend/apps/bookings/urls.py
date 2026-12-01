from rest_framework.routers import DefaultRouter

from django.urls import path

from .views import BookingViewSet, NotificationListView, NotificationReadView

router = DefaultRouter()
router.register('', BookingViewSet, basename='booking')

urlpatterns = [
    path('notifications/', NotificationListView.as_view(), name='booking-notifications'),
    path('notifications/<int:pk>/read/', NotificationReadView.as_view(), name='booking-notification-read'),
] + router.urls

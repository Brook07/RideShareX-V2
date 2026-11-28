from django.urls import path

from .views import (
    EmailRegistrationCompleteView,
    GoogleLoginView,
    GoogleRegistrationCompleteView,
    GoogleRegistrationResendView,
    LoginView,
    LogoutView,
    MeView,
    MyRentalShopView,
    PasswordResetCompleteView,
    PasswordResetRequestView,
    RefreshView,
    RegisterView,
    RentalShopAdminListView,
    RentalShopApplicationView,
    RentalShopReviewView,
)

urlpatterns = [
    path('register/', RegisterView.as_view(), name='auth-register'),
    path('register/verify/', EmailRegistrationCompleteView.as_view(), name='auth-register-verify'),
    path('login/', LoginView.as_view(), name='auth-login'),
    path('password/forgot/', PasswordResetRequestView.as_view(), name='auth-password-forgot'),
    path('password/reset/', PasswordResetCompleteView.as_view(), name='auth-password-reset'),
    path('otp/resend/', GoogleRegistrationResendView.as_view(), name='auth-otp-resend'),
    path('google/', GoogleLoginView.as_view(), name='auth-google'),
    path('google/resend/', GoogleRegistrationResendView.as_view(), name='auth-google-resend'),
    path('google/complete/', GoogleRegistrationCompleteView.as_view(), name='auth-google-complete'),
    path('me/', MeView.as_view(), name='auth-me'),
    path('shops/application/', RentalShopApplicationView.as_view(), name='rental-shop-application'),
    path('shops/me/', MyRentalShopView.as_view(), name='rental-shop-me'),
    path('shops/admin/applications/', RentalShopAdminListView.as_view(), name='rental-shop-admin-list'),
    path('shops/admin/applications/<int:shop_id>/review/', RentalShopReviewView.as_view(), name='rental-shop-admin-review'),
    path('refresh/', RefreshView.as_view(), name='auth-refresh'),
    path('logout/', LogoutView.as_view(), name='auth-logout'),
]

from django.urls import path

from .views import (
    GoogleLoginView,
    GoogleRegistrationCompleteView,
    GoogleRegistrationResendView,
    LoginView,
    LogoutView,
    MeView,
    RefreshView,
    RegisterView,
)

urlpatterns = [
    path('register/', RegisterView.as_view(), name='auth-register'),
    path('login/', LoginView.as_view(), name='auth-login'),
    path('google/', GoogleLoginView.as_view(), name='auth-google'),
    path('google/resend/', GoogleRegistrationResendView.as_view(), name='auth-google-resend'),
    path('google/complete/', GoogleRegistrationCompleteView.as_view(), name='auth-google-complete'),
    path('me/', MeView.as_view(), name='auth-me'),
    path('refresh/', RefreshView.as_view(), name='auth-refresh'),
    path('logout/', LogoutView.as_view(), name='auth-logout'),
]
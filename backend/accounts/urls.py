from django.urls import path

from . import views

urlpatterns = [
    path("csrf/", views.CsrfTokenView.as_view()),
    path("register/", views.RegisterView.as_view()),
    path("register/start/", views.RegisterStartView.as_view()),
    path("register/status/", views.RegisterStatusView.as_view()),
    path("register/confirm/", views.RegisterConfirmView.as_view()),
    path("register/cancel/", views.RegisterCancelView.as_view()),
    path("login/", views.LoginView.as_view()),
    path("logout/", views.LogoutView.as_view()),
    path("mobile/login/", views.MobileLoginView.as_view()),
    path("mobile/logout/", views.MobileLogoutView.as_view()),
    path("mobile/register/start/", views.MobileRegisterStartView.as_view()),
    path("mobile/register/status/", views.MobileRegisterStatusView.as_view()),
    path("mobile/register/confirm/", views.MobileRegisterConfirmView.as_view()),
    path("me/", views.MeView.as_view()),
    path("change-password/", views.ChangePasswordView.as_view()),
    path("verify-phone/", views.PhoneVerificationStatusView.as_view()),
    path("verify-phone/start/", views.StartPhoneVerificationView.as_view()),
    path("verify-phone/confirm/", views.ConfirmPhoneVerificationView.as_view()),
]
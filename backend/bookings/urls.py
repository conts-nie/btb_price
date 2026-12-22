from django.urls import path

from . import views

urlpatterns = [
    # Public & visitor
    path("destinations/", views.DestinationListView.as_view()),
    path("destinations/<int:pk>/", views.DestinationDetailView.as_view()),
    path("destinations/<int:pk>/drivers/", views.DestinationDriversView.as_view()),
    path("drivers/<int:pk>/", views.PublicDriverDetailView.as_view()),
    path("drivers/<int:pk>/document/", views.ProtectedDriverDocumentView.as_view()),
    path("", views.CreateBookingView.as_view()),
    path("my/", views.MyBookingsListView.as_view()),
    path("<int:pk>/", views.BookingDetailView.as_view()),
    path("<int:pk>/confirm/", views.ConfirmBookingView.as_view()),
    path("<int:pk>/cancel/", views.CancelBookingView.as_view()),
    # Driver mobile app
    path("driver/profile/", views.DriverProfileView.as_view()),
    path("driver/apply/", views.DriverApplyView.as_view()),
    path("driver/destinations/", views.DriverDestinationsView.as_view()),
    path(
        "driver/destination-requests/",
        views.DriverDestinationRequestListCreateView.as_view(),
    ),
    path(
        "driver/destination-requests/<int:pk>/",
        views.DriverDestinationRequestDetailView.as_view(),
    ),
    path("driver/blocked-slots/", views.DriverBlockedSlotListCreateView.as_view()),
    path("driver/blocked-slots/<int:pk>/", views.DriverBlockedSlotDeleteView.as_view()),
    path("driver/bookings/", views.DriverBookingsListView.as_view()),
    path("<int:pk>/accept/", views.AcceptBookingView.as_view()),
    path("<int:pk>/reject/", views.RejectBookingView.as_view()),
    path("<int:pk>/complete/", views.CompleteBookingView.as_view()),
]

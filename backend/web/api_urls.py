from django.urls import path

from bookings import views as booking_views

from . import api_views

urlpatterns = [
    path("home/", api_views.HomeSummaryView.as_view()),
    path("banners/", api_views.PublicBannerListView.as_view()),
    path("manage/dashboard/", api_views.ManageDashboardView.as_view()),
    path("manage/price-history/", api_views.ManagePriceHistoryView.as_view()),
    path("manage/confirmations/", api_views.ManageConfirmationListView.as_view()),
    path("manage/categories/", api_views.ManageCategoryListCreateView.as_view()),
    path("manage/categories/<int:pk>/", api_views.ManageCategoryDetailView.as_view()),
    path("manage/units/", api_views.ManageUnitListCreateView.as_view()),
    path("manage/units/<int:pk>/", api_views.ManageUnitDetailView.as_view()),
    path("manage/items/", api_views.ManageItemListCreateView.as_view()),
    path("manage/items/<int:pk>/", api_views.ManageItemDetailView.as_view()),
    path("manage/areas/", api_views.ManageAreaListCreateView.as_view()),
    path("manage/areas/<int:pk>/", api_views.ManageAreaDetailView.as_view()),
    path("manage/locations/", api_views.ManageLocationListCreateView.as_view()),
    path("manage/locations/<int:pk>/", api_views.ManageLocationDetailView.as_view()),
    path("manage/banners/", api_views.ManageBannerListCreateView.as_view()),
    path("manage/banners/<int:pk>/", api_views.ManageBannerDetailView.as_view()),
    path("manage/users/", api_views.ManageUserListView.as_view()),
    path("manage/users/<int:pk>/toggle-active/", api_views.ManageUserToggleActiveView.as_view()),
    path("manage/comments/", api_views.ManageCommentListView.as_view()),
    path("manage/comments/<int:pk>/", api_views.ManageCommentDeleteView.as_view()),
    path("manage/drivers/", booking_views.ManageDriverListView.as_view()),
    path("manage/drivers/<int:pk>/approve/", booking_views.ManageDriverApproveView.as_view()),
    path("manage/drivers/<int:pk>/reject/", booking_views.ManageDriverRejectView.as_view()),
    path("manage/drivers/<int:pk>/suspend/", booking_views.ManageDriverSuspendView.as_view()),
    path("manage/destinations/", booking_views.ManageDestinationListCreateView.as_view()),
    path("manage/destinations/<int:pk>/", booking_views.ManageDestinationDetailView.as_view()),
    path(
        "manage/destination-requests/",
        booking_views.ManageDestinationRequestListView.as_view(),
    ),
    path(
        "manage/destination-requests/<int:pk>/",
        booking_views.ManageDestinationRequestDetailView.as_view(),
    ),
    path(
        "manage/destination-requests/<int:pk>/approve/",
        booking_views.ManageDestinationRequestApproveView.as_view(),
    ),
    path(
        "manage/destination-requests/<int:pk>/reject/",
        booking_views.ManageDestinationRequestRejectView.as_view(),
    ),
    path("manage/bookings/", booking_views.ManageBookingListView.as_view()),
]

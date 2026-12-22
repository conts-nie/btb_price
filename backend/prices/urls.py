from django.urls import path

from . import views

urlpatterns = [
    path("submit/", views.SubmitPriceView.as_view()),
    path("my/", views.MySubmissionsView.as_view()),
    path("my/<int:pk>/visibility/", views.MySubmissionVisibilityView.as_view()),
    path("queue/", views.ReviewQueueView.as_view()),
    path("latest/", views.LatestPricesView.as_view()),
    path("summary/", views.PriceSummaryView.as_view()),
    path("fair/", views.FairPriceView.as_view()),
    path("<int:pk>/", views.PriceDetailView.as_view()),
    path("<int:pk>/approve/", views.ApproveView.as_view()),
    path("<int:pk>/reject/", views.RejectView.as_view()),
    path("<int:pk>/reverify/", views.ReverifyPriceView.as_view()),
    path("<int:pk>/edit/", views.EditSubmissionView.as_view()),
    path("<int:pk>/confirm/", views.ConfirmPriceView.as_view()),
    path("<int:pk>/like/", views.TogglePriceLikeView.as_view()),
    path("<int:pk>/comments/", views.PriceCommentListCreateView.as_view()),
    path("<int:pk>/comments/<int:comment_id>/", views.PriceCommentDeleteView.as_view()),
]
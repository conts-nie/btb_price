from django.urls import path

from . import views

urlpatterns = [
    path("categories/", views.CategoryListView.as_view()),
    path("units/", views.UnitListView.as_view()),
    path("areas/", views.AreaListView.as_view()),
    path("locations/", views.LocationListView.as_view()),
    path("items/", views.ItemListView.as_view()),
    path("items/<int:pk>/", views.ItemDetailView.as_view()),
    path("items/<int:pk>/rate/", views.ItemRatingView.as_view()),
]
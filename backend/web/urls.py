from django.contrib.auth import views as auth_views
from django.urls import path

from . import login_throttle, manage_banners, manage_catalog, manage_users, manage_views, views

urlpatterns = [
    path("", views.home, name="home"),
    path("browse/", views.browse, name="browse"),
    path("items/<int:pk>/", views.item_detail, name="item_detail"),
    path("items/<int:item_id>/prices/<int:pk>/like/", views.like_price, name="like_price"),
    path("items/<int:item_id>/prices/<int:pk>/comment/", views.comment_price, name="comment_price"),
    path("register/", views.register, name="register"),
    path("verify-phone/", views.verify_phone, name="verify_phone"),
    path("account/", views.account, name="account"),
    path("login/", login_throttle.ThrottledLoginView.as_view(), name="login"),
    path("logout/", auth_views.LogoutView.as_view(), name="logout"),
    path("submit/", views.submit_price, name="submit_price"),
    path("my-prices/", views.my_submissions, name="my_submissions"),
    path("manage/", manage_views.dashboard, name="manage_dashboard"),
    path("manage/review/", manage_views.review_queue, name="manage_review"),
    path("manage/review/<int:pk>/", manage_views.review_edit, name="manage_review_edit"),
    path("manage/review/<int:pk>/decide/", manage_views.review_decide, name="manage_review_decide"),
    path("manage/users/", manage_users.user_list, name="manage_users"),
    path("manage/users/add/", manage_users.user_add, name="manage_user_add"),
    path("manage/users/<int:pk>/", manage_users.user_detail, name="manage_user_detail"),
    path("manage/users/<int:pk>/edit/", manage_users.user_edit, name="manage_user_edit"),
    path("manage/users/<int:pk>/toggle/", manage_users.user_toggle_active, name="manage_user_toggle"),
    path("manage/banners/", manage_banners.banner_list, name="manage_banners"),
    path("manage/banners/add/", manage_banners.banner_add, name="manage_banner_add"),
    path("manage/banners/<int:pk>/edit/", manage_banners.banner_edit, name="manage_banner_edit"),
    path("manage/banners/<int:pk>/toggle/", manage_banners.banner_toggle, name="manage_banner_toggle"),
    path("manage/banners/<int:pk>/delete/", manage_banners.banner_delete, name="manage_banner_delete"),
    path("manage/banners/<int:pk>/move/<str:direction>/", manage_banners.banner_move, name="manage_banner_move"),
    path("manage/catalog/<str:kind>/", manage_catalog.catalog_list, name="manage_catalog"),
    path("manage/catalog/<str:kind>/add/", manage_catalog.catalog_add, name="manage_catalog_add"),
    path("manage/catalog/<str:kind>/<int:pk>/edit/", manage_catalog.catalog_edit, name="manage_catalog_edit"),
    path("manage/catalog/<str:kind>/<int:pk>/delete/", manage_catalog.catalog_delete, name="manage_catalog_delete"),
]
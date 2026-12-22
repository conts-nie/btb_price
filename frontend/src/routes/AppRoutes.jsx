import { Route, Routes } from "react-router-dom";
import { MainLayout } from "../layouts/MainLayout";
import { ManageLayout } from "../layouts/ManageLayout";
import { ProtectedRoute } from "./ProtectedRoute";
import { ModeratorRoute } from "./ModeratorRoute";
import { ApprovedDriverRoute } from "./ApprovedDriverRoute";

import { HomePage } from "../pages/HomePage";
import { BrowsePage } from "../pages/BrowsePage";
import { SearchPage } from "../pages/SearchPage";
import { ItemDetailPage } from "../pages/ItemDetailPage";
import { DestinationsPage } from "../pages/DestinationsPage";
import { DestinationDetailPage } from "../pages/DestinationDetailPage";
import { MyBookingsPage } from "../pages/MyBookingsPage";
import { DriverDestinationRequestsPage } from "../pages/DriverDestinationRequestsPage";
import { LoginPage } from "../pages/LoginPage";
import { RegisterPage } from "../pages/RegisterPage";
import { ProfilePage } from "../pages/ProfilePage";
import { SubmitPricePage } from "../pages/SubmitPricePage";
import { MySubmissionsPage } from "../pages/MySubmissionsPage";
import { NotFoundPage } from "../pages/Placeholders";

import { ManageDashboardPage } from "../pages/manage/ManageDashboardPage";
import { ManageReviewQueuePage } from "../pages/manage/ManageReviewQueuePage";
import { ManageCatalogPage } from "../pages/manage/ManageCatalogPage";
import { ManageBannersPage } from "../pages/manage/ManageBannersPage";
import { ManageUsersPage } from "../pages/manage/ManageUsersPage";
import { ManageCommentsPage } from "../pages/manage/ManageCommentsPage";
import { ManageDriversPage } from "../pages/manage/ManageDriversPage";
import { ManageDestinationsPage } from "../pages/manage/ManageDestinationsPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/browse" element={<BrowsePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/items/:id" element={<ItemDetailPage />} />
        <Route path="/destinations" element={<DestinationsPage />} />
        <Route path="/destinations/:id" element={<DestinationDetailPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/submit" element={<SubmitPricePage />} />
          <Route path="/my-prices" element={<MySubmissionsPage />} />
          <Route path="/my-bookings" element={<MyBookingsPage />} />
        </Route>

        <Route element={<ApprovedDriverRoute />}>
          <Route path="/driver/destination-requests" element={<DriverDestinationRequestsPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route element={<ModeratorRoute />}>
        <Route path="/manage" element={<ManageLayout />}>
          <Route index element={<ManageDashboardPage />} />
          <Route path="review" element={<ManageReviewQueuePage />} />
          <Route path="catalog" element={<ManageCatalogPage />} />
          <Route path="banners" element={<ManageBannersPage />} />
          <Route path="users" element={<ManageUsersPage />} />
          <Route path="comments" element={<ManageCommentsPage />} />
          <Route path="drivers" element={<ManageDriversPage />} />
          <Route path="destinations" element={<ManageDestinationsPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
      </Route>
    </Routes>
  );
}

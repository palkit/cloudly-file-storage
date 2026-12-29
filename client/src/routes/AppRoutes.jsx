import { Route, Routes } from "react-router-dom";
import HomePage from "../pages/HomePage.jsx";
import NotFoundPage from "../pages/NotFoundPage.jsx";
import DashboardPage from "../pages/DashboardPage.jsx";
import LoginPage from "../pages/LoginPage.jsx";
import RegisterPage from "../pages/RegisterPage.jsx";
import GuestRoute from "../features/auth/GuestRoute.jsx";
import ProtectedRoute from "../features/auth/ProtectedRoute.jsx";
import DriveLayout from "../layouts/DriveLayout.jsx";
import FilesPage from "../pages/FilesPage.jsx";
import SharedFilePage from "../pages/SharedFilePage.jsx";
import SharedLinksPage from "../pages/SharedLinksPage.jsx";
import FileCollectionsPage from "../pages/FileCollectionsPage.jsx";

export default function AppRoutes({ apiStatus }) {
  return (
    <Routes>
      <Route element={<GuestRoute />}>
        <Route path="/" element={<HomePage apiStatus={apiStatus} />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route path="/s/:token" element={<SharedFilePage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<DriveLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/files" element={<FilesPage />} />
          <Route path="/starred" element={<FileCollectionsPage key="starred" view="starred" />} />
          <Route path="/duplicates" element={<FileCollectionsPage key="duplicates" view="duplicates" />} />
          <Route path="/trash" element={<FileCollectionsPage key="trash" view="trash" />} />
          <Route path="/shared-links" element={<SharedLinksPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import { fetchCurrentUser } from "./features/auth/authSlice.js";
import { setApiStatus } from "./features/app/appSlice.js";
import { getHealth } from "./services/healthService.js";
import apiClient from "./services/apiClient.js";
import { setUploadConfig } from "./features/uploads/uploadSlice.js";
import AppRoutes from "./routes/AppRoutes.jsx";

function AppContent() {
  const dispatch = useDispatch();
  const apiStatus = useSelector((state) => state.app.apiStatus);

  useEffect(() => {
    let isCurrent = true;
    dispatch(fetchCurrentUser());
    getHealth()
      .then(() => {
        if (isCurrent) dispatch(setApiStatus("online"));
      })
      .catch(() => {
        if (isCurrent) dispatch(setApiStatus("offline"));
      });
    apiClient.get("/api/config").then(({ data }) => {
      if (isCurrent) dispatch(setUploadConfig(data.upload));
    }).catch(() => {});

    return () => {
      isCurrent = false;
    };
  }, [dispatch]);

  return <AppRoutes apiStatus={apiStatus} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}

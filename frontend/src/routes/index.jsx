import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Card from "../components/Card";
import Login from "../components/Login";
import Signup from "../components/Signup";
import Users from "../components/Users";
import WorkspaceDashboard from "../components/WorkspaceDashboard";
import WorkspacesPage from "../components/WorkspacesPage";
import AppLayout from "../layouts/AppLayout/AppLayout";
import PublicLayout from "../layouts/PublicLayout/PublicLayout";
import {
  connectSocket,
  disconnectSocket,
  getStoredToken,
} from "../services/socket";
import ProtectedRoute from "./ProtectedRoute";

const AppRoutes = () => {
  const [isLoggedIn, setIsLoggedIn] = useState(() =>
    Boolean(getStoredToken())
  );

  useEffect(() => {
    if (isLoggedIn) {
      connectSocket(getStoredToken());
    } else {
      disconnectSocket();
    }
  }, [isLoggedIn]);

  useEffect(() => {
    const handleStorageChange = (event) => {
      if (event.key !== "token") return;

      if (event.newValue) {
        connectSocket(event.newValue);
        setIsLoggedIn(true);
      } else {
        disconnectSocket();
        setIsLoggedIn(false);
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  const handleLogin = () => {
    connectSocket(getStoredToken());
    setIsLoggedIn(true);
  };

  const handleLogout = () => {
    disconnectSocket();
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setIsLoggedIn(false);
  };

  return (
    <Routes>
      <Route element={<PublicLayout isLoggedIn={isLoggedIn} />}>
        <Route path="/login" element={<Login onLogin={handleLogin} />} />
        <Route path="/signup" element={<Signup />} />
      </Route>

      <Route element={<ProtectedRoute isLoggedIn={isLoggedIn} />}>
        <Route element={<AppLayout onLogout={handleLogout} />}>
          <Route path="/" element={<Navigate to="/tasks/personal" replace />} />
          <Route path="/tasks" element={<Navigate to="/tasks/personal" replace />} />
          <Route path="/tasks/personal" element={<Card />} />
          <Route path="/tasks/collaborate" element={<WorkspacesPage />} />
          <Route
            path="/tasks/collaborate/:workspaceId"
            element={<WorkspaceDashboard />}
          />
          <Route path="/users" element={<Users />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRoutes;

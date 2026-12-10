import { useCallback, useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import { workspaceApi } from "../../api";
import Sidebar from "../../components/Sidebar";
import "../../styles/Sidebar.css";

const AppLayout = ({ onLogout }) => {
  const [workspaces, setWorkspaces] = useState([]);
  const [workspacesLoading, setWorkspacesLoading] = useState(() =>
    Boolean(localStorage.getItem("token"))
  );
  const [workspacesError, setWorkspacesError] = useState("");

  const refreshWorkspaces = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      setWorkspaces([]);
      setWorkspacesLoading(false);
      return [];
    }

    try {
      setWorkspacesLoading(true);
      const list = await workspaceApi.getWorkspaces();
      const normalized = Array.isArray(list) ? list : [];
      setWorkspaces(normalized);
      setWorkspacesError("");
      return normalized;
    } catch (err) {
      console.error("Failed to fetch workspaces:", err);
      if (err.response?.status === 401) {
        setWorkspacesError("Authentication failed. Please log in again.");
      } else {
        setWorkspacesError(
          err.response?.data?.message || "Failed to load workspaces."
        );
      }
      return [];
    } finally {
      setWorkspacesLoading(false);
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      return;
    }

    let active = true;
    workspaceApi
      .getWorkspaces()
      .then((list) => {
        if (!active) return;
        setWorkspaces(Array.isArray(list) ? list : []);
        setWorkspacesError("");
      })
      .catch((err) => {
        if (!active) return;
        console.error("Failed to fetch workspaces:", err);
        if (err.response?.status === 401) {
          setWorkspacesError("Authentication failed. Please log in again.");
        } else {
          setWorkspacesError(
            err.response?.data?.message || "Failed to load workspaces."
          );
        }
      })
      .finally(() => {
        if (active) {
          setWorkspacesLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="app-layout">
      <Sidebar
        onLogout={onLogout}
        workspaces={workspaces}
        workspacesLoading={workspacesLoading}
      />
      <main className="main-content">
        <Outlet
          context={{
            workspaces,
            workspacesLoading,
            workspacesError,
            refreshWorkspaces,
          }}
        />
      </main>
    </div>
  );
};

export default AppLayout;

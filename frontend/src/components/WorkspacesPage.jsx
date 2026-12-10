import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { workspaceApi } from "../api";
import CreateWorkspacePopup from "./CreateWorkspacePopup";
import "../styles/Card.css";

const formatRoleLabel = (role) =>
    role === "admin" ? "Admin" : "Member";

const WorkspacesPage = () => {
    const navigate = useNavigate();
    const {
        workspaces = [],
        workspacesLoading = false,
        workspacesError = "",
        refreshWorkspaces,
    } = useOutletContext() || {};

    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [createError, setCreateError] = useState("");
    const [statusMessage, setStatusMessage] = useState("");

    const handleOpenCreateModal = () => {
        setCreateError("");
        setIsCreateModalOpen(true);
    };

    const handleCloseCreateModal = () => {
        if (isCreating) return;
        setCreateError("");
        setIsCreateModalOpen(false);
    };

    const handleCreateWorkspace = async (name) => {
        setIsCreating(true);
        setCreateError("");
        setStatusMessage("");

        try {
            const response = await workspaceApi.createWorkspace({ name });
            await refreshWorkspaces?.();
            setIsCreateModalOpen(false);
            setStatusMessage(
                response?.workspace?.name
                    ? `Workspace "${response.workspace.name}" created. You are assigned as Admin.`
                    : "Workspace created successfully."
            );
        } catch (err) {
            console.error("Failed to create workspace:", err);
            if (!err?.response) {
                setCreateError(
                    "Unable to reach the server. Please check your connection and try again."
                );
            } else if (err.response.status === 401) {
                setCreateError("Authentication failed. Please log in again.");
            } else {
                setCreateError(
                    err.response?.data?.message ||
                        "Failed to create workspace."
                );
            }
        } finally {
            setIsCreating(false);
        }
    };

    return (
        <section className="tasks-container">
            <div className="tasks-header">
                <div>
                    <h1>Collaborate</h1>
                    <p className="tasks-subtitle">
                        Shared workspaces you belong to
                    </p>
                </div>

                <button
                    type="button"
                    className="add-task-btn"
                    onClick={handleOpenCreateModal}
                >
                    + Create Workspace
                </button>
            </div>

            {isCreateModalOpen && (
                <CreateWorkspacePopup
                    onClose={handleCloseCreateModal}
                    onCreate={handleCreateWorkspace}
                    isSubmitting={isCreating}
                    errorMessage={createError}
                />
            )}

            {statusMessage && (
                <p className="task-success" role="status">
                    {statusMessage}
                </p>
            )}

            {workspacesLoading && (
                <p className="task-message">Loading workspaces...</p>
            )}

            {workspacesError && (
                <p className="task-error">{workspacesError}</p>
            )}

            {!workspacesLoading &&
                !workspacesError &&
                workspaces.length === 0 && (
                    <p className="task-message">
                        You are not part of any workspace yet.
                    </p>
                )}

            <div className="tasks-grid">
                {workspaces.map((ws) => {
                    const wsId = ws._id ?? ws.id;
                    const taskCount = ws.taskCount ?? 0;
                    const memberCount = ws.memberCount ?? 0;

                    return (
                        <article
                            key={wsId}
                            className="task-card workspace-card"
                        >
                            <div className="task-card-header">
                                <h2>{ws.name}</h2>
                                <span
                                    className={`task-status ${
                                        ws.role === "admin"
                                            ? "role-badge-admin"
                                            : "role-badge-member"
                                    }`}
                                >
                                    {formatRoleLabel(ws.role)}
                                </span>
                            </div>

                            <div className="workspace-card-stats">
                                <span className="task-meta">
                                    Tasks: {taskCount}
                                </span>
                                <span className="task-meta">
                                    Members: {memberCount}
                                </span>
                            </div>

                            <div className="task-card-footer">
                                <span className="task-meta">
                                    Your role: {formatRoleLabel(ws.role)}
                                </span>

                                <div className="task-card-actions">
                                    <button
                                        type="button"
                                        className="task-card-action-btn task-card-ai-btn"
                                        onClick={() =>
                                            navigate(
                                                `/tasks/collaborate/${wsId}`
                                            )
                                        }
                                    >
                                        Open Workspace
                                    </button>
                                </div>
                            </div>
                        </article>
                    );
                })}
            </div>
        </section>
    );
};

export default WorkspacesPage;

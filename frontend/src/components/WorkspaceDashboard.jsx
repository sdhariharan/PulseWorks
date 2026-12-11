import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { taskApi, workspaceApi } from "../api";
import { useWorkspaceSocket } from "../hooks/useWorkspaceSocket";
import AddMemberPopup from "./AddMemberPopup";
import AddTaskPopup from "./AddTaskPopup";
import AiAnalysePopup from "./AiAnalysePopup";
import TaskCardItem from "./TaskCardItem";
import UserAvatar from "./UserAvatar";
import {
    getTaskId,
    normalizeTaskStatus,
    removeTaskById,
    upsertTaskById,
} from "../utils/tasks";
import { normalizeUserOption } from "../utils/users";
import "../styles/Card.css";

const FILTER_OPTIONS = [
    { id: "all", label: "All" },
    { id: "todo", label: "To do" },
    { id: "completed", label: "Completed" },
];

const formatRoleLabel = (role) =>
    role === "admin" ? "Admin" : "Member";

const getApiErrorMessage = (err, fallbackMessage) => {
    if (!err?.response) {
        return "Unable to reach the server. Please check your connection and try again.";
    }
    if (err.response.status === 401) {
        return "Authentication failed. Please log in again.";
    }
    return err.response?.data?.message || fallbackMessage;
};

const WorkspaceDashboardContent = ({ workspaceId }) => {
    const {
        workspaces = [],
        refreshWorkspaces,
    } = useOutletContext() || {};

    const workspace = workspaces.find(
        (ws) => String(ws._id ?? ws.id) === String(workspaceId)
    );

    const [activeTab, setActiveTab] = useState("tasks");
    const [activeFilter, setActiveFilter] = useState("all");

    const [tasks, setTasks] = useState([]);
    const [tasksLoading, setTasksLoading] = useState(true);
    const [tasksError, setTasksError] = useState("");

    const [members, setMembers] = useState([]);
    const [membersLoading, setMembersLoading] = useState(true);
    const [membersError, setMembersError] = useState("");
    const [backendRole, setBackendRole] = useState(null);

    const [actionMessage, setActionMessage] = useState("");
    const [actionError, setActionError] = useState("");

    const [isTaskPopupOpen, setIsTaskPopupOpen] = useState(false);
    const [editingTask, setEditingTask] = useState(null);
    const [isSavingTask, setIsSavingTask] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [taskSaveError, setTaskSaveError] = useState("");
    const [deletingTaskId, setDeletingTaskId] = useState(null);
    const [analysingTask, setAnalysingTask] = useState(null);

    const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
    const [isAddingMember, setIsAddingMember] = useState(false);
    const [addMemberError, setAddMemberError] = useState("");

    const effectiveRole = backendRole ?? workspace?.role ?? null;
    const isAdmin = effectiveRole === "admin";

    const handleSocketTaskCreated = useCallback(
        (payload) => {
            const incomingTask = payload?.task ?? payload;
            if (
                !incomingTask ||
                incomingTask.visibility !== "collaborate" ||
                String(incomingTask.workspaceId) !== String(workspaceId)
            ) {
                return;
            }

            setTasks((prev) => upsertTaskById(prev, incomingTask));
            refreshWorkspaces?.();
        },
        [workspaceId, refreshWorkspaces]
    );

    const handleSocketTaskUpdated = useCallback(
        (payload) => {
            const updatedTask =
                payload?.task ?? payload?.updatedtask ?? payload;
            const taskId = getTaskId(updatedTask);
            if (!taskId) return;

            if (
                updatedTask.visibility !== "collaborate" ||
                String(updatedTask.workspaceId) !== String(workspaceId)
            ) {
                setTasks((prev) => removeTaskById(prev, taskId));
                refreshWorkspaces?.();
                return;
            }

            setTasks((prev) => upsertTaskById(prev, updatedTask));
        },
        [workspaceId, refreshWorkspaces]
    );

    const handleSocketTaskDeleted = useCallback(
        (payload) => {
            if (
                payload &&
                typeof payload === "object" &&
                payload.workspaceId &&
                String(payload.workspaceId) !== String(workspaceId)
            ) {
                return;
            }

            const deletedId =
                typeof payload === "string"
                    ? payload
                    : payload?.taskId ??
                      payload?._id ??
                      payload?.id ??
                      payload?.DeletedTask?._id ??
                      payload?.task?._id;

            if (!deletedId) return;

            setTasks((prev) => removeTaskById(prev, deletedId));
            refreshWorkspaces?.();
        },
        [workspaceId, refreshWorkspaces]
    );

    const {
        isConnected: isSocketConnected,
        connectionStatus,
        connectionError,
        isJoined: isWorkspaceJoined,
        workspaceError,
    } = useWorkspaceSocket(workspaceId, {
        onTaskCreated: handleSocketTaskCreated,
        onTaskUpdated: handleSocketTaskUpdated,
        onTaskDeleted: handleSocketTaskDeleted,
    });

    const wasDisconnectedRef = useRef(false);

    useEffect(() => {
        if (!isSocketConnected) {
            if (connectionStatus === "reconnecting" || connectionStatus === "disconnected") {
                wasDisconnectedRef.current = true;
            }
            return;
        }

        if (!isWorkspaceJoined || !wasDisconnectedRef.current) {
            return;
        }

        wasDisconnectedRef.current = false;
        let active = true;

        taskApi
            .getTasks()
            .then((allTasks) => {
                if (!active) return;
                const list = Array.isArray(allTasks) ? allTasks : [];
                setTasks(
                    list.filter(
                        (task) =>
                            task.visibility === "collaborate" &&
                            String(task.workspaceId) === String(workspaceId)
                    )
                );
                setTasksError("");
            })
            .catch((err) => {
                if (!active) return;
                console.error("Failed to re-sync workspace tasks:", err);
            });

        return () => {
            active = false;
        };
    }, [isSocketConnected, isWorkspaceJoined, connectionStatus, workspaceId]);

    const loadWorkspaceMembers = useCallback(async () => {
        try {
            const data = await workspaceApi.getWorkspaceMembers(workspaceId);
            setMembers(Array.isArray(data?.members) ? data.members : []);
            if (data?.currentUserRole) {
                setBackendRole(data.currentUserRole);
            }
            setMembersError("");
        } catch (err) {
            console.error("Failed to load workspace members:", err);
            setMembersError(
                getApiErrorMessage(err, "Failed to load workspace members.")
            );
        } finally {
            setMembersLoading(false);
        }
    }, [workspaceId]);

    useEffect(() => {
        let active = true;

        taskApi
            .getTasks()
            .then((allTasks) => {
                if (!active) return;
                const list = Array.isArray(allTasks) ? allTasks : [];
                setTasks(
                    list.filter(
                        (task) =>
                            task.visibility === "collaborate" &&
                            String(task.workspaceId) === String(workspaceId)
                    )
                );
                setTasksError("");
            })
            .catch((err) => {
                if (!active) return;
                console.error("Failed to load workspace tasks:", err);
                setTasksError(
                    getApiErrorMessage(err, "Failed to load workspace tasks.")
                );
            })
            .finally(() => {
                if (active) setTasksLoading(false);
            });

        workspaceApi
            .getWorkspaceMembers(workspaceId)
            .then((data) => {
                if (!active) return;
                setMembers(Array.isArray(data?.members) ? data.members : []);
                if (data?.currentUserRole) {
                    setBackendRole(data.currentUserRole);
                }
                setMembersError("");
            })
            .catch((err) => {
                if (!active) return;
                console.error("Failed to load workspace members:", err);
                setMembersError(
                    getApiErrorMessage(
                        err,
                        "Failed to load workspace members."
                    )
                );
            })
            .finally(() => {
                if (active) setMembersLoading(false);
            });

        return () => {
            active = false;
        };
    }, [workspaceId]);

    const normalizedMembers = members
        .map(normalizeUserOption)
        .filter(Boolean);

    const handleOpenAddTask = () => {
        if (!isAdmin) return;
        setEditingTask(null);
        setTaskSaveError("");
        setUploadProgress(0);
        setIsTaskPopupOpen(true);
    };

    const handleOpenEditTask = (task) => {
        if (!isAdmin) return;
        setEditingTask(task);
        setTaskSaveError("");
        setUploadProgress(0);
        setIsTaskPopupOpen(true);
    };

    const handleCloseTaskPopup = () => {
        if (isSavingTask) return;
        setTaskSaveError("");
        setUploadProgress(0);
        setEditingTask(null);
        setIsTaskPopupOpen(false);
    };

    const handleSaveTask = async ({
        title,
        description,
        owner,
        ownerId,
        status,
        files = [],
        removeAttachmentIds = [],
    }) => {
        setIsSavingTask(true);
        setTaskSaveError("");
        setActionMessage("");
        setActionError("");
        setUploadProgress(0);

        const payload = {
            title,
            description,
            owner,
            ...(ownerId ? { ownerId } : {}),
            status,
            visibility: "collaborate",
            workspaceId,
        };

        try {
            if (editingTask) {
                const taskId = editingTask._id ?? editingTask.id;
                const updatedTask = await taskApi.updateTask(taskId, payload, {
                    files,
                    removeAttachmentIds,
                    onUploadProgress: setUploadProgress,
                });
                setTasks((prev) => upsertTaskById(prev, updatedTask));
                setEditingTask(null);
                setIsTaskPopupOpen(false);
                setActionMessage("Task updated successfully.");
            } else {
                const createdTask = await taskApi.createTask(payload, {
                    files,
                    onUploadProgress: setUploadProgress,
                });
                setTasks((prev) => upsertTaskById(prev, createdTask));
                setIsTaskPopupOpen(false);
                setActionMessage("Collaborative task created successfully.");
                refreshWorkspaces?.();
            }
        } catch (err) {
            console.error("Failed to save collaborative task:", err);
            setTaskSaveError(
                getApiErrorMessage(err, "Failed to save collaborative task.")
            );
        } finally {
            setIsSavingTask(false);
            setUploadProgress(0);
        }
    };

    const handleStatusChange = async (taskId, newStatus) => {
        if (!isAdmin) return;
        setActionMessage("");
        setActionError("");

        try {
            const updatedTask = await taskApi.updateTask(taskId, {
                status: newStatus,
            });
            setTasks((prev) => upsertTaskById(prev, updatedTask));
        } catch (err) {
            console.error("Failed to update collaborative task status:", err);
            setActionError(
                getApiErrorMessage(err, "Failed to update task status.")
            );
        }
    };

    const handleDeleteTask = async (task) => {
        if (!isAdmin) return;
        const taskId = task._id ?? task.id;
        if (!window.confirm(`Delete "${task.title}"?`)) {
            return;
        }

        setDeletingTaskId(taskId);
        setActionMessage("");
        setActionError("");

        try {
            await taskApi.deleteTask(taskId);
            setTasks((prev) => removeTaskById(prev, taskId));
            setActionMessage("Task deleted successfully.");
            refreshWorkspaces?.();
        } catch (err) {
            console.error("Failed to delete collaborative task:", err);
            setActionError(
                getApiErrorMessage(err, "Failed to delete task.")
            );
        } finally {
            setDeletingTaskId(null);
        }
    };

    const handleOpenAddMember = () => {
        if (!isAdmin) return;
        setAddMemberError("");
        setIsAddMemberOpen(true);
    };

    const handleCloseAddMember = () => {
        if (isAddingMember) return;
        setAddMemberError("");
        setIsAddMemberOpen(false);
    };

    const handleAddMember = async (email) => {
        setIsAddingMember(true);
        setAddMemberError("");
        setActionMessage("");
        setActionError("");

        try {
            const response = await workspaceApi.addWorkspaceMember(
                workspaceId,
                { email }
            );
            setIsAddMemberOpen(false);
            setActionMessage(
                response?.message || "Member added successfully."
            );
            await Promise.all([loadWorkspaceMembers(), refreshWorkspaces?.()]);
        } catch (err) {
            console.error("Failed to add workspace member:", err);
            setAddMemberError(
                getApiErrorMessage(err, "Failed to add workspace member.")
            );
        } finally {
            setIsAddingMember(false);
        }
    };

    const filteredTasks = tasks.filter((task) => {
        if (activeFilter === "all") return true;
        const normalized = normalizeTaskStatus(task.status);
        return activeFilter === "completed"
            ? normalized === "Complete"
            : normalized === "To do";
    });

    const realtimeError = workspaceError || connectionError;
    const realtimeStatusLabel =
        isSocketConnected && isWorkspaceJoined
            ? "Live"
            : connectionStatus === "connecting" ||
                connectionStatus === "reconnecting" ||
                (isSocketConnected && !isWorkspaceJoined && !workspaceError)
              ? "Syncing..."
              : "Offline";

    return (
        <section className="tasks-container">
            <div className="workspace-breadcrumb">
                <Link to="/tasks/collaborate" className="workspace-back-link">
                    ← Back to Workspaces
                </Link>
            </div>

            <div className="tasks-header">
                <div className="workspace-title-block">
                    <h1>{workspace?.name || "Workspace"}</h1>
                    {effectiveRole && (
                        <span
                            className={`task-status ${
                                isAdmin
                                    ? "role-badge-admin"
                                    : "role-badge-member"
                            }`}
                        >
                            {formatRoleLabel(effectiveRole)}
                        </span>
                    )}
                    <span
                        className={`task-status ${
                            isSocketConnected && isWorkspaceJoined
                                ? ""
                                : "role-badge-member"
                        }`}
                        title={
                            isSocketConnected && isWorkspaceJoined
                                ? "Connected to real-time workspace updates"
                                : realtimeError || "Connecting to real-time updates"
                        }
                    >
                        {realtimeStatusLabel}
                    </span>
                </div>

                {isAdmin && (
                    <div className="workspace-header-actions">
                        <button
                            type="button"
                            className="add-task-btn"
                            onClick={handleOpenAddTask}
                        >
                            + Add Task
                        </button>
                        <button
                            type="button"
                            className="workspace-secondary-btn"
                            onClick={handleOpenAddMember}
                        >
                            + Add Member
                        </button>
                    </div>
                )}
            </div>

            <div
                className="task-filters workspace-tabs"
                role="tablist"
                aria-label="Workspace sections"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "tasks"}
                    className={`filter-btn ${
                        activeTab === "tasks" ? "active" : ""
                    }`}
                    onClick={() => setActiveTab("tasks")}
                >
                    Tasks ({tasks.length})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "members"}
                    className={`filter-btn ${
                        activeTab === "members" ? "active" : ""
                    }`}
                    onClick={() => setActiveTab("members")}
                >
                    Members ({members.length})
                </button>
            </div>

            {actionMessage && (
                <p className="task-success" role="status">
                    {actionMessage}
                </p>
            )}

            {actionError && (
                <p className="task-error" role="alert">
                    {actionError}
                </p>
            )}

            {realtimeError &&
                realtimeError !== tasksError &&
                realtimeError !== membersError && (
                    <p className="task-error" role="alert">
                        {realtimeError}
                    </p>
                )}

            {activeTab === "tasks" && (
                <>
                    <div
                        className="task-filters"
                        role="group"
                        aria-label="Workspace task filters"
                    >
                        {FILTER_OPTIONS.map((filter) => (
                            <button
                                key={filter.id}
                                type="button"
                                className={`filter-btn ${
                                    activeFilter === filter.id ? "active" : ""
                                }`}
                                onClick={() => setActiveFilter(filter.id)}
                            >
                                {filter.label}
                            </button>
                        ))}
                    </div>

                    {tasksLoading && (
                        <p className="task-message">
                            Loading workspace tasks...
                        </p>
                    )}

                    {tasksError && <p className="task-error">{tasksError}</p>}

                    {!tasksLoading &&
                        !tasksError &&
                        filteredTasks.length === 0 && (
                            <p className="task-message">
                                {tasks.length === 0
                                    ? "No tasks in this workspace."
                                    : "No tasks match this filter."}
                            </p>
                        )}

                    <div className="tasks-grid">
                        {filteredTasks.map((task) => {
                            const taskId = task._id ?? task.id;
                            return (
                                <TaskCardItem
                                    key={taskId}
                                    task={task}
                                    users={normalizedMembers}
                                    canModify={isAdmin}
                                    isDeleting={deletingTaskId === taskId}
                                    onStatusChange={handleStatusChange}
                                    onEdit={handleOpenEditTask}
                                    onDelete={handleDeleteTask}
                                    onAnalyse={setAnalysingTask}
                                />
                            );
                        })}
                    </div>
                </>
            )}

            {activeTab === "members" && (
                <>
                    {membersLoading && (
                        <p className="task-message">Loading members...</p>
                    )}

                    {membersError && (
                        <p className="task-error">{membersError}</p>
                    )}

                    {!membersLoading &&
                        !membersError &&
                        members.length === 0 && (
                            <p className="task-message">
                                No members found in this workspace.
                            </p>
                        )}

                    <div className="tasks-grid">
                        {members.map((member) => {
                            const memberId =
                                member.userId ??
                                member.mappingId ??
                                member.email;
                            const displayName = member.isMissing
                                ? "Unknown User"
                                : member.name || member.email || "Unknown User";
                            return (
                                <article key={memberId} className="task-card">
                                    <div className="task-card-header">
                                        <div className="user-card-identity">
                                            <UserAvatar
                                                name={displayName}
                                                email={member.email}
                                                avatar={member.avatar}
                                                seed={memberId}
                                                size="md"
                                                isMissing={member.isMissing}
                                            />
                                            <div className="user-card-text">
                                                <h2>{displayName}</h2>
                                                {member.email && (
                                                    <p className="user-card-email">
                                                        {member.email}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <span
                                            className={`task-status ${
                                                member.role === "admin"
                                                    ? "role-badge-admin"
                                                    : "role-badge-member"
                                            }`}
                                        >
                                            {formatRoleLabel(member.role)}
                                        </span>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </>
            )}

            {isTaskPopupOpen && (
                <AddTaskPopup
                    key={
                        editingTask?._id ??
                        editingTask?.id ??
                        `workspace-task-${workspaceId}`
                    }
                    onClose={handleCloseTaskPopup}
                    onSave={handleSaveTask}
                    owners={normalizedMembers}
                    ownersLoading={membersLoading}
                    ownersError={membersError}
                    onRetryOwners={loadWorkspaceMembers}
                    workspaces={workspaces}
                    defaultVisibility="collaborate"
                    defaultWorkspaceId={workspaceId}
                    lockScope
                    isSaving={isSavingTask}
                    uploadProgress={uploadProgress}
                    errorMessage={taskSaveError}
                    initialTask={editingTask}
                />
            )}

            {isAddMemberOpen && (
                <AddMemberPopup
                    workspaceName={workspace?.name}
                    onClose={handleCloseAddMember}
                    onAddMember={handleAddMember}
                    isSubmitting={isAddingMember}
                    errorMessage={addMemberError}
                />
            )}

            {analysingTask && (
                <AiAnalysePopup
                    key={analysingTask._id ?? analysingTask.id}
                    task={analysingTask}
                    onClose={() => setAnalysingTask(null)}
                />
            )}
        </section>
    );
};

const WorkspaceDashboard = () => {
    const { workspaceId } = useParams();
    return (
        <WorkspaceDashboardContent
            key={workspaceId}
            workspaceId={workspaceId}
        />
    );
};

export default WorkspaceDashboard;

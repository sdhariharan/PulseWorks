import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { taskApi } from "../api";
import AddTaskPopup from "./AddTaskPopup";
import AiAnalysePopup from "./AiAnalysePopup";
import TaskCardItem from "./TaskCardItem";
import { normalizeTaskStatus } from "../utils/tasks";
import "../styles/Card.css";

const OWNERS = ["Hariharan", "Elavarasan", "Sanjay"];

const FILTER_OPTIONS = [
    { id: "all", label: "All" },
    { id: "todo", label: "To do" },
    { id: "completed", label: "Completed" },
];

const isPersonalTask = (task) =>
    !task?.visibility || task.visibility === "personal";

const Card = () => {
    const token = localStorage.getItem("token");
    const outletContext = useOutletContext() || {};
    const {
        workspaces = [],
        workspacesLoading = false,
        refreshWorkspaces,
    } = outletContext;

    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(() => Boolean(token));
    const [error, setError] = useState(() =>
        token ? "" : "You are not logged in."
    );
    const [statusMessage, setStatusMessage] = useState("");
    const [activeFilter, setActiveFilter] = useState("all");
    const [isPopupOpen, setIsPopupOpen] = useState(false);
    const [editingTask, setEditingTask] = useState(null);
    const [isSaving, setIsSaving] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [saveError, setSaveError] = useState("");
    const [deletingTaskId, setDeletingTaskId] = useState(null);
    const [analysingTask, setAnalysingTask] = useState(null);

    useEffect(() => {
        if (!token) {
            return;
        }

        taskApi
            .getTasks()
            .then((tasks) => {
                const list = Array.isArray(tasks) ? tasks : [];
                setData(list.filter(isPersonalTask));
                setError("");
            })
            .catch((err) => {
                console.error("Failed to load tasks:", err);

                if (err.response?.status === 401) {
                    setError("Authentication failed. Please log in again.");
                } else {
                    setError("Failed to load tasks from the backend.");
                }
            })
            .finally(() => {
                setLoading(false);
            });
    }, [token]);

    const handleOpenAddPopup = () => {
        setEditingTask(null);
        setSaveError("");
        setUploadProgress(0);
        setIsPopupOpen(true);
    };

    const handleOpenEditPopup = (task) => {
        setEditingTask(task);
        setSaveError("");
        setUploadProgress(0);
        setIsPopupOpen(true);
    };

    const handleClosePopup = () => {
        if (isSaving) return;
        setSaveError("");
        setUploadProgress(0);
        setEditingTask(null);
        setIsPopupOpen(false);
    };

    const handleSaveTask = ({
        title,
        description,
        owner,
        status,
        visibility = "personal",
        workspaceId,
        files = [],
        removeAttachmentIds = [],
    }) => {
        if (visibility === "collaborate" && !workspaceId) {
            setSaveError("Please select a workspace for collaborative tasks.");
            return;
        }

        setIsSaving(true);
        setSaveError("");
        setStatusMessage("");
        setUploadProgress(0);

        const payload = {
            title,
            description,
            owner,
            status,
            visibility,
            ...(visibility === "collaborate" ? { workspaceId } : {}),
        };

        if (editingTask) {
            const taskId = editingTask._id ?? editingTask.id;
            taskApi
                .updateTask(taskId, payload, {
                    files,
                    removeAttachmentIds,
                    onUploadProgress: setUploadProgress,
                })
                .then((result) => {
                    const updatedTask = result?.updatedtask ?? result;
                    if (isPersonalTask(updatedTask)) {
                        setData((prev) =>
                            prev.map((task) =>
                                (task._id ?? task.id) === taskId
                                    ? updatedTask
                                    : task
                            )
                        );
                    } else {
                        setData((prev) =>
                            prev.filter(
                                (task) => (task._id ?? task.id) !== taskId
                            )
                        );
                        refreshWorkspaces?.();
                        setStatusMessage(
                            "Task moved to collaborative workspace."
                        );
                    }
                    setEditingTask(null);
                    setIsPopupOpen(false);
                    setError("");
                })
                .catch((err) => {
                    console.error("Failed to update task:", err);

                    if (err.response?.status === 401) {
                        setSaveError(
                            "Authentication failed. Please log in again."
                        );
                    } else {
                        setSaveError(
                            err.response?.data?.message ||
                                "Failed to update task."
                        );
                    }
                })
                .finally(() => {
                    setIsSaving(false);
                    setUploadProgress(0);
                });
            return;
        }

        taskApi
            .createTask(payload, {
                files,
                onUploadProgress: setUploadProgress,
            })
            .then((result) => {
                const createdTask = result?.task ?? result;

                if (isPersonalTask(createdTask)) {
                    setData((prev) => [...prev, createdTask]);
                    setStatusMessage("Personal task created successfully.");
                } else {
                    refreshWorkspaces?.();
                    setStatusMessage(
                        "Collaborative task created in the selected workspace."
                    );
                }

                setIsPopupOpen(false);
                setError("");
            })
            .catch((err) => {
                console.error("Failed to add task:", err);

                if (err.response?.status === 401) {
                    setSaveError("Authentication failed. Please log in again.");
                } else {
                    setSaveError(
                        err.response?.data?.message || "Failed to add task."
                    );
                }
            })
            .finally(() => {
                setIsSaving(false);
                setUploadProgress(0);
            });
    };

    const handleStatusChange = (id, newStatus) => {
        taskApi
            .updateTask(id, { status: newStatus })
            .then((updatedTask) => {
                setData((prev) =>
                    prev.map((task) =>
                        (task._id ?? task.id) === id ? updatedTask : task
                    )
                );

                setError("");
            })
            .catch((err) => {
                console.error("Failed to update task:", err);

                if (err.response?.status === 401) {
                    setError("Authentication failed. Please log in again.");
                } else {
                    setError(
                        err.response?.data?.message ||
                            "Failed to update task status."
                    );
                }
            });
    };

    const handleDeleteTask = (task) => {
        const taskId = task._id ?? task.id;
        if (!window.confirm(`Delete "${task.title}"?`)) {
            return;
        }

        setDeletingTaskId(taskId);
        taskApi
            .deleteTask(taskId)
            .then(() => {
                setData((prev) =>
                    prev.filter((item) => (item._id ?? item.id) !== taskId)
                );
                setError("");
            })
            .catch((err) => {
                console.error("Failed to delete task:", err);

                if (err.response?.status === 401) {
                    setError("Authentication failed. Please log in again.");
                } else {
                    setError(
                        err.response?.data?.message || "Failed to delete task."
                    );
                }
            })
            .finally(() => {
                setDeletingTaskId(null);
            });
    };

    const filteredTasks = data.filter((task) => {
        if (activeFilter === "all") return true;

        const normalized = normalizeTaskStatus(task.status);

        return activeFilter === "completed"
            ? normalized === "Complete"
            : normalized === "To do";
    });

    return (
        <section className="tasks-container">
            <div className="tasks-header">
                <div>
                    <h1>Personal Tasks</h1>
                    <p className="tasks-subtitle">
                        Tasks visible only to you
                    </p>
                </div>

                <button
                    type="button"
                    className="add-task-btn"
                    onClick={handleOpenAddPopup}
                >
                    + Add Task
                </button>
            </div>

            <div
                className="task-filters"
                role="group"
                aria-label="Task filters"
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

            {isPopupOpen && (
                <AddTaskPopup
                    key={editingTask?._id ?? editingTask?.id ?? "new-task"}
                    onClose={handleClosePopup}
                    onSave={handleSaveTask}
                    owners={OWNERS}
                    workspaces={workspaces}
                    workspacesLoading={workspacesLoading}
                    onFetchWorkspaces={refreshWorkspaces}
                    defaultVisibility="personal"
                    isSaving={isSaving}
                    uploadProgress={uploadProgress}
                    errorMessage={saveError}
                    initialTask={editingTask}
                />
            )}

            {analysingTask && (
                <AiAnalysePopup
                    key={analysingTask._id ?? analysingTask.id}
                    task={analysingTask}
                    onClose={() => setAnalysingTask(null)}
                />
            )}

            {statusMessage && (
                <p className="task-success" role="status">
                    {statusMessage}
                </p>
            )}

            {loading && <p className="task-message">Loading tasks...</p>}

            {error && <p className="task-error">{error}</p>}

            {!loading && !error && filteredTasks.length === 0 && (
                <p className="task-message">
                    {data.length === 0
                        ? "No personal tasks yet. Create your first task."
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
                            canModify
                            isDeleting={deletingTaskId === taskId}
                            onStatusChange={handleStatusChange}
                            onEdit={handleOpenEditPopup}
                            onDelete={handleDeleteTask}
                            onAnalyse={setAnalysingTask}
                        />
                    );
                })}
            </div>
        </section>
    );
};

export default Card;

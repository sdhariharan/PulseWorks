import { useEffect, useRef, useState } from "react";
import {
    ALLOWED_ATTACHMENT_ACCEPT,
    MAX_ATTACHMENTS_PER_TASK,
    MAX_FILE_SIZE_MB,
    formatFileSize,
    validateAttachmentFile,
} from "../utils/attachments";
import "../styles/AddTaskPopup.css";

const DEFAULT_STATUS = "To do";

const getStoredUserName = () => {
    try {
        const raw = localStorage.getItem("user");
        const parsed = raw ? JSON.parse(raw) : null;
        return parsed?.name?.trim() || "";
    } catch {
        return "";
    }
};

/**
 * Modal popup for creating or editing a task with visibility, workspace selection, and optional file attachments.
 */
const AddTaskPopup = ({
    onClose,
    onSave,
    owners = [],
    workspaces = [],
    workspacesLoading = false,
    onFetchWorkspaces,
    defaultVisibility = "personal",
    defaultWorkspaceId = "",
    lockScope = false,
    isSaving = false,
    uploadProgress = 0,
    errorMessage = "",
    initialTask = null,
}) => {
    const isEditMode = Boolean(initialTask);
    const storedUserName = getStoredUserName();
    const ownerOptions = Array.from(
        new Set(
            [
                ...(storedUserName ? [storedUserName] : []),
                ...owners,
                ...(initialTask?.owner ? [initialTask.owner] : []),
            ].filter(Boolean)
        )
    );

    const [title, setTitle] = useState(initialTask?.title ?? "");
    const [description, setDescription] = useState(
        initialTask?.description ?? ""
    );
    const [owner, setOwner] = useState(
        initialTask?.owner ?? ownerOptions[0] ?? ""
    );
    const [status, setStatus] = useState(
        initialTask?.status ?? DEFAULT_STATUS
    );
    const [visibility, setVisibility] = useState(
        initialTask?.visibility ?? defaultVisibility
    );
    const [workspaceId, setWorkspaceId] = useState(
        initialTask?.workspaceId
            ? String(initialTask.workspaceId)
            : String(defaultWorkspaceId || "")
    );
    const [scopeError, setScopeError] = useState("");
    const [selectedFiles, setSelectedFiles] = useState([]);
    const [removedAttachmentIds, setRemovedAttachmentIds] = useState([]);
    const [attachmentError, setAttachmentError] = useState("");
    const fileInputRef = useRef(null);

    const existingAttachments = initialTask?.attachments || [];
    const activeExistingCount = existingAttachments.filter(
        (att) => !removedAttachmentIds.includes(String(att._id))
    ).length;
    const totalAttachmentCount = activeExistingCount + selectedFiles.length;

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === "Escape" && !isSaving) {
                onClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isSaving, onClose]);

    const handleFileSelect = (e) => {
        const incomingFiles = Array.from(e.target.files || []);
        e.target.value = "";

        if (incomingFiles.length === 0) return;

        const nextFiles = [...selectedFiles];
        const validationErrors = [];

        for (const file of incomingFiles) {
            const validation = validateAttachmentFile(file);
            if (!validation.valid) {
                validationErrors.push(validation.error);
                continue;
            }

            const alreadySelected = nextFiles.some(
                (existing) =>
                    existing.name === file.name &&
                    existing.size === file.size &&
                    existing.lastModified === file.lastModified
            );
            if (alreadySelected) {
                continue;
            }

            if (activeExistingCount + nextFiles.length >= MAX_ATTACHMENTS_PER_TASK) {
                validationErrors.push(
                    `You can attach up to ${MAX_ATTACHMENTS_PER_TASK} files per task.`
                );
                break;
            }

            nextFiles.push(file);
        }

        setSelectedFiles(nextFiles);
        setAttachmentError(validationErrors.join(" "));
    };

    const handleRemoveSelectedFile = (targetIndex) => {
        if (isSaving) return;
        setSelectedFiles((prev) =>
            prev.filter((_, index) => index !== targetIndex)
        );
        setAttachmentError("");
    };

    const handleToggleRemoveExisting = (attachmentId) => {
        if (isSaving) return;
        const idStr = String(attachmentId);
        setRemovedAttachmentIds((prev) => {
            if (prev.includes(idStr)) {
                if (activeExistingCount + selectedFiles.length >= MAX_ATTACHMENTS_PER_TASK) {
                    setAttachmentError(
                        `You can attach up to ${MAX_ATTACHMENTS_PER_TASK} files per task.`
                    );
                    return prev;
                }
                setAttachmentError("");
                return prev.filter((id) => id !== idStr);
            }
            setAttachmentError("");
            return [...prev, idStr];
        });
    };

    const handleVisibilityChange = (nextVisibility) => {
        setVisibility(nextVisibility);
        setScopeError("");

        if (nextVisibility === "personal") {
            setWorkspaceId("");
            return;
        }

        if (workspaces.length === 0 && onFetchWorkspaces) {
            onFetchWorkspaces();
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!title.trim() || isSaving) return;

        if (visibility === "collaborate" && !workspaceId) {
            setScopeError("Please select a workspace for collaborative tasks.");
            return;
        }

        setScopeError("");

        const savePayload = {
            title: title.trim(),
            description: description.trim(),
            owner,
            status,
            visibility,
            files: selectedFiles,
            removeAttachmentIds: removedAttachmentIds,
        };

        if (visibility === "collaborate") {
            savePayload.workspaceId = workspaceId;
        }

        onSave(savePayload);
    };

    const isUploadingFiles = isSaving && selectedFiles.length > 0;

    return (
        <div
            className="popup-overlay"
            role="presentation"
            onClick={() => {
                if (!isSaving) onClose();
            }}
        >
            <div
                className="popup-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="add-task-popup-title"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="popup-header">
                    <h2 id="add-task-popup-title">
                        {isEditMode ? "Edit Task" : "Add Task"}
                    </h2>
                </div>

                <form className="popup-form" onSubmit={handleSubmit}>
                    <label className="popup-field">
                        <span>Title</span>
                        <input
                            type="text"
                            placeholder="Enter task title"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            disabled={isSaving}
                            autoFocus
                            required
                        />
                    </label>

                    <label className="popup-field">
                        <span>Description</span>
                        <textarea
                            rows={3}
                            placeholder="Enter task description"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            disabled={isSaving}
                        />
                    </label>

                    <div className="popup-row">
                        <label className="popup-field">
                            <span>Owner</span>
                            <select
                                value={owner}
                                onChange={(e) => setOwner(e.target.value)}
                                disabled={isSaving}
                            >
                                {ownerOptions.map((name) => (
                                    <option key={name} value={name}>
                                        {name}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="popup-field">
                            <span>Status</span>
                            <select
                                value={status}
                                onChange={(e) => setStatus(e.target.value)}
                                disabled={isSaving}
                            >
                                <option value="To do">To do</option>
                                <option value="Complete">Complete</option>
                            </select>
                        </label>
                    </div>

                    <div className="popup-row">
                        <label className="popup-field">
                            <span>Visibility</span>
                            <select
                                value={visibility}
                                onChange={(e) =>
                                    handleVisibilityChange(e.target.value)
                                }
                                disabled={isSaving || lockScope}
                            >
                                <option value="personal">Personal</option>
                                <option value="collaborate">Collaborate</option>
                            </select>
                        </label>

                        {visibility === "collaborate" && (
                            <label className="popup-field">
                                <span>Workspace</span>
                                <select
                                    value={workspaceId}
                                    onChange={(e) => {
                                        setWorkspaceId(e.target.value);
                                        setScopeError("");
                                    }}
                                    disabled={
                                        isSaving ||
                                        lockScope ||
                                        workspacesLoading
                                    }
                                    required
                                >
                                    <option value="">
                                        {workspacesLoading
                                            ? "Loading workspaces..."
                                            : workspaces.length === 0
                                              ? "No workspaces available"
                                              : "Select a workspace"}
                                    </option>
                                    {workspaces.map((ws) => {
                                        const wsId = String(ws._id ?? ws.id);
                                        return (
                                            <option key={wsId} value={wsId}>
                                                {ws.name} ({ws.role})
                                            </option>
                                        );
                                    })}
                                </select>
                            </label>
                        )}
                    </div>

                    {scopeError && (
                        <p className="popup-error" role="alert">
                            {scopeError}
                        </p>
                    )}

                    <div className="popup-field">
                        <span>Attachment</span>
                        <div className="popup-attachment-picker">
                            <input
                                ref={fileInputRef}
                                type="file"
                                className="popup-file-input-hidden"
                                accept={ALLOWED_ATTACHMENT_ACCEPT}
                                multiple
                                onChange={handleFileSelect}
                                disabled={
                                    isSaving ||
                                    totalAttachmentCount >= MAX_ATTACHMENTS_PER_TASK
                                }
                            />
                            <button
                                type="button"
                                className="popup-file-btn"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={
                                    isSaving ||
                                    totalAttachmentCount >= MAX_ATTACHMENTS_PER_TASK
                                }
                            >
                                Select file
                            </button>
                            <span className="popup-file-hint">
                                PDF, Office docs, TXT, CSV, or images (max{" "}
                                {MAX_FILE_SIZE_MB} MB, up to{" "}
                                {MAX_ATTACHMENTS_PER_TASK} files)
                            </span>
                        </div>

                        {existingAttachments.length > 0 && (
                            <ul className="popup-file-list">
                                {existingAttachments.map((att) => {
                                    const idStr = String(att._id);
                                    const isMarkedRemoved =
                                        removedAttachmentIds.includes(idStr);

                                    return (
                                        <li
                                            key={idStr}
                                            className={`popup-file-item ${
                                                isMarkedRemoved
                                                    ? "is-removed"
                                                    : ""
                                            }`}
                                        >
                                            <div className="popup-file-info">
                                                <span
                                                    className="popup-file-name"
                                                    title={att.originalName}
                                                >
                                                    📎 {att.originalName}
                                                </span>
                                                <span className="popup-file-size">
                                                    {formatFileSize(att.size)}
                                                </span>
                                            </div>
                                            <button
                                                type="button"
                                                className="popup-file-remove"
                                                onClick={() =>
                                                    handleToggleRemoveExisting(
                                                        idStr
                                                    )
                                                }
                                                disabled={isSaving}
                                            >
                                                {isMarkedRemoved
                                                    ? "Undo"
                                                    : "Remove"}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}

                        {selectedFiles.length > 0 && (
                            <ul className="popup-file-list">
                                {selectedFiles.map((file, index) => (
                                    <li
                                        key={`${file.name}-${file.size}-${file.lastModified}`}
                                        className="popup-file-item"
                                    >
                                        <div className="popup-file-info">
                                            <span
                                                className="popup-file-name"
                                                title={file.name}
                                            >
                                                📎 {file.name}
                                            </span>
                                            <span className="popup-file-size">
                                                {formatFileSize(file.size)}
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            className="popup-file-remove"
                                            onClick={() =>
                                                handleRemoveSelectedFile(index)
                                            }
                                            disabled={isSaving}
                                        >
                                            Remove
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}

                        {attachmentError && (
                            <p className="popup-error" role="alert">
                                {attachmentError}
                            </p>
                        )}
                    </div>

                    {isUploadingFiles && (
                        <div className="popup-upload-status" aria-live="polite">
                            <div className="popup-upload-status-row">
                                <span>
                                    {uploadProgress < 100
                                        ? "Uploading attachment(s)..."
                                        : "Finalizing task..."}
                                </span>
                                <span>{uploadProgress}%</span>
                            </div>
                            <div className="popup-upload-bar">
                                <div
                                    className="popup-upload-bar-fill"
                                    style={{ width: `${uploadProgress}%` }}
                                />
                            </div>
                        </div>
                    )}

                    {errorMessage && (
                        <p className="popup-error" role="alert">
                            {errorMessage}
                        </p>
                    )}

                    <div className="popup-actions">
                        <button
                            type="button"
                            className="popup-btn popup-btn-cancel"
                            onClick={onClose}
                            disabled={isSaving}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="popup-btn popup-btn-save"
                            disabled={
                                isSaving ||
                                !title.trim() ||
                                (visibility === "collaborate" && !workspaceId)
                            }
                        >
                            {isSaving
                                ? isUploadingFiles
                                    ? "Uploading..."
                                    : "Saving..."
                                : isEditMode
                                  ? "Update"
                                  : "Save"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default AddTaskPopup;

import {
    downloadAttachment,
    formatFileSize,
    getAttachmentBadge,
    isImageAttachment,
} from "../utils/attachments";
import { normalizeTaskStatus } from "../utils/tasks";

/**
 * Reusable task card displaying title, status, description, attachments, and permitted actions.
 */
const TaskCardItem = ({
    task,
    canModify = true,
    isDeleting = false,
    onStatusChange,
    onEdit,
    onDelete,
    onAnalyse,
}) => {
    const taskId = task._id ?? task.id;
    const normalizedStatus = normalizeTaskStatus(task.status);
    const attachments = Array.isArray(task.attachments)
        ? task.attachments
        : [];

    return (
        <article className="task-card">
            <div className="task-card-header">
                <h2>{task.title}</h2>

                {canModify ? (
                    <select
                        className="task-status-select"
                        value={normalizedStatus}
                        onChange={(e) =>
                            onStatusChange?.(taskId, e.target.value)
                        }
                        disabled={isDeleting}
                    >
                        <option value="To do">To do</option>
                        <option value="Complete">Complete</option>
                    </select>
                ) : (
                    <span className="task-status">{normalizedStatus}</span>
                )}
            </div>

            <p>{task.description ?? task.Description}</p>

            {attachments.length > 0 && (
                <div className="task-attachments">
                    <span className="task-attachments-label">
                        Attachments ({attachments.length})
                    </span>
                    <ul className="task-attachments-list">
                        {attachments.map((att) => {
                            const attKey = att._id || att.publicId;
                            const isImage = isImageAttachment(att);

                            return (
                                <li
                                    key={attKey}
                                    className="task-attachment-item"
                                >
                                    <div className="task-attachment-main">
                                        {isImage ? (
                                            <a
                                                href={att.secureUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="task-attachment-thumb-link"
                                                title={`View ${att.originalName}`}
                                            >
                                                <img
                                                    src={att.secureUrl}
                                                    alt={att.originalName}
                                                    className="task-attachment-thumb"
                                                    loading="lazy"
                                                />
                                            </a>
                                        ) : (
                                            <span className="task-attachment-badge">
                                                {getAttachmentBadge(att)}
                                            </span>
                                        )}

                                        <div className="task-attachment-meta">
                                            <span
                                                className="task-attachment-name"
                                                title={att.originalName}
                                            >
                                                📎 {att.originalName}
                                            </span>
                                            {att.size > 0 && (
                                                <span className="task-attachment-size">
                                                    {formatFileSize(att.size)}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="task-attachment-actions">
                                        <a
                                            href={att.secureUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="task-attachment-action"
                                        >
                                            Open
                                        </a>
                                        <button
                                            type="button"
                                            className="task-attachment-action"
                                            onClick={() =>
                                                downloadAttachment(att)
                                            }
                                        >
                                            Download
                                        </button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            <div className="task-card-footer">
                <p className="task-meta">Owner: {task.owner}</p>

                <div className="task-card-actions">
                    <button
                        type="button"
                        className="task-card-action-btn task-card-ai-btn"
                        onClick={() => onAnalyse?.(task)}
                        disabled={isDeleting}
                    >
                        🤖 AI Analyse
                    </button>

                    {canModify && (
                        <>
                            <button
                                type="button"
                                className="task-card-action-btn"
                                onClick={() => onEdit?.(task)}
                                disabled={isDeleting}
                            >
                                Edit
                            </button>
                            <button
                                type="button"
                                className="task-card-action-btn task-card-delete-btn"
                                onClick={() => onDelete?.(task)}
                                disabled={isDeleting}
                            >
                                {isDeleting ? "Deleting..." : "Delete"}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </article>
    );
};

export default TaskCardItem;

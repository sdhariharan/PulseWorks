import { useEffect, useState } from "react";
import "../styles/AddTaskPopup.css";

/**
 * Modal popup for creating a new collaborative workspace.
 */
const CreateWorkspacePopup = ({
    onClose,
    onCreate,
    isSubmitting = false,
    errorMessage = "",
}) => {
    const [name, setName] = useState("");
    const [localError, setLocalError] = useState("");

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === "Escape" && !isSubmitting) {
                onClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isSubmitting, onClose]);

    const handleSubmit = (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        const trimmed = name.trim();
        if (!trimmed) {
            setLocalError("Workspace name is required.");
            return;
        }

        setLocalError("");
        onCreate(trimmed);
    };

    const displayError = localError || errorMessage;

    return (
        <div
            className="popup-overlay"
            role="presentation"
            onClick={() => {
                if (!isSubmitting) onClose();
            }}
        >
            <div
                className="popup-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="create-workspace-popup-title"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="popup-header">
                    <h2 id="create-workspace-popup-title">Create Workspace</h2>
                </div>

                <form className="popup-form" onSubmit={handleSubmit}>
                    <label className="popup-field">
                        <span>Workspace Name</span>
                        <input
                            type="text"
                            placeholder="e.g., Development Team"
                            value={name}
                            onChange={(e) => {
                                setName(e.target.value);
                                if (localError) setLocalError("");
                            }}
                            disabled={isSubmitting}
                            autoFocus
                            required
                        />
                    </label>

                    {displayError && (
                        <p className="popup-error" role="alert">
                            {displayError}
                        </p>
                    )}

                    <div className="popup-actions">
                        <button
                            type="button"
                            className="popup-btn popup-btn-cancel"
                            onClick={onClose}
                            disabled={isSubmitting}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="popup-btn popup-btn-save"
                            disabled={isSubmitting || !name.trim()}
                        >
                            {isSubmitting ? "Creating..." : "Create Workspace"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default CreateWorkspacePopup;

import { useEffect, useState } from "react";
import "../styles/AddTaskPopup.css";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Modal popup for workspace admins to add an existing registered user by email.
 */
const AddMemberPopup = ({
    workspaceName = "",
    onClose,
    onAddMember,
    isSubmitting = false,
    errorMessage = "",
}) => {
    const [email, setEmail] = useState("");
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

        const trimmed = email.trim().toLowerCase();
        if (!trimmed) {
            setLocalError("Email is required.");
            return;
        }

        if (!EMAIL_PATTERN.test(trimmed)) {
            setLocalError("Please enter a valid email address.");
            return;
        }

        setLocalError("");
        onAddMember(trimmed);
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
                aria-labelledby="add-member-popup-title"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="popup-header">
                    <h2 id="add-member-popup-title">
                        Add Member{workspaceName ? ` to ${workspaceName}` : ""}
                    </h2>
                </div>

                <form className="popup-form" onSubmit={handleSubmit} noValidate>
                    <label className="popup-field">
                        <span>Registered User Email</span>
                        <input
                            type="email"
                            placeholder="friend@example.com"
                            value={email}
                            onChange={(e) => {
                                setEmail(e.target.value);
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
                            disabled={isSubmitting || !email.trim()}
                        >
                            {isSubmitting ? "Adding..." : "Add Member"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default AddMemberPopup;

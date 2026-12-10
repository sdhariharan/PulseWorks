import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { analyseTask } from "../api";
import "../styles/AddTaskPopup.css";
import "../styles/AiAnalysePopup.css";

const getAiErrorMessage = (err) => {
    if (!err?.response) {
        return "Unable to reach the server. Please check your connection and try again.";
    }

    const { status, data } = err.response;

    if (status === 400) {
        return data?.message || "Invalid request. Please check the task description and prompt.";
    }
    if (status === 401) {
        return "Authentication failed. Please log in again.";
    }
    if (status === 404) {
        return "Task not found.";
    }
    if (status === 429) {
        return "Too many AI requests. Please wait a moment and try again.";
    }
    if (status >= 500) {
        return "Failed to analyse task. Please try again later.";
    }

    return "Failed to analyse task. Please try again.";
};

/**
 * Modal popup for running Gemini AI analysis on a single task with an optional custom prompt.
 */
const AiAnalysePopup = ({ task, onClose }) => {
    const [prompt, setPrompt] = useState("");
    const [isAnalysing, setIsAnalysing] = useState(false);
    const [aiResponse, setAiResponse] = useState(null);
    const [errorMessage, setErrorMessage] = useState("");
    const abortControllerRef = useRef(null);

    const handleClose = useCallback(() => {
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
        onClose();
    }, [onClose]);

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                handleClose();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [handleClose]);

    useEffect(() => {
        return () => {
            abortControllerRef.current?.abort();
        };
    }, []);

    const handleAnalyse = async (e) => {
        e.preventDefault();
        if (isAnalysing) return;

        const taskId = task?._id ?? task?.id;
        if (!taskId) {
            setErrorMessage("Invalid task selected.");
            return;
        }

        const controller = new AbortController();
        abortControllerRef.current = controller;

        setIsAnalysing(true);
        setErrorMessage("");

        try {
            const data = await analyseTask(taskId, prompt, {
                signal: controller.signal,
            });
            setAiResponse(data?.response ?? "");
        } catch (err) {
            if (axios.isCancel(err) || err?.name === "CanceledError") {
                return;
            }
            console.error("AI analysis failed:", err);
            setErrorMessage(getAiErrorMessage(err));
        } finally {
            if (abortControllerRef.current === controller) {
                abortControllerRef.current = null;
                setIsAnalysing(false);
            }
        }
    };

    const hasResponse = aiResponse !== null;

    return (
        <div
            className="popup-overlay"
            role="presentation"
            onClick={handleClose}
        >
            <div
                className="popup-dialog ai-popup-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="ai-analyse-popup-title"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="popup-header">
                    <h2 id="ai-analyse-popup-title">🤖 AI Task Analysis</h2>
                </div>

                <div className="ai-task-summary">
                    <span className="ai-section-label">Task:</span>
                    <p className="ai-task-title">{task?.title}</p>
                </div>

                {!hasResponse ? (
                    <form className="popup-form" onSubmit={handleAnalyse}>
                        <label className="popup-field">
                            <span>Optional prompt:</span>
                            <textarea
                                rows={3}
                                placeholder='e.g., "Summarize this task in 3 bullet points." (leave blank for default analysis)'
                                value={prompt}
                                onChange={(e) => setPrompt(e.target.value)}
                                disabled={isAnalysing}
                                autoFocus
                            />
                        </label>

                        {errorMessage && (
                            <p className="popup-error" role="alert">
                                {errorMessage}
                            </p>
                        )}

                        <div className="popup-actions">
                            <button
                                type="button"
                                className="popup-btn popup-btn-cancel"
                                onClick={handleClose}
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="popup-btn popup-btn-save"
                                disabled={isAnalysing}
                            >
                                {isAnalysing ? "Analysing..." : "Analyse"}
                            </button>
                        </div>
                    </form>
                ) : (
                    <div className="ai-response-container">
                        <span className="ai-section-label">AI Response:</span>
                        <div className="ai-response-box">{aiResponse}</div>

                        <div className="popup-actions">
                            <button
                                type="button"
                                className="popup-btn popup-btn-save"
                                onClick={handleClose}
                            >
                                Close
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AiAnalysePopup;

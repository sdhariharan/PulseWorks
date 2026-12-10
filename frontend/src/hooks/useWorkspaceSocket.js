import { useEffect, useRef, useState } from "react";
import {
    connectSocket,
    getSocket,
    getSocketState,
    getStoredToken,
    subscribeToSocketState,
} from "../services/socket";

const formatWorkspaceSocketError = (rawMessage = "") => {
    const normalized = String(rawMessage).toLowerCase();

    if (normalized.includes("not a member")) {
        return "You are not a member of this workspace.";
    }
    if (normalized.includes("invalid workspace")) {
        return "Invalid workspace ID.";
    }
    if (
        normalized.includes("not authenticated") ||
        normalized.includes("invalid or expired token")
    ) {
        return "Your session is invalid or has expired. Please log in again.";
    }

    return "Unable to join workspace for real-time updates.";
};

/**
 * Manages Socket.IO room membership and real-time task event subscriptions
 * for a single workspace without altering the global socket connection lifecycle.
 */
export const useWorkspaceSocket = (
    workspaceId,
    { onTaskCreated, onTaskUpdated, onTaskDeleted } = {}
) => {
    const [socketState, setSocketState] = useState(getSocketState);
    const [joinedWorkspaceId, setJoinedWorkspaceId] = useState(null);
    const [workspaceErrorState, setWorkspaceErrorState] = useState({
        workspaceId: null,
        message: "",
    });

    const callbacksRef = useRef({
        onTaskCreated,
        onTaskUpdated,
        onTaskDeleted,
    });

    useEffect(() => {
        callbacksRef.current = {
            onTaskCreated,
            onTaskUpdated,
            onTaskDeleted,
        };
    }, [onTaskCreated, onTaskUpdated, onTaskDeleted]);

    useEffect(() => {
        return subscribeToSocketState(setSocketState);
    }, []);

    useEffect(() => {
        if (!workspaceId) {
            return undefined;
        }

        const socket = getSocket();
        if (!socket.connected && !socket.active && getStoredToken()) {
            connectSocket();
        }

        let active = true;
        let didEmitJoin = false;

        const emitJoinWorkspace = () => {
            if (!active || !socket.connected) return;
            didEmitJoin = true;
            socket.emit("join_workspace", workspaceId);
        };

        const handleConnect = () => {
            if (!active) return;
            setJoinedWorkspaceId(null);
            setWorkspaceErrorState({ workspaceId: null, message: "" });
            emitJoinWorkspace();
        };

        const handleDisconnect = () => {
            if (!active) return;
            setJoinedWorkspaceId(null);
        };

        const handleWorkspaceJoined = (payload) => {
            if (!active) return;
            if (
                payload?.workspaceId &&
                String(payload.workspaceId) !== String(workspaceId)
            ) {
                return;
            }
            setJoinedWorkspaceId(workspaceId);
            setWorkspaceErrorState({ workspaceId: null, message: "" });
        };

        const handleWorkspaceLeft = (payload) => {
            if (!active) return;
            if (
                payload?.workspaceId &&
                String(payload.workspaceId) !== String(workspaceId)
            ) {
                return;
            }
            setJoinedWorkspaceId((prev) =>
                String(prev) === String(workspaceId) ? null : prev
            );
        };

        const handleWorkspaceError = (err) => {
            if (!active) return;
            setJoinedWorkspaceId((prev) =>
                String(prev) === String(workspaceId) ? null : prev
            );
            setWorkspaceErrorState({
                workspaceId,
                message: formatWorkspaceSocketError(err?.message),
            });
        };

        const handleTaskCreated = (payload) => {
            if (!active) return;
            callbacksRef.current.onTaskCreated?.(payload);
        };

        const handleTaskUpdated = (payload) => {
            if (!active) return;
            callbacksRef.current.onTaskUpdated?.(payload);
        };

        const handleTaskDeleted = (payload) => {
            if (!active) return;
            callbacksRef.current.onTaskDeleted?.(payload);
        };

        // Register all listeners before emitting join_workspace to avoid missed or duplicate events.
        socket.on("connect", handleConnect);
        socket.on("disconnect", handleDisconnect);
        socket.on("workspace_joined", handleWorkspaceJoined);
        socket.on("workspace_left", handleWorkspaceLeft);
        socket.on("workspace_error", handleWorkspaceError);
        socket.on("task_created", handleTaskCreated);
        socket.on("task_updated", handleTaskUpdated);
        socket.on("task_deleted", handleTaskDeleted);

        if (socket.connected) {
            emitJoinWorkspace();
        }

        return () => {
            active = false;
            socket.off("connect", handleConnect);
            socket.off("disconnect", handleDisconnect);
            socket.off("workspace_joined", handleWorkspaceJoined);
            socket.off("workspace_left", handleWorkspaceLeft);
            socket.off("workspace_error", handleWorkspaceError);
            socket.off("task_created", handleTaskCreated);
            socket.off("task_updated", handleTaskUpdated);
            socket.off("task_deleted", handleTaskDeleted);

            if (didEmitJoin && socket.connected) {
                socket.emit("leave_workspace", workspaceId);
            }
        };
    }, [workspaceId]);

    const isJoined = Boolean(
        workspaceId &&
            socketState.isConnected &&
            String(joinedWorkspaceId) === String(workspaceId)
    );
    const workspaceError =
        workspaceId &&
        String(workspaceErrorState.workspaceId) === String(workspaceId)
            ? workspaceErrorState.message
            : "";

    return {
        isConnected: socketState.isConnected,
        connectionStatus: socketState.status,
        connectionError: socketState.error,
        isJoined,
        workspaceError,
    };
};

export default useWorkspaceSocket;

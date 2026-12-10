import { io } from "socket.io-client";

const normalizeSocketUrl = (socketUrl, apiUrl) => {
    const trimmedSocket = socketUrl?.trim().replace(/\/+$/, "");
    if (trimmedSocket) {
        return trimmedSocket;
    }

    const trimmedApi = apiUrl?.trim().replace(/\/+$/, "");
    if (trimmedApi) {
        return trimmedApi.replace(/\/api$/, "");
    }

    return "http://localhost:3000";
};

export const SOCKET_URL = normalizeSocketUrl(
    import.meta.env.VITE_SOCKET_URL,
    import.meta.env.VITE_API_URL
);
const TOKEN_STORAGE_KEY = "token";

export const getStoredToken = () => {
    try {
        const token = localStorage.getItem(TOKEN_STORAGE_KEY);
        return token && token.trim() ? token : null;
    } catch {
        return null;
    }
};

const isAuthErrorMessage = (message = "") => {
    const normalized = String(message).toLowerCase();
    return (
        normalized.includes("invalid or expired token") ||
        normalized.includes("not authenticated") ||
        normalized.includes("jwt")
    );
};

export const formatSocketConnectionError = (err) => {
    const rawMessage =
        typeof err === "string" ? err : err?.message || "";

    if (isAuthErrorMessage(rawMessage)) {
        return "Your session is invalid or has expired. Please log in again.";
    }

    if (rawMessage.toLowerCase().includes("timeout")) {
        return "Real-time connection timed out. Retrying...";
    }

    return "Real-time server is currently unavailable.";
};

const socket = io(SOCKET_URL, {
    autoConnect: false,
    auth: {
        token: getStoredToken(),
    },
});

let activeToken = getStoredToken();
let socketState = {
    status: "disconnected",
    isConnected: false,
    error: "",
};

const stateListeners = new Set();

const notifyStateListeners = () => {
    stateListeners.forEach((listener) => {
        listener(socketState);
    });
};

const setSocketState = (nextPartial) => {
    const nextState = {
        ...socketState,
        ...nextPartial,
    };

    if (
        nextState.status === socketState.status &&
        nextState.isConnected === socketState.isConnected &&
        nextState.error === socketState.error
    ) {
        return;
    }

    socketState = nextState;
    notifyStateListeners();
};

socket.on("connect", () => {
    setSocketState({
        status: "connected",
        isConnected: true,
        error: "",
    });
});

socket.on("disconnect", (reason) => {
    if (reason === "io client disconnect") {
        setSocketState({
            status: "disconnected",
            isConnected: false,
            error: "",
        });
        return;
    }

    if (reason === "io server disconnect") {
        setSocketState({
            status: "disconnected",
            isConnected: false,
            error: "Disconnected from real-time updates.",
        });
        return;
    }

    setSocketState({
        status: "reconnecting",
        isConnected: false,
        error: "Connection lost. Reconnecting...",
    });
});

socket.on("connect_error", (err) => {
    const message = formatSocketConnectionError(err);

    if (isAuthErrorMessage(err?.message)) {
        // Avoid endless retry loops when the stored JWT is invalid or expired.
        socket.disconnect();
        setSocketState({
            status: "error",
            isConnected: false,
            error: message,
        });
        return;
    }

    setSocketState({
        status: socket.active ? "reconnecting" : "error",
        isConnected: false,
        error: message,
    });
});

socket.io.on("reconnect_attempt", () => {
    const latestToken = getStoredToken();
    if (!latestToken) {
        disconnectSocket();
        return;
    }

    activeToken = latestToken;
    socket.auth = { token: latestToken };

    setSocketState({
        status: "reconnecting",
        isConnected: false,
        error: "Reconnecting to real-time updates...",
    });
});

socket.io.on("reconnect_failed", () => {
    setSocketState({
        status: "error",
        isConnected: false,
        error: "Unable to connect to real-time updates.",
    });
});

export const connectSocket = (tokenOverride) => {
    const token = tokenOverride ?? getStoredToken();

    if (!token) {
        disconnectSocket();
        return null;
    }

    const tokenChanged = activeToken !== token;
    activeToken = token;
    socket.auth = { token };

    if (socket.connected) {
        if (tokenChanged) {
            socket.disconnect();
            setSocketState({
                status: "connecting",
                isConnected: false,
                error: "",
            });
            socket.connect();
        }
        return socket;
    }

    if (socket.active && tokenChanged) {
        socket.disconnect();
    }

    if (!socket.active) {
        setSocketState({
            status: "connecting",
            isConnected: false,
            error: "",
        });
        socket.connect();
    }

    return socket;
};

export const disconnectSocket = () => {
    activeToken = null;
    socket.auth = { token: null };

    if (socket.connected || socket.active) {
        socket.disconnect();
    }

    setSocketState({
        status: "disconnected",
        isConnected: false,
        error: "",
    });
};

export const syncSocketAuth = (tokenOverride) => {
    const token = tokenOverride ?? getStoredToken();
    if (token) {
        return connectSocket(token);
    }
    disconnectSocket();
    return null;
};

export const getSocket = () => socket;

export const getSocketState = () => socketState;

export const subscribeToSocketState = (listener) => {
    if (typeof listener !== "function") {
        return () => {};
    }
    stateListeners.add(listener);
    listener(socketState);
    return () => {
        stateListeners.delete(listener);
    };
};

export default socket;

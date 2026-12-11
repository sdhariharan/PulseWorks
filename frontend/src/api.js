import axios from "axios";

const normalizeApiBaseUrl = (value) => {
    const trimmed = value?.trim().replace(/\/+$/, "");
    if (!trimmed) {
        return "http://localhost:3000/api";
    }
    return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
};

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_URL);
export const AUTH_API_URL = `${API_BASE_URL}/auth`;
export const TASK_API_URL = `${API_BASE_URL}/task`;
export const AI_API_URL = `${API_BASE_URL}/ai`;
export const WORKSPACE_API_URL = `${API_BASE_URL}/workspace`;
export const USERS_API_URL = `${API_BASE_URL}/users`;

const apiClient = axios.create({
    baseURL: API_BASE_URL,
});

apiClient.interceptors.request.use((config) => {
    const token = localStorage.getItem("token");
    if (token) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

const buildTaskFormData = (
    payload,
    files = [],
    removeAttachmentIds = []
) => {
    const formData = new FormData();

    Object.entries(payload).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
            formData.append(key, String(value));
        }
    });

    if (removeAttachmentIds.length > 0) {
        formData.append(
            "removeAttachmentIds",
            JSON.stringify(removeAttachmentIds)
        );
    }

    files.forEach((file) => {
        formData.append("attachments", file);
    });

    return formData;
};

const buildUploadProgressHandler = (onUploadProgress) => {
    if (!onUploadProgress) return undefined;

    return (event) => {
        if (!event.total) return;
        const percent = Math.min(
            100,
            Math.round((event.loaded * 100) / event.total)
        );
        onUploadProgress(percent);
    };
};

export const taskApi = {
    getTasks: () => apiClient.get("/task").then((res) => res.data),

    createTask: (payload, { files = [], onUploadProgress } = {}) => {
        const hasFiles = files.length > 0;
        const body = hasFiles ? buildTaskFormData(payload, files) : payload;
        const config = {
            onUploadProgress: hasFiles
                ? buildUploadProgressHandler(onUploadProgress)
                : undefined,
        };

        return apiClient
            .post("/task", body, config)
            .then((res) => res.data?.task ?? res.data);
    },

    updateTask: (
        id,
        payload,
        { files = [], removeAttachmentIds = [], onUploadProgress } = {}
    ) => {
        const hasFiles = files.length > 0;
        const body = hasFiles
            ? buildTaskFormData(payload, files, removeAttachmentIds)
            : {
                  ...payload,
                  ...(removeAttachmentIds.length > 0
                      ? { removeAttachmentIds }
                      : {}),
              };

        const config = {
            onUploadProgress: hasFiles
                ? buildUploadProgressHandler(onUploadProgress)
                : undefined,
        };

        return apiClient
            .put(`/task/${id}`, body, config)
            .then((res) => res.data?.updatedtask ?? res.data);
    },

    deleteTask: (id) =>
        apiClient.delete(`/task/${id}`).then((res) => res.data),

    analyseTask: (taskId, prompt = "", { signal } = {}) => {
        const trimmedPrompt = typeof prompt === "string" ? prompt.trim() : "";
        const body = trimmedPrompt ? { prompt: trimmedPrompt } : {};

        return apiClient
            .post(
                `/ai/analyse/${taskId}`,
                body,
                signal ? { signal } : undefined
            )
            .then((res) => res.data);
    },
};

export const workspaceApi = {
    getWorkspaces: () =>
        apiClient
            .get("/workspace")
            .then((res) => res.data?.workspaces ?? res.data ?? []),

    createWorkspace: (payload) =>
        apiClient.post("/workspace", payload).then((res) => res.data),

    getWorkspaceMembers: (workspaceId) =>
        apiClient
            .get(`/workspace/${workspaceId}/members`)
            .then((res) => res.data),

    addWorkspaceMember: (workspaceId, payload) =>
        apiClient
            .post(`/workspace/${workspaceId}`, payload)
            .then((res) => res.data),
};

export const userApi = {
    getUsers: (search = "") => {
        const trimmed = typeof search === "string" ? search.trim() : "";
        return apiClient
            .get("/users", trimmed ? { params: { search: trimmed } } : undefined)
            .then((res) => res.data?.users ?? res.data ?? []);
    },
};

export const fetchTasks = taskApi.getTasks;
export const createTask = taskApi.createTask;
export const updateTask = taskApi.updateTask;
export const deleteTask = taskApi.deleteTask;
export const analyseTask = taskApi.analyseTask;

export default apiClient;

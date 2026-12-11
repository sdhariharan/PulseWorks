const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

const AVATAR_PALETTE = [
    { bg: "rgba(170, 59, 255, 0.16)", fg: "#9333ea" },
    { bg: "rgba(59, 130, 246, 0.16)", fg: "#2563eb" },
    { bg: "rgba(16, 185, 129, 0.16)", fg: "#059669" },
    { bg: "rgba(245, 158, 11, 0.18)", fg: "#d97706" },
    { bg: "rgba(236, 72, 153, 0.16)", fg: "#db2777" },
    { bg: "rgba(99, 102, 241, 0.16)", fg: "#4f46e5" },
];

export const isObjectIdString = (value) =>
    typeof value === "string" && OBJECT_ID_PATTERN.test(value.trim());

export const getUserId = (user) => {
    const raw = user?._id ?? user?.userId ?? user?.id ?? null;
    return raw ? String(raw) : null;
};

export const getCurrentStoredUser = () => {
    try {
        const raw = localStorage.getItem("user");
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

export const normalizeUserOption = (raw) => {
    if (!raw) return null;

    const id = getUserId(raw);
    const email = typeof raw.email === "string" ? raw.email.trim() : "";
    const rawName = typeof raw.name === "string" ? raw.name.trim() : "";
    const name = rawName || email || (raw.isMissing ? "Unknown User" : "");

    return {
        _id: id,
        name,
        email,
        role: raw.role || "member",
        avatar: typeof raw.avatar === "string" ? raw.avatar.trim() : "",
        isMissing: Boolean(raw.isMissing),
    };
};

export const getUserInitials = (name = "", email = "") => {
    const cleanName = typeof name === "string" ? name.trim() : "";
    if (cleanName && cleanName !== "Unknown User") {
        const parts = cleanName.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
            return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
        }
        return cleanName.slice(0, 2).toUpperCase();
    }

    const cleanEmail = typeof email === "string" ? email.trim() : "";
    if (cleanEmail) {
        return cleanEmail.slice(0, 2).toUpperCase();
    }

    return "?";
};

export const getAvatarTone = (seed = "", isMissing = false) => {
    if (isMissing) {
        return {
            bg: "rgba(107, 114, 128, 0.16)",
            fg: "#6b7280",
        };
    }

    const text = String(seed || "user");
    let hash = 0;
    for (let i = 0; i < text.length; i += 1) {
        hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    }

    return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
};

/**
 * Resolve a task's owner to a display-safe user object using backend ownerUser
 * enrichment and loaded user options, never exposing raw database IDs.
 */
export const resolveTaskOwner = (task, users = []) => {
    const normalizedUsers = (Array.isArray(users) ? users : [])
        .map(normalizeUserOption)
        .filter(Boolean);

    const findById = (id) =>
        id
            ? normalizedUsers.find((u) => u._id && u._id === String(id)) || null
            : null;

    if (task?.ownerUser) {
        const enriched = normalizeUserOption(task.ownerUser);
        if (enriched && !enriched.isMissing) {
            return enriched;
        }
        if (enriched?._id) {
            const matched = findById(enriched._id);
            if (matched && !matched.isMissing) {
                return matched;
            }
        }
        if (enriched) {
            return enriched;
        }
    }

    if (task?.ownerId) {
        const matched = findById(task.ownerId);
        if (matched) return matched;

        const rawOwner = typeof task.owner === "string" ? task.owner.trim() : "";
        return {
            _id: String(task.ownerId),
            name: isObjectIdString(rawOwner)
                ? "Unknown User"
                : rawOwner || "Unknown User",
            email: "",
            avatar: "",
            isMissing: true,
        };
    }

    const ownerStr = typeof task?.owner === "string" ? task.owner.trim() : "";

    if (isObjectIdString(ownerStr)) {
        const matched = findById(ownerStr);
        if (matched) return matched;

        return {
            _id: ownerStr,
            name: "Unknown User",
            email: "",
            avatar: "",
            isMissing: true,
        };
    }

    if (ownerStr.includes("@")) {
        const lower = ownerStr.toLowerCase();
        const matched = normalizedUsers.find(
            (u) => u.email.toLowerCase() === lower
        );
        if (matched) return matched;

        return {
            _id: null,
            name: ownerStr,
            email: ownerStr,
            avatar: "",
            isMissing: true,
        };
    }

    if (ownerStr) {
        const matched = normalizedUsers.find((u) => u.name === ownerStr);
        if (matched) return matched;

        return {
            _id: null,
            name: ownerStr,
            email: "",
            avatar: "",
            isMissing: true,
        };
    }

    return {
        _id: null,
        name: "Unassigned",
        email: "",
        avatar: "",
        isMissing: true,
    };
};

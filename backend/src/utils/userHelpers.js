import mongoose from "mongoose";
import User from "../models/User.js";

export const SAFE_USER_PROJECTION = "_id name email role avatar";

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

export const isObjectIdString = (value) =>
    typeof value === "string" && OBJECT_ID_PATTERN.test(value.trim());

/**
 * Return only safe public user fields, stripping password hashes and internal metadata.
 */
export const sanitizeUser = (user) => {
    if (!user) return null;

    return {
        _id: user._id,
        name: user.name || "",
        email: user.email || "",
        role: user.role || "member",
        avatar: user.avatar || "",
    };
};

const toPlainTask = (task) =>
    task && typeof task.toObject === "function"
        ? task.toObject()
        : { ...task };

/**
 * Resolve task owner metadata (ownerUser) in a single batched query so UI components
 * display real user names and avatars instead of raw IDs and handle deleted users safely.
 */
export const enrichTasksWithOwners = async (input) => {
    const isArray = Array.isArray(input);
    const rawList = isArray ? input : input ? [input] : [];

    if (rawList.length === 0) {
        return isArray ? [] : null;
    }

    const tasks = rawList.map(toPlainTask);

    if (mongoose.connection.readyState !== 1) {
        return isArray ? tasks : tasks[0];
    }

    const idSet = new Set();
    const emailSet = new Set();
    const nameSet = new Set();

    for (const task of tasks) {
        if (task.ownerId && mongoose.isValidObjectId(task.ownerId)) {
            idSet.add(String(task.ownerId));
        }

        const ownerVal = typeof task.owner === "string" ? task.owner.trim() : "";
        if (!ownerVal) continue;

        if (isObjectIdString(ownerVal)) {
            idSet.add(ownerVal);
        } else if (ownerVal.includes("@")) {
            emailSet.add(ownerVal.toLowerCase());
        } else {
            nameSet.add(ownerVal);
        }
    }

    const orFilters = [];
    if (idSet.size > 0) {
        orFilters.push({ _id: { $in: Array.from(idSet) } });
    }
    if (emailSet.size > 0) {
        orFilters.push({ email: { $in: Array.from(emailSet) } });
    }
    if (nameSet.size > 0) {
        orFilters.push({ name: { $in: Array.from(nameSet) } });
    }

    const users =
        orFilters.length > 0
            ? await User.find({ $or: orFilters })
                  .select(SAFE_USER_PROJECTION)
                  .lean()
            : [];

    const byId = new Map();
    const byEmail = new Map();
    const byName = new Map();

    for (const user of users) {
        const safe = sanitizeUser(user);
        byId.set(String(safe._id), safe);
        if (safe.email) {
            byEmail.set(safe.email.toLowerCase(), safe);
        }
        if (safe.name) {
            const list = byName.get(safe.name) || [];
            list.push(safe);
            byName.set(safe.name, list);
        }
    }

    const enriched = tasks.map((task) => {
        const ownerStr = typeof task.owner === "string" ? task.owner.trim() : "";
        let ownerUser = null;

        if (task.ownerId && mongoose.isValidObjectId(task.ownerId)) {
            const found = byId.get(String(task.ownerId));
            if (found) {
                ownerUser = found;
            } else {
                ownerUser = {
                    _id: task.ownerId,
                    name: isObjectIdString(ownerStr)
                        ? "Unknown User"
                        : ownerStr || "Unknown User",
                    email: "",
                    avatar: "",
                    isMissing: true,
                };
            }
        } else if (isObjectIdString(ownerStr)) {
            const found = byId.get(ownerStr);
            if (found) {
                ownerUser = found;
            } else {
                ownerUser = {
                    _id: ownerStr,
                    name: "Unknown User",
                    email: "",
                    avatar: "",
                    isMissing: true,
                };
            }
        } else if (ownerStr.includes("@")) {
            ownerUser = byEmail.get(ownerStr.toLowerCase()) || null;
        } else if (ownerStr) {
            const matches = byName.get(ownerStr) || [];
            if (matches.length === 1) {
                ownerUser = matches[0];
            } else if (matches.length > 1) {
                ownerUser =
                    matches.find(
                        (u) => String(u._id) === String(task.userId)
                    ) || matches[0];
            }
        }

        return {
            ...task,
            ownerUser,
        };
    });

    return isArray ? enriched : enriched[0];
};

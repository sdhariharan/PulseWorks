import { Router } from "express";
import User from "../models/User.js";
import logger from "../config/logger.js";
import { SAFE_USER_PROJECTION, sanitizeUser } from "../utils/userHelpers.js";

const router = Router();

const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * GET /api/users
 * Returns registered users with public profile fields only.
 * Protected by requireAuth at mount time.
 */
router.get("/", async (req, res) => {
    const userId = req.user?.userId;
    const rawSearch =
        typeof req.query?.search === "string" ? req.query.search.trim() : "";

    try {
        const filter = {};
        if (rawSearch) {
            const pattern = new RegExp(escapeRegex(rawSearch), "i");
            filter.$or = [{ name: pattern }, { email: pattern }];
        }

        const userDocs = await User.find(filter)
            .select(SAFE_USER_PROJECTION)
            .sort({ name: 1, email: 1 })
            .lean();

        const users = userDocs.map(sanitizeUser);

        logger.info("Fetched registered users", {
            userId,
            count: users.length,
            hasSearch: Boolean(rawSearch),
        });

        return res.json({ users });
    } catch (err) {
        logger.error("Failed to fetch registered users", {
            userId,
            error: err?.message || String(err),
            stack: err?.stack,
        });

        return res.status(500).json({
            message: "Failed to fetch users",
        });
    }
});

export default router;

import jwt from "jsonwebtoken";
import logger from "../config/logger.js";

const requireAuth = (req, res, next) => {
    const header = req.headers.authorization;

    if (!header || !header.startsWith("Bearer ")) {
        logger.warn("Authentication failed: missing bearer token", {
            method: req.method,
            path: req.originalUrl,
        });
        return res.status(401).json({ message: "Login required" });
    }

    const token = header.split(" ")[1];
    const secret = process.env.JWT_SECRET;

    if (!secret) {
        logger.error("Authentication failed: JWT secret is not configured");
        return res.status(500).json({ message: "JWT secret is not configured" });
    }

    try {
        const decoded = jwt.verify(token, secret);
        if (!decoded?.userId) {
            logger.warn("Authentication failed: token missing userId", {
                method: req.method,
                path: req.originalUrl,
            });
            return res.status(401).json({ message: "Invalid or expired token" });
        }
        req.user = decoded;
        next();
    } catch (err) {
        logger.warn("Authentication failed: invalid or expired token", {
            method: req.method,
            path: req.originalUrl,
            error: err.message,
        });
        return res.status(401).json({ message: "Invalid or expired token" });
    }
};

export default requireAuth;

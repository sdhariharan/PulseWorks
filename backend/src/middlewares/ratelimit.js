import { rateLimit } from "express-rate-limit";
import logger from "../config/logger.js";

const aiRateLimiter = rateLimit(
    {
        windowMs: 5 * 60 * 1000,
        max: 5,
        keyGenerator: (req) => {
            return req.user.userId;
        },
        handler: (req, res) => {
            logger.warn("AI rate limit exceeded", {
                userId: req.user?.userId,
                path: req.originalUrl,
            });
            res.status(429).json({ "messsage": "Too many requests,please try again later." })
        }

    }
)

export default aiRateLimiter;
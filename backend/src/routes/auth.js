import { Router } from "express"
import bcrypt from "bcrypt"
import User from "../models/User.js"
import jwt from "jsonwebtoken"
import logger from "../config/logger.js"
import { sanitizeUser } from "../utils/userHelpers.js"

const router = Router();
router.post("/signup", async (req, res) => {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
        logger.warn("Signup failed: missing required fields", {
            hasName: Boolean(name),
            hasEmail: Boolean(email),
            hasPassword: Boolean(password),
        });
        return res.status(400).json({
            message: "Name,email and passwords are required"
        })
    }
    if (password.length < 8) {
        logger.warn("Signup failed: password shorter than 8 characters", { email });
        return res.status(400).json({
            message: "Password must be atleast 8 charcater"
        })
    }
    try {
        const passowrdhash = await bcrypt.hash(password, 10);
        const user = await User.create({
            name,
            email,
            passowrdhash,
        });
        logger.info("User account created", {
            userId: String(user._id),
            email: user.email,
        });
        return res.status(201).json({
            message: "Account Created",
            user: sanitizeUser(user),
        });
    } catch (err) {
        if (err?.code === 11000) {
            logger.warn("Signup failed: email already exists", { email });
            return res.status(409).json({
                message: "Email already exists",
            });
        }
        logger.error("Failed to create account", {
            email,
            error: err?.message || String(err),
            stack: err?.stack,
        });
        return res.status(500).json({
            message: "Failed to create account",
        });
    }
})

router.post("/login", async (req, res) => {

    const { email, password } = req.body;
    if (!email || !password) {
        logger.warn("Login failed: missing email or password", {
            hasEmail: Boolean(email),
            hasPassword: Boolean(password),
        });
        return res.status(400).json({ message: "Email and password are required" });
    }
    try {
        const normalizedEmail = email.trim().toLowerCase();
        const user = await User.findOne({ email: normalizedEmail });
        if (!user) {
            logger.warn("Login failed: user not found", { email: normalizedEmail });
            return res.status(401).json({ message: "Invalid email or password" });
        }
        const isMatch = await bcrypt.compare(password, user.passowrdhash);
        if (!isMatch) {
            logger.warn("Login failed: invalid password", {
                userId: String(user._id),
                email: normalizedEmail,
            });
            return res.status(401).json({ message: "Invalid email or password" });
        }
        const secret = process.env.JWT_SECRET;
        if (!secret) {
            logger.error("Login failed: JWT secret is not configured");
            return res.status(500).json({ message: "JWT secret is not configured" });
        }
        const token = jwt.sign(
            { userId: user.id, role: user.role },
            secret,
            { expiresIn: "2d" }
        );
        logger.info("User signed in", {
            userId: String(user.id),
            email: user.email,
        });
        return res.json({ token, user: sanitizeUser(user) });
    } catch (err) {
        logger.error("Failed to sign in", {
            email,
            error: err?.message || String(err),
            stack: err?.stack,
        });
        return res.status(500).json({ message: "Failed to sign in" });
    }

})

export default router

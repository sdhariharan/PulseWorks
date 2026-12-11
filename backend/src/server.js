
import "./config/env.js";

import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import http from "http";
import { Server } from "socket.io";
import morgan from "morgan";

import taskrouter from "./routes/tasks.js";
import authRouter from "./routes/auth.js";
import usersRouter from "./routes/users.js";
import workspaceRouter from "./routes/workspace.js";
import aiRouter from "./routes/ai.js";

import requireAuth from "./middlewares/auth.js";
import aiRateLimiter from "./middlewares/ratelimit.js";

import socketAuth from "./sockets/socketAuth.js";
import socketHandler from "./sockets/socketHandler.js";
import workspaceHandler from "./sockets/workspaceHandler.js";

import logger from "./config/logger.js";
import dns from 'node:dns';

dns.setServers(['1.1.1.1', '1.0.0.1']);

// --------------------------------------------------
// ENVIRONMENT VALIDATION
// --------------------------------------------------

if (!process.env.JWT_SECRET) {
    logger.error("Missing required environment variable: JWT_SECRET");
    process.exit(1);
}

// --------------------------------------------------
// EXPRESS CONFIGURATION
// --------------------------------------------------

const app = express();

const server = http.createServer(app);

const PORT = process.env.PORT || 3000;

const MONGO_URI =
    process.env.MONGO_URI ||
    "mongodb://127.0.0.1:27017/Pulse-Ai";

const FRONTEND_ORIGIN =
    process.env.CORS_ORIGIN || "http://localhost:5173";
const allowedOrigins = FRONTEND_ORIGIN.split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

const corsOptions = {
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
};

// --------------------------------------------------
// SOCKET.IO CONFIGURATION
// --------------------------------------------------

const io = new Server(server, {
    cors: corsOptions,
});

// --------------------------------------------------
// MIDDLEWARE
// --------------------------------------------------

app.use(express.json());

app.use(cors(corsOptions));

// --------------------------------------------------
// WINSTON REQUEST LOGGER
// --------------------------------------------------

app.use((req, res, next) => {
    logger.info("Incoming HTTP request", {
        method: req.method,
        path: req.path
    });

    next();
});

// --------------------------------------------------
// MORGAN HTTP LOGGER
// --------------------------------------------------

app.use(
    morgan("combined", {
        stream: {
            write: (message) => {
                logger.http(message.trim());
            }
        }
    })
);

// --------------------------------------------------
// SOCKET.IO AUTHENTICATION AND HANDLERS
// --------------------------------------------------

io.use(socketAuth);

const workspaceSockets = workspaceHandler(io);

socketHandler(io, workspaceSockets);

// --------------------------------------------------
// WORKSPACE SOCKET MIDDLEWARE
// --------------------------------------------------

const attachWorkspaceSockets = (req, res, next) => {
    req.workspaceSockets = workspaceSockets;
    next();
};

// --------------------------------------------------
// EXPRESS ROUTES
// --------------------------------------------------

app.use(
    "/api/task",
    requireAuth,
    attachWorkspaceSockets,
    taskrouter
);

app.use("/api/auth", authRouter);

app.use("/api/users", requireAuth, usersRouter);

app.use(
    "/api/ai",
    requireAuth,
    aiRateLimiter,
    aiRouter
);

app.use(
    "/api/workspace",
    requireAuth,
    attachWorkspaceSockets,
    workspaceRouter
);

// --------------------------------------------------
// DATABASE CONNECTION AND SERVER START
// --------------------------------------------------

mongoose.connect(MONGO_URI)
    .then(() => {
        logger.info("Database Connected");

        // Listen on all network interfaces for Docker
        server.listen(PORT, "0.0.0.0", () => {
            logger.info(`API running on port ${PORT}`);
        });
    })
    .catch((error) => {
        logger.error("Could not start the application", {
            error: error.message,
            stack: error.stack
        });

        process.exit(1);
    });

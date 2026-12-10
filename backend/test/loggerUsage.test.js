import "../src/config/env.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import fs from "node:fs";
import path from "node:path";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || "test-gemini-key";

const { default: logger } = await import("../src/config/logger.js");
const { default: requireAuth } = await import("../src/middlewares/auth.js");
const { default: authRouter } = await import("../src/routes/auth.js");
const { default: taskRouter } = await import("../src/routes/tasks.js");
const { default: workspaceRouter } = await import("../src/routes/workspace.js");
const { default: aiRouter } = await import("../src/routes/ai.js");

const createTestServer = () => {
    const app = express();
    app.use(express.json());
    app.use("/api/auth", authRouter);
    app.use("/api/task", requireAuth, taskRouter);
    app.use("/api/workspace", requireAuth, workspaceRouter);
    app.use("/api/ai", requireAuth, aiRouter);

    const server = http.createServer(app);
    return new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
};

test("All API routes and auth middleware log through existing winston logger without console calls", async (t) => {
    const srcRoot = path.resolve("src");
    const apiFiles = [
        path.join(srcRoot, "server.js"),
        path.join(srcRoot, "routes", "auth.js"),
        path.join(srcRoot, "routes", "tasks.js"),
        path.join(srcRoot, "routes", "workspace.js"),
        path.join(srcRoot, "routes", "ai.js"),
        path.join(srcRoot, "middlewares", "auth.js"),
        path.join(srcRoot, "middlewares", "ratelimit.js"),
        path.join(srcRoot, "middlewares", "upload.js"),
        path.join(srcRoot, "config", "cloudinary.js"),
        path.join(srcRoot, "sockets", "socketAuth.js"),
        path.join(srcRoot, "sockets", "socketHandler.js"),
    ];

    for (const filePath of apiFiles) {
        const content = fs.readFileSync(filePath, "utf8");
        assert.match(
            content,
            /config\/logger\.js|from "\.\/logger\.js"/,
            `${path.basename(filePath)} should import the existing logger`
        );
        assert.doesNotMatch(
            content,
            /\bconsole\.(log|error|warn|info|debug)\b/,
            `${path.basename(filePath)} should not use console.*`
        );
    }

    const testDbName = `pulse_ai_logger_test_${Date.now()}`;
    await mongoose.connect(`mongodb://127.0.0.1:27017/${testDbName}`, {
        serverSelectionTimeoutMS: 5000,
    });

    const { server, baseUrl } = await createTestServer();

    const captured = [];
    const origInfo = logger.info.bind(logger);
    const origWarn = logger.warn.bind(logger);
    const origError = logger.error.bind(logger);

    logger.info = (msg, meta) => {
        captured.push({ level: "info", msg, meta });
        return origInfo(msg, meta);
    };
    logger.warn = (msg, meta) => {
        captured.push({ level: "warn", msg, meta });
        return origWarn(msg, meta);
    };
    logger.error = (msg, meta) => {
        captured.push({ level: "error", msg, meta });
        return origError(msg, meta);
    };

    t.after(async () => {
        logger.info = origInfo;
        logger.warn = origWarn;
        logger.error = origError;
        await new Promise((resolve) => server.close(resolve));
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });

    // 1. Auth middleware logs warning when unauthenticated
    const unauthRes = await fetch(`${baseUrl}/api/task`);
    assert.equal(unauthRes.status, 401);
    assert.ok(
        captured.some(
            (e) =>
                e.level === "warn" &&
                e.msg.includes("Authentication failed: missing bearer token")
        )
    );

    // 2. Auth API logs signup and login
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            name: "Logger Tester",
            email: "logger-test@example.com",
            password: "Password123!",
        }),
    });
    assert.equal(signupRes.status, 201);
    assert.ok(
        captured.some(
            (e) => e.level === "info" && e.msg === "User account created"
        )
    );

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            email: "logger-test@example.com",
            password: "Password123!",
        }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();
    assert.ok(
        captured.some((e) => e.level === "info" && e.msg === "User signed in")
    );

    // 3. Workspace API logs workspace creation and fetch
    const wsRes = await fetch(`${baseUrl}/api/workspace`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Logger Workspace" }),
    });
    assert.equal(wsRes.status, 201);
    assert.ok(
        captured.some(
            (e) => e.level === "info" && e.msg === "Workspace created"
        )
    );

    const wsListRes = await fetch(`${baseUrl}/api/workspace`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(wsListRes.status, 200);
    assert.ok(
        captured.some(
            (e) => e.level === "info" && e.msg === "Fetched workspaces"
        )
    );

    // 4. Tasks API logs create, fetch, update, delete
    const taskRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Logger Task",
            description: "Verify logging",
            owner: "Logger Tester",
        }),
    });
    assert.equal(taskRes.status, 201);
    const createdTask = (await taskRes.json()).task;
    assert.ok(
        captured.some((e) => e.level === "info" && e.msg === "[DB] task saved")
    );

    const tasksListRes = await fetch(`${baseUrl}/api/task`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(tasksListRes.status, 200);
    assert.ok(
        captured.some((e) => e.level === "info" && e.msg === "Fetched tasks")
    );

    // 5. AI API logs validation warning for invalid taskId
    const aiRes = await fetch(`${baseUrl}/api/ai/analyse/not-an-id`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
    });
    assert.equal(aiRes.status, 400);
    assert.ok(
        captured.some(
            (e) =>
                e.level === "warn" &&
                e.msg === "AI analysis failed: invalid task ID"
        )
    );

    // Verify invalid token triggers warning in auth middleware
    const badToken = jwt.sign({ userId: "123" }, "wrong-secret");
    const badAuthRes = await fetch(`${baseUrl}/api/task/${createdTask._id}`, {
        headers: { Authorization: `Bearer ${badToken}` },
    });
    assert.equal(badAuthRes.status, 401);
    assert.ok(
        captured.some(
            (e) =>
                e.level === "warn" &&
                e.msg === "Authentication failed: invalid or expired token"
        )
    );
});

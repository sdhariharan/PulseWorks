import "../src/config/env.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { io as createClient } from "../../frontend/node_modules/socket.io-client/wrapper.mjs";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";

const { default: requireAuth } = await import("../src/middlewares/auth.js");
const { default: authRouter } = await import("../src/routes/auth.js");
const { default: taskRouter } = await import("../src/routes/tasks.js");
const { default: workspaceRouter } = await import("../src/routes/workspace.js");
const { default: socketAuth } = await import("../src/sockets/socketAuth.js");
const { default: socketHandler } = await import("../src/sockets/socketHandler.js");
const { default: workspaceHandler } = await import("../src/sockets/workspaceHandler.js");

const waitForEvent = (emitter, event, timeoutMs = 2000) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            emitter.off(event, handler);
            reject(new Error(`Timed out waiting for event "${event}"`));
        }, timeoutMs);

        const handler = (data) => {
            clearTimeout(timer);
            resolve(data);
        };

        emitter.once(event, handler);
    });

const createSocketTestServer = () => {
    const app = express();
    app.use(express.json());

    const server = http.createServer(app);
    const io = new Server(server, {
        cors: {
            origin: "http://localhost:5173",
            methods: ["GET", "POST", "PUT", "DELETE"],
        },
    });

    io.use(socketAuth);
    const workspaceSockets = workspaceHandler(io);
    socketHandler(io, workspaceSockets);

    const attachWorkspaceSockets = (req, _res, next) => {
        req.workspaceSockets = workspaceSockets;
        next();
    };

    app.use("/api/auth", authRouter);
    app.use("/api/task", requireAuth, attachWorkspaceSockets, taskRouter);
    app.use("/api/workspace", requireAuth, attachWorkspaceSockets, workspaceRouter);

    return new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            resolve({ server, io, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
};

test("Socket.IO broadcasts task_created, task_updated, and task_deleted securely for collaborative tasks only", async (t) => {
    const testDbName = `pulse_ai_socket_broadcast_${Date.now()}`;
    const mongoUri = `mongodb://127.0.0.1:27017/${testDbName}`;
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

    const { server, io, baseUrl } = await createSocketTestServer();
    const clientSockets = [];

    t.after(async () => {
        clientSockets.forEach((s) => s.disconnect());
        io.close();
        await new Promise((resolve) => server.close(resolve));
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });

    const signupAndLogin = async (name, email, password = "Password123!") => {
        const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, email, password }),
        });
        assert.equal(signupRes.status, 201);

        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
        });
        assert.equal(loginRes.status, 200);
        return loginRes.json();
    };

    const connectUserSocket = async (token) => {
        const socket = createClient(baseUrl, {
            autoConnect: false,
            auth: { token },
        });
        clientSockets.push(socket);
        const connectPromise = waitForEvent(socket, "connect");
        socket.connect();
        await connectPromise;
        return socket;
    };

    const userA = await signupAndLogin("User A", "a-socket@example.com");
    const userB = await signupAndLogin("User B", "b-socket@example.com");
    const outsider = await signupAndLogin("User C", "c-socket@example.com");

    // User A creates a workspace and adds User B as member
    const createWsRes = await fetch(`${baseUrl}/api/workspace`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${userA.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Realtime Workspace" }),
    });
    assert.equal(createWsRes.status, 201);
    const workspaceId = (await createWsRes.json()).workspace._id;

    const addMemberRes = await fetch(`${baseUrl}/api/workspace/${workspaceId}`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${userA.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: "b-socket@example.com" }),
    });
    assert.equal(addMemberRes.status, 201);

    const socketA = await connectUserSocket(userA.token);
    const socketB = await connectUserSocket(userB.token);
    const socketOutsider = await connectUserSocket(outsider.token);

    // User A and User B join workspace room
    const joinedAP = waitForEvent(socketA, "workspace_joined");
    socketA.emit("join_workspace", workspaceId);
    assert.equal((await joinedAP).workspaceId, workspaceId);

    const joinedBP = waitForEvent(socketB, "workspace_joined");
    socketB.emit("join_workspace", workspaceId);
    assert.equal((await joinedBP).workspaceId, workspaceId);

    // Outsider cannot join workspace room
    const outsiderErrP = waitForEvent(socketOutsider, "workspace_error");
    socketOutsider.emit("join_workspace", workspaceId);
    const outsiderErr = await outsiderErrP;
    assert.equal(outsiderErr.message, "User is not a member of this workspace");

    // Track any unexpected events for outsider and personal/unauthorized actions
    const receivedByB = [];
    const receivedByOutsider = [];
    for (const ev of ["task_created", "task_updated", "task_deleted"]) {
        socketB.on(ev, (payload) => receivedByB.push({ ev, payload }));
        socketOutsider.on(ev, (payload) => receivedByOutsider.push({ ev, payload }));
    }

    // 1. User A creates collaborative task -> User B receives task_created
    const createdEventP = waitForEvent(socketB, "task_created");
    const createCollabRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${userA.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Sync Task",
            description: "Initial",
            owner: "User A",
            status: "To do",
            visibility: "collaborate",
            workspaceId,
        }),
    });
    assert.equal(createCollabRes.status, 201);
    const createCollabBody = await createCollabRes.json();
    assert.equal(createCollabBody.message, "Task created successfully");
    assert.ok(createCollabBody.task?._id);
    const collabTaskId = createCollabBody.task._id;

    const createdPayload = await createdEventP;
    assert.equal(String(createdPayload.workspaceId), String(workspaceId));
    assert.equal(String(createdPayload.task._id), String(collabTaskId));
    assert.equal(createdPayload.task.title, "Sync Task");
    assert.equal(createdPayload.task.passowrdhash, undefined);

    // 2. User A updates collaborative task -> User B receives task_updated
    const updatedEventP = waitForEvent(socketB, "task_updated");
    const updateCollabRes = await fetch(`${baseUrl}/api/task/${collabTaskId}`, {
        method: "PUT",
        headers: {
            Authorization: `Bearer ${userA.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Sync Task Updated",
            status: "Complete",
        }),
    });
    assert.equal(updateCollabRes.status, 200);
    const updateCollabBody = await updateCollabRes.json();
    assert.equal(updateCollabBody.message, "Updated successfully");
    assert.equal(updateCollabBody.updatedtask.status, "Complete");

    const updatedPayload = await updatedEventP;
    assert.equal(String(updatedPayload.workspaceId), String(workspaceId));
    assert.equal(String(updatedPayload.task._id), String(collabTaskId));
    assert.equal(updatedPayload.task.title, "Sync Task Updated");
    assert.equal(updatedPayload.task.status, "Complete");

    // 5a. Unauthorized member operations (User B is member, not admin) must NOT broadcast
    const countBeforeUnauthorized = receivedByB.length;
    const unauthCreateRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${userB.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Unauthorized Task",
            owner: "User B",
            visibility: "collaborate",
            workspaceId,
        }),
    });
    assert.equal(unauthCreateRes.status, 403);

    const unauthUpdateRes = await fetch(`${baseUrl}/api/task/${collabTaskId}`, {
        method: "PUT",
        headers: {
            Authorization: `Bearer ${userB.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "To do" }),
    });
    assert.equal(unauthUpdateRes.status, 403);

    const unauthDeleteRes = await fetch(`${baseUrl}/api/task/${collabTaskId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${userB.token}` },
    });
    assert.equal(unauthDeleteRes.status, 403);

    // 5b. Client-generated workspace_broadcast for task CRUD events must be rejected
    const spoofErrP = waitForEvent(socketB, "workspace_error");
    socketB.emit("workspace_broadcast", {
        workspaceId,
        event: "task_created",
        payload: { task: { _id: "spoofed", title: "Fake" } },
    });
    const spoofErr = await spoofErrP;
    assert.match(spoofErr.message, /cannot be broadcast directly/i);

    await new Promise((r) => setTimeout(r, 150));
    assert.equal(receivedByB.length, countBeforeUnauthorized);

    // 4. Personal task CRUD operations must NOT broadcast to workspace
    const personalCreateRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${userA.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Private Task",
            owner: "User A",
            visibility: "personal",
        }),
    });
    assert.equal(personalCreateRes.status, 201);
    const personalTaskId = (await personalCreateRes.json()).task._id;

    const personalUpdateRes = await fetch(`${baseUrl}/api/task/${personalTaskId}`, {
        method: "PUT",
        headers: {
            Authorization: `Bearer ${userA.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "Complete" }),
    });
    assert.equal(personalUpdateRes.status, 200);

    const personalDeleteRes = await fetch(`${baseUrl}/api/task/${personalTaskId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${userA.token}` },
    });
    assert.equal(personalDeleteRes.status, 200);

    await new Promise((r) => setTimeout(r, 150));
    assert.equal(receivedByB.length, countBeforeUnauthorized);

    // 3. User A deletes collaborative task -> User B receives task_deleted
    const deletedEventP = waitForEvent(socketB, "task_deleted");
    const deleteCollabRes = await fetch(`${baseUrl}/api/task/${collabTaskId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${userA.token}` },
    });
    assert.equal(deleteCollabRes.status, 200);
    const deleteCollabBody = await deleteCollabRes.json();
    assert.equal(deleteCollabBody.message, "Deleted successfully");
    assert.equal(String(deleteCollabBody.DeletedTask._id), String(collabTaskId));

    const deletedPayload = await deletedEventP;
    assert.equal(String(deletedPayload.taskId), String(collabTaskId));
    assert.equal(String(deletedPayload.workspaceId), String(workspaceId));

    // Outsider never received any workspace task events
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(receivedByOutsider.length, 0);
});

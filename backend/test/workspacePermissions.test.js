import "../src/config/env.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || "test-gemini-key";

const { default: requireAuth } = await import("../src/middlewares/auth.js");
const { default: authRouter } = await import("../src/routes/auth.js");
const { default: taskRouter } = await import("../src/routes/tasks.js");
const { default: workspaceRouter } = await import("../src/routes/workspace.js");
const { default: aiRouter } = await import("../src/routes/ai.js");
const { default: WorkspaceUserMap } = await import(
    "../src/models/WorkspaceUserMap.js"
);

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

test("Phase 5 end-to-end workspace & task permissions across real MongoDB and Express routes", async (t) => {
    const testDbName = `pulse_ai_test_${Date.now()}`;
    const mongoUri = `mongodb://127.0.0.1:27017/${testDbName}`;

    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

    const prevCloudinaryEnv = {
        CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
        CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
        CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
    };
    process.env.CLOUDINARY_CLOUD_NAME = "demo-cloud";
    process.env.CLOUDINARY_API_KEY = "demo-key";
    process.env.CLOUDINARY_API_SECRET = "demo-secret";

    const origUploadStream = cloudinary.uploader.upload_stream;
    const origDestroy = cloudinary.uploader.destroy;
    const uploadedIds = [];
    const destroyedIds = [];

    cloudinary.uploader.upload_stream = (options, cb) => {
        const chunks = [];
        return {
            on() {},
            end(buf) {
                if (buf) chunks.push(buf);
                const publicId = `${options.folder}/${options.public_id}`;
                uploadedIds.push(publicId);
                cb(null, {
                    public_id: publicId,
                    secure_url: `https://res.cloudinary.com/demo-cloud/${options.resource_type}/upload/${publicId}`,
                    bytes: Buffer.concat(chunks).length,
                    format: "txt",
                });
            },
        };
    };

    cloudinary.uploader.destroy = async (publicId) => {
        destroyedIds.push(publicId);
        return { result: "ok" };
    };

    const { server, baseUrl } = await createTestServer();

    t.after(async () => {
        cloudinary.uploader.upload_stream = origUploadStream;
        cloudinary.uploader.destroy = origDestroy;
        for (const [k, v] of Object.entries(prevCloudinaryEnv)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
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
        const loginData = await loginRes.json();
        assert.ok(loginData.token);
        return {
            token: loginData.token,
            user: loginData.user,
        };
    };

    const userA = await signupAndLogin("User A", "usera@example.com");
    const userB = await signupAndLogin("User B", "userb@example.com");
    const userC = await signupAndLogin("User C", "userc@example.com");

    // 1. User A creates a personal task (no workspaceId)
    const personalForm = new FormData();
    personalForm.append("title", "Learn React");
    personalForm.append("description", "Study React hooks");
    personalForm.append("owner", "User A");
    personalForm.append("status", "To do");
    personalForm.append("visibility", "personal");
    personalForm.append(
        "attachments",
        new Blob(["personal notes"], { type: "text/plain" }),
        "notes.txt"
    );

    const createPersonalRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: { Authorization: `Bearer ${userA.token}` },
        body: personalForm,
    });
    assert.equal(createPersonalRes.status, 201);
    const createPersonalBody = await createPersonalRes.json();
    assert.equal(createPersonalBody.message, "Task created successfully");
    assert.equal(createPersonalBody.task.visibility, "personal");
    assert.equal(createPersonalBody.task.workspaceId, null);
    assert.equal(createPersonalBody.task.attachments.length, 1);
    const personalTaskId = createPersonalBody.task._id;

    // Personal task with workspaceId must be rejected
    const badPersonalRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${userA.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Invalid personal",
            owner: "User A",
            visibility: "personal",
            workspaceId: new mongoose.Types.ObjectId().toString(),
        }),
    });
    assert.equal(badPersonalRes.status, 400);

    // 2. User B cannot access User A's personal task
    const userBListPersonal = await fetch(`${baseUrl}/api/task`, {
        headers: { Authorization: `Bearer ${userB.token}` },
    });
    assert.equal(userBListPersonal.status, 200);
    const userBTasksBefore = await userBListPersonal.json();
    assert.equal(userBTasksBefore.length, 0);

    const userBGetPersonal = await fetch(
        `${baseUrl}/api/task/${personalTaskId}`,
        { headers: { Authorization: `Bearer ${userB.token}` } }
    );
    assert.equal(userBGetPersonal.status, 404);

    const userBPutPersonal = await fetch(
        `${baseUrl}/api/task/${personalTaskId}`,
        {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${userB.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ title: "Hacked" }),
        }
    );
    assert.equal(userBPutPersonal.status, 403);

    const userBDeletePersonal = await fetch(
        `${baseUrl}/api/task/${personalTaskId}`,
        {
            method: "DELETE",
            headers: { Authorization: `Bearer ${userB.token}` },
        }
    );
    assert.equal(userBDeletePersonal.status, 403);

    const userBAnalysePersonal = await fetch(
        `${baseUrl}/api/ai/analyse/${personalTaskId}`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${userB.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({}),
        }
    );
    assert.equal(userBAnalysePersonal.status, 403);

    // 3 & 4. User A creates a workspace and is automatically assigned admin
    const createWsRes = await fetch(`${baseUrl}/api/workspace`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${userA.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Development Team" }),
    });
    assert.equal(createWsRes.status, 201);
    const createWsBody = await createWsRes.json();
    const workspaceId = createWsBody.workspace._id;

    const userAWsRes = await fetch(`${baseUrl}/api/workspace`, {
        headers: { Authorization: `Bearer ${userA.token}` },
    });
    assert.equal(userAWsRes.status, 200);
    const userAWsBody = await userAWsRes.json();
    assert.equal(userAWsBody.workspaces.length, 1);
    assert.equal(userAWsBody.workspaces[0].name, "Development Team");
    assert.equal(userAWsBody.workspaces[0].role, "admin");
    assert.equal(userAWsBody.workspaces[0].memberCount, 1);
    assert.equal(userAWsBody.workspaces[0].taskCount, 0);

    // 5 & 6. User A adds User B by email; User B receives member role
    const unknownMemberRes = await fetch(
        `${baseUrl}/api/workspace/${workspaceId}`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${userA.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ email: "nobody@example.com" }),
        }
    );
    assert.equal(unknownMemberRes.status, 404);

    const addMemberRes = await fetch(
        `${baseUrl}/api/workspace/${workspaceId}`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${userA.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ email: "userb@example.com" }),
        }
    );
    assert.equal(addMemberRes.status, 201);
    const addMemberBody = await addMemberRes.json();
    assert.equal(addMemberBody.member.role, "member");

    const dupMemberRes = await fetch(
        `${baseUrl}/api/workspace/${workspaceId}`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${userA.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ email: "userb@example.com" }),
        }
    );
    assert.equal(dupMemberRes.status, 409);

    const userBWsRes = await fetch(`${baseUrl}/api/workspace`, {
        headers: { Authorization: `Bearer ${userB.token}` },
    });
    assert.equal(userBWsRes.status, 200);
    const userBWsBody = await userBWsRes.json();
    assert.equal(userBWsBody.workspaces.length, 1);
    assert.equal(userBWsBody.workspaces[0].role, "member");
    assert.equal(userBWsBody.workspaces[0].memberCount, 2);

    const membersRes = await fetch(
        `${baseUrl}/api/workspace/${workspaceId}/members`,
        { headers: { Authorization: `Bearer ${userB.token}` } }
    );
    assert.equal(membersRes.status, 200);
    const membersBody = await membersRes.json();
    assert.equal(membersBody.currentUserRole, "member");
    assert.equal(membersBody.members.length, 2);
    for (const member of membersBody.members) {
        assert.equal(member.passowrdhash, undefined);
        assert.equal(member.password, undefined);
    }

    // Non-member User C cannot view workspace members
    const userCMembersRes = await fetch(
        `${baseUrl}/api/workspace/${workspaceId}/members`,
        { headers: { Authorization: `Bearer ${userC.token}` } }
    );
    assert.equal(userCMembersRes.status, 403);

    // 11. User B (member) cannot add another member
    const userBAddMemberRes = await fetch(
        `${baseUrl}/api/workspace/${workspaceId}`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${userB.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ email: "userc@example.com" }),
        }
    );
    assert.equal(userBAddMemberRes.status, 403);

    // 10 (create) & 12 (attachments): User A creates collaborative task with attachment
    const collabForm = new FormData();
    collabForm.append("title", "Build Task Planner");
    collabForm.append("description", "Develop collaborative features");
    collabForm.append("owner", "User A");
    collabForm.append("status", "To do");
    collabForm.append("visibility", "collaborate");
    collabForm.append("workspaceId", workspaceId);
    collabForm.append(
        "attachments",
        new Blob(["spec document"], { type: "text/plain" }),
        "spec.txt"
    );

    const createCollabRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: { Authorization: `Bearer ${userA.token}` },
        body: collabForm,
    });
    assert.equal(createCollabRes.status, 201);
    const createCollabBody = await createCollabRes.json();
    assert.equal(createCollabBody.task.visibility, "collaborate");
    assert.equal(String(createCollabBody.task.workspaceId), String(workspaceId));
    assert.equal(createCollabBody.task.attachments.length, 1);
    const collabTaskId = createCollabBody.task._id;

    // 8. User B (member) CANNOT create collaborative tasks
    const userBCreateCollabRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${userB.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Member attempt",
            owner: "User B",
            visibility: "collaborate",
            workspaceId,
        }),
    });
    assert.equal(userBCreateCollabRes.status, 403);

    // 7. User B (member) CAN view collaborative tasks
    const userBListCollab = await fetch(`${baseUrl}/api/task`, {
        headers: { Authorization: `Bearer ${userB.token}` },
    });
    assert.equal(userBListCollab.status, 200);
    const userBTasks = await userBListCollab.json();
    assert.equal(userBTasks.length, 1);
    assert.equal(userBTasks[0]._id, collabTaskId);

    const userBGetCollab = await fetch(
        `${baseUrl}/api/task/${collabTaskId}`,
        { headers: { Authorization: `Bearer ${userB.token}` } }
    );
    assert.equal(userBGetCollab.status, 200);

    // 9. User B (member) CANNOT edit or delete collaborative tasks
    const userBEditCollab = await fetch(
        `${baseUrl}/api/task/${collabTaskId}`,
        {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${userB.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ status: "Complete" }),
        }
    );
    assert.equal(userBEditCollab.status, 403);

    const userBDeleteCollab = await fetch(
        `${baseUrl}/api/task/${collabTaskId}`,
        {
            method: "DELETE",
            headers: { Authorization: `Bearer ${userB.token}` },
        }
    );
    assert.equal(userBDeleteCollab.status, 403);

    // 10 (edit): User A (admin) CAN edit collaborative task
    const userAEditCollab = await fetch(
        `${baseUrl}/api/task/${collabTaskId}`,
        {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${userA.token}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ status: "Complete" }),
        }
    );
    assert.equal(userAEditCollab.status, 200);
    const userAEditBody = await userAEditCollab.json();
    assert.equal(userAEditBody.updatedtask.status, "Complete");

    // Verify workspace taskCount reflects 1 collaborative task
    const wsCheckRes = await fetch(`${baseUrl}/api/workspace`, {
        headers: { Authorization: `Bearer ${userA.token}` },
    });
    const wsCheckBody = await wsCheckRes.json();
    assert.equal(wsCheckBody.workspaces[0].taskCount, 1);

    // 10 (delete by another admin): Add User C as admin and verify User C can delete User A's collaborative task
    await WorkspaceUserMap.create({
        userId: userC.user._id,
        workspaceId,
        role: "admin",
    });

    const userCDeleteCollab = await fetch(
        `${baseUrl}/api/task/${collabTaskId}`,
        {
            method: "DELETE",
            headers: { Authorization: `Bearer ${userC.token}` },
        }
    );
    assert.equal(userCDeleteCollab.status, 200);
    assert.equal(destroyedIds.length, 1);

    // 10 & 12: User A deletes their personal task and Cloudinary cleanup runs
    const userADeletePersonal = await fetch(
        `${baseUrl}/api/task/${personalTaskId}`,
        {
            method: "DELETE",
            headers: { Authorization: `Bearer ${userA.token}` },
        }
    );
    assert.equal(userADeletePersonal.status, 200);
    assert.equal(destroyedIds.length, 2);
});

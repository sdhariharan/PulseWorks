import "../src/config/env.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret";

const { default: requireAuth } = await import("../src/middlewares/auth.js");
const { default: authRouter } = await import("../src/routes/auth.js");
const { default: usersRouter } = await import("../src/routes/users.js");
const { default: taskRouter } = await import("../src/routes/tasks.js");
const { default: workspaceRouter } = await import("../src/routes/workspace.js");
const { default: User } = await import("../src/models/User.js");
const { default: Task } = await import("../src/models/Task.js");

const createTestServer = () => {
    const app = express();
    app.use(express.json());
    app.use("/api/auth", authRouter);
    app.use("/api/users", requireAuth, usersRouter);
    app.use("/api/task", requireAuth, taskRouter);
    app.use("/api/workspace", requireAuth, workspaceRouter);

    const server = http.createServer(app);
    return new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
};

test("Registered users endpoint, task ownership resolution, reassignment, authorization, and missing user handling", async (t) => {
    const testDbName = `pulse_ai_user_ownership_${Date.now()}`;
    const mongoUri = `mongodb://127.0.0.1:27017/${testDbName}`;
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });

    const { server, baseUrl } = await createTestServer();

    t.after(async () => {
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
        const signupBody = await signupRes.json();
        assert.equal(signupBody.user.passowrdhash, undefined);
        assert.equal(signupBody.user.password, undefined);

        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
        });
        assert.equal(loginRes.status, 200);
        const loginBody = await loginRes.json();
        assert.equal(loginBody.user.passowrdhash, undefined);
        assert.equal(loginBody.user.password, undefined);
        return loginBody;
    };

    const alice = await signupAndLogin("Alice Carter", "alice@example.com");
    const bob = await signupAndLogin("Bob Stone", "bob@example.com");
    const charlie = await signupAndLogin("Charlie Ray", "charlie@example.com");

    // 1. Unauthenticated access to /api/users is rejected
    const unauthUsersRes = await fetch(`${baseUrl}/api/users`);
    assert.equal(unauthUsersRes.status, 401);

    // 2. Authenticated access returns real registered users without sensitive fields
    const usersRes = await fetch(`${baseUrl}/api/users`, {
        headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(usersRes.status, 200);
    const usersBody = await usersRes.json();
    assert.equal(usersBody.users.length, 3);
    for (const u of usersBody.users) {
        assert.ok(u._id);
        assert.ok(u.name);
        assert.ok(u.email);
        assert.equal(u.passowrdhash, undefined);
        assert.equal(u.password, undefined);
        assert.equal(u.token, undefined);
    }

    // Search filter works
    const searchRes = await fetch(`${baseUrl}/api/users?search=bob`, {
        headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(searchRes.status, 200);
    const searchBody = await searchRes.json();
    assert.equal(searchBody.users.length, 1);
    assert.equal(searchBody.users[0].name, "Bob Stone");

    // 3. Assign a new personal task to another registered user (Bob)
    const createRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${alice.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Prepare Q4 Deck",
            description: "Design slides",
            owner: "Bob Stone",
            ownerId: bob.user._id,
            status: "To do",
            visibility: "personal",
        }),
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    assert.equal(createBody.task.owner, "Bob Stone");
    assert.equal(String(createBody.task.ownerId), String(bob.user._id));
    assert.equal(createBody.task.ownerUser.name, "Bob Stone");
    assert.equal(createBody.task.ownerUser.email, "bob@example.com");
    assert.equal(createBody.task.ownerUser.passowrdhash, undefined);

    const taskId = createBody.task._id;

    // 4. Verify persistence after refresh (GET /api/task & GET /api/task/:id)
    const listRes = await fetch(`${baseUrl}/api/task`, {
        headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.length, 1);
    assert.equal(listBody[0].ownerUser.name, "Bob Stone");

    // 5. Edit existing task owner to Charlie
    const editRes = await fetch(`${baseUrl}/api/task/${taskId}`, {
        method: "PUT",
        headers: {
            Authorization: `Bearer ${alice.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            owner: "Charlie Ray",
            ownerId: charlie.user._id,
        }),
    });
    assert.equal(editRes.status, 200);
    const editBody = await editRes.json();
    assert.equal(editBody.updatedtask.owner, "Charlie Ray");
    assert.equal(String(editBody.updatedtask.ownerId), String(charlie.user._id));
    assert.equal(editBody.updatedtask.ownerUser.name, "Charlie Ray");

    const getAfterEdit = await fetch(`${baseUrl}/api/task/${taskId}`, {
        headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(getAfterEdit.status, 200);
    const afterEditTask = await getAfterEdit.json();
    assert.equal(afterEditTask.ownerUser.name, "Charlie Ray");

    // 6. Legacy task stored with owner as raw ObjectId string resolves to real user name
    const legacyTask = await Task.create({
        title: "Legacy ID Owner Task",
        owner: String(bob.user._id),
        userId: alice.user._id,
        visibility: "personal",
    });

    const getLegacyRes = await fetch(`${baseUrl}/api/task/${legacyTask._id}`, {
        headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(getLegacyRes.status, 200);
    const legacyBody = await getLegacyRes.json();
    assert.equal(legacyBody.ownerUser.name, "Bob Stone");
    assert.equal(legacyBody.ownerUser.email, "bob@example.com");

    // 7. Collaborative workspace owner authorization
    const wsRes = await fetch(`${baseUrl}/api/workspace`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${alice.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Engineering" }),
    });
    assert.equal(wsRes.status, 201);
    const workspaceId = (await wsRes.json()).workspace._id;

    // Add Bob to workspace (Charlie stays outside)
    const addBobRes = await fetch(`${baseUrl}/api/workspace/${workspaceId}`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${alice.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: "bob@example.com" }),
    });
    assert.equal(addBobRes.status, 201);

    // Assigning collaborative task to non-member Charlie is rejected
    const invalidOwnerRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${alice.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Collab Task",
            owner: "Charlie Ray",
            ownerId: charlie.user._id,
            visibility: "collaborate",
            workspaceId,
        }),
    });
    assert.equal(invalidOwnerRes.status, 400);

    // Assigning collaborative task to member Bob succeeds
    const validCollabRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${alice.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            title: "Collab Task",
            owner: "Bob Stone",
            ownerId: bob.user._id,
            visibility: "collaborate",
            workspaceId,
        }),
    });
    assert.equal(validCollabRes.status, 201);

    // 8. Deleted user is handled gracefully for both tasks and workspace members
    await User.findByIdAndDelete(bob.user._id);

    const getLegacyAfterDelete = await fetch(
        `${baseUrl}/api/task/${legacyTask._id}`,
        { headers: { Authorization: `Bearer ${alice.token}` } }
    );
    assert.equal(getLegacyAfterDelete.status, 200);
    const deletedOwnerTask = await getLegacyAfterDelete.json();
    assert.equal(deletedOwnerTask.ownerUser.name, "Unknown User");
    assert.equal(deletedOwnerTask.ownerUser.isMissing, true);

    const membersAfterDeleteRes = await fetch(
        `${baseUrl}/api/workspace/${workspaceId}/members`,
        { headers: { Authorization: `Bearer ${alice.token}` } }
    );
    assert.equal(membersAfterDeleteRes.status, 200);
    const membersAfterDelete = await membersAfterDeleteRes.json();
    const missingMember = membersAfterDelete.members.find(
        (m) => m.isMissing === true
    );
    assert.ok(missingMember);
    assert.equal(missingMember.name, "Unknown User");
    assert.equal(missingMember.isMissing, true);
});

import "./config/env.js";

import express from "express";
import mongoose from "mongoose";
import tasksRouter from "./routes/tasks.js";
import requireAuth from "./middlewares/auth.js";
import request from "supertest";
import jwt from "jsonwebtoken";

const app = express();

app.use(express.json());
app.use("/api/tasks", requireAuth, tasksRouter);

const owner = "6b0d064d31044292849b0d94";

const token = jwt.sign(
    {
        userId: owner
    },
    process.env.JWT_SECRET
);

let taskId;

beforeAll(async () => {
    await mongoose.connect("mongodb://localhost:27017/PulseAI");
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe("Test task based API calls/paths", () => {

    // -------------------------------
    // POST API - CREATE TASK
    // -------------------------------

    test("Should create a new task without error", async () => {
        const response = await request(app)
            .post("/api/tasks")
            .set({ Authorization: `Bearer ${token}` })
            .send({
                title: "Task 1 from the test API",
                owner: owner
            });

        expect(response.status).toBe(201);
        expect(response.body.title).toBe("Task 1 from the test API");

        taskId = response.body._id;
    });

    test("Should return an error when task title is empty", async () => {
        const response = await request(app)
            .post("/api/tasks")
            .set({ Authorization: `Bearer ${token}` })
            .send({
                title: "",
                owner: owner
            });

        expect(response.status).toBe(400);
    });

    test("Should return an error when task title is missing", async () => {
        const response = await request(app)
            .post("/api/tasks")
            .set({ Authorization: `Bearer ${token}` })
            .send({
                owner: owner
            });

        expect(response.status).toBe(400);
    });

    test("Should return an error when auth header is missing", async () => {
        const response = await request(app)
            .post("/api/tasks")
            .send({
                title: "Task without authentication",
                owner: owner
            });

        expect(response.status).toBe(401);
        expect(response.body).toEqual({
            message: "Login required"
        });
    });


    // -------------------------------
    // PUT API - UPDATE TASK
    // -------------------------------

    test("Should update an existing task successfully", async () => {
        const response = await request(app)
            .put(`/api/tasks/${taskId}`)
            .set({ Authorization: `Bearer ${token}` })
            .send({
                title: "Updated Task",
                description: "Updated description"
            });

        expect(response.status).toBe(200);
        expect(response.body.message).toBe("Updated successfully");
        expect(response.body.updatedtask.title).toBe("Updated Task");
    });

    test("Should return an error for invalid task ID during update", async () => {
        const response = await request(app)
            .put("/api/tasks/invalid-id")
            .set({ Authorization: `Bearer ${token}` })
            .send({
                title: "Updated Task"
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe("Invalid task ID");
    });


    // -------------------------------
    // DELETE API - DELETE TASK
    // -------------------------------

    test("Should delete an existing task successfully", async () => {
        const response = await request(app)
            .delete(`/api/tasks/${taskId}`)
            .set({ Authorization: `Bearer ${token}` });

        expect(response.status).toBe(200);
        expect(response.body.message).toBe("Deleted successfully");
    });

    test("Should return an error for invalid task ID during deletion", async () => {
        const response = await request(app)
            .delete("/api/tasks/invalid-id")
            .set({ Authorization: `Bearer ${token}` });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe("Invalid task ID");
    });

});
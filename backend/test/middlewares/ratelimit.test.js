import express from "express";
import http from "http";
import aiRateLimiter from "../../src/middlewares/ratelimit.js";

describe("Testing AI Rate Limiter Middleware", () => {

    let server;
    let baseUrl;

    beforeAll(async () => {

        const app = express();

        // Mock authenticated user
        app.use((req, res, next) => {
            req.user = {
                userId: "test-user-123"
            };

            next();
        });

        // Apply rate limiter
        app.use(aiRateLimiter);

        app.get("/api/ai", (req, res) => {
            res.status(200).json({
                message: "AI request successful"
            });
        });

        server = http.createServer(app);

        await new Promise((resolve) => {
            server.listen(0, resolve);
        });

        const address = server.address();

        baseUrl = `http://127.0.0.1:${address.port}`;

    });

    afterAll(async () => {

        await new Promise((resolve, reject) => {
            server.close((error) => {
                if (error) reject(error);
                else resolve();
            });
        });

    });

    test("Should allow the first 5 requests", async () => {

        for (let i = 0; i < 5; i++) {

            const response = await fetch(`${baseUrl}/api/ai`);

            expect(response.status).toBe(200);

        }

    });

    test("Should block the 6th request", async () => {

        const response = await fetch(`${baseUrl}/api/ai`);

        expect(response.status).toBe(429);

        const data = await response.json();

        expect(data.message).toBe(
            "Too many requests,please try again later."
        );

    });

});
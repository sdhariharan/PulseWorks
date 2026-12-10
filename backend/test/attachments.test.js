import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";

import requireAuth from "../src/middlewares/auth.js";
import Task from "../src/models/Task.js";
import taskRouter from "../src/routes/tasks.js";
import {
    getMaxFileSizeBytes,
    getMaxFileSizeMB,
    validateUploadedFile,
} from "../src/middlewares/upload.js";

const JWT_SECRET = "test-secret-for-attachments";

const createTestServer = () => {
    const app = express();
    app.use(express.json());
    app.use("/api/task", requireAuth, taskRouter);
    app.use("/api/tasks", requireAuth, taskRouter);
    const server = http.createServer(app);
    return new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
};

const signToken = (userId, role = "member") =>
    jwt.sign({ userId, role }, JWT_SECRET, { expiresIn: "1h" });

test("validateUploadedFile accepts all supported extensions and rejects invalid types", () => {
    const validCases = [
        ["report.pdf", "application/pdf", "raw"],
        ["notes.doc", "application/msword", "raw"],
        [
            "spec.docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "raw",
        ],
        ["budget.xls", "application/vnd.ms-excel", "raw"],
        [
            "sheet.xlsx",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "raw",
        ],
        ["deck.ppt", "application/vnd.ms-powerpoint", "raw"],
        [
            "slides.pptx",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "raw",
        ],
        ["readme.txt", "text/plain", "raw"],
        ["data.csv", "text/csv", "raw"],
        ["photo.jpg", "image/jpeg", "image"],
        ["photo.jpeg", "image/jpeg", "image"],
        ["diagram.png", "image/png", "image"],
        ["banner.webp", "image/webp", "image"],
    ];

    for (const [originalname, mimetype, expectedResourceType] of validCases) {
        const result = validateUploadedFile({ originalname, mimetype });
        assert.equal(result.resourceType, expectedResourceType);
    }

    assert.throws(
        () =>
            validateUploadedFile({
                originalname: "malware.exe",
                mimetype: "application/x-msdownload",
            }),
        /Unsupported file type/
    );

    assert.throws(
        () =>
            validateUploadedFile({
                originalname: "spoofed.png",
                mimetype: "application/javascript",
            }),
        /unsupported MIME type/i
    );
});

test("MAX_FILE_SIZE_MB configures upload size limit dynamically", () => {
    const prev = process.env.MAX_FILE_SIZE_MB;
    try {
        process.env.MAX_FILE_SIZE_MB = "5";
        assert.equal(getMaxFileSizeMB(), 5);
        assert.equal(getMaxFileSizeBytes(), 5 * 1024 * 1024);
    } finally {
        if (prev === undefined) {
            delete process.env.MAX_FILE_SIZE_MB;
        } else {
            process.env.MAX_FILE_SIZE_MB = prev;
        }
    }
});

test("Task attachment API flows: auth, validation, resource_type, ownership, update, and cleanup", async (t) => {
    const prevEnv = {
        JWT_SECRET: process.env.JWT_SECRET,
        CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
        CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
        CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
        MAX_FILE_SIZE_MB: process.env.MAX_FILE_SIZE_MB,
    };

    process.env.JWT_SECRET = JWT_SECRET;
    process.env.CLOUDINARY_CLOUD_NAME = "demo-cloud";
    process.env.CLOUDINARY_API_KEY = "demo-key";
    process.env.CLOUDINARY_API_SECRET = "demo-secret";
    process.env.MAX_FILE_SIZE_MB = "1";

    const userA = new mongoose.Types.ObjectId().toString();
    const userB = new mongoose.Types.ObjectId().toString();
    const tokenA = signToken(userA);
    const tokenB = signToken(userB);

    const store = new Map();
    const cloudinaryUploads = [];
    const cloudinaryDestroys = [];
    let shouldFailNextDestroy = false;

    let failUploadOnNthCall = null;
    let uploadCallCount = 0;

    const origUploadStream = cloudinary.uploader.upload_stream;
    const origDestroy = cloudinary.uploader.destroy;
    const origSave = Task.prototype.save;
    const origFind = Task.find;
    const origFindOne = Task.findOne;
    const origFindOneAndDelete = Task.findOneAndDelete;

    cloudinary.uploader.upload_stream = (options, cb) => {
        const chunks = [];
        return {
            on() {},
            end(buf) {
                if (buf) chunks.push(buf);
                uploadCallCount += 1;
                if (failUploadOnNthCall === uploadCallCount) {
                    cb({ message: "Simulated upload failure", http_code: 500 });
                    return;
                }
                const total = Buffer.concat(chunks);
                const publicId = `${options.folder}/${options.public_id}`;
                const format =
                    options.resource_type === "image"
                        ? "png"
                        : options.public_id.split(".").pop();
                cloudinaryUploads.push({
                    options,
                    publicId,
                    bytes: total.length,
                });
                cb(null, {
                    public_id: publicId,
                    secure_url: `https://res.cloudinary.com/demo-cloud/${options.resource_type}/upload/${publicId}${options.resource_type === "image" ? ".png" : ""}`,
                    bytes: total.length,
                    format,
                    created_at: new Date().toISOString(),
                });
            },
        };
    };

    cloudinary.uploader.destroy = async (publicId, options) => {
        cloudinaryDestroys.push({ publicId, options });
        if (shouldFailNextDestroy) {
            shouldFailNextDestroy = false;
            throw new Error("Simulated Cloudinary outage");
        }
        return { result: "ok" };
    };

    Task.prototype.save = async function saveStub() {
        await this.validate();
        store.set(String(this._id), this);
        return this;
    };

    Task.find = async (query) => {
        const results = [];
        for (const doc of store.values()) {
            if (String(doc.userId) === String(query.userId)) {
                results.push(doc);
            }
        }
        return results;
    };

    Task.findOne = async (query) => {
        const doc = store.get(String(query._id));
        if (!doc) return null;
        if (String(doc.userId) !== String(query.userId)) return null;
        return doc;
    };

    Task.findOneAndDelete = async (query) => {
        const doc = store.get(String(query._id));
        if (!doc) return null;
        if (String(doc.userId) !== String(query.userId)) return null;
        store.delete(String(query._id));
        return doc;
    };

    const { server, baseUrl } = await createTestServer();

    t.after(async () => {
        cloudinary.uploader.upload_stream = origUploadStream;
        cloudinary.uploader.destroy = origDestroy;
        Task.prototype.save = origSave;
        Task.find = origFind;
        Task.findOne = origFindOne;
        Task.findOneAndDelete = origFindOneAndDelete;

        for (const [k, v] of Object.entries(prevEnv)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }

        await new Promise((resolve) => server.close(resolve));
    });

    // 1. Unauthenticated request is rejected
    const unauthRes = await fetch(`${baseUrl}/api/task`, { method: "POST" });
    assert.equal(unauthRes.status, 401);

    // 2. Invalid task fields reject BEFORE uploading to Cloudinary
    const invalidTaskForm = new FormData();
    invalidTaskForm.append("owner", "Hariharan");
    invalidTaskForm.append(
        "attachments",
        new Blob(["%PDF-1.4"], { type: "application/pdf" }),
        "doc.pdf"
    );
    const invalidTaskRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}` },
        body: invalidTaskForm,
    });
    assert.equal(invalidTaskRes.status, 400);
    assert.equal(cloudinaryUploads.length, 0);

    // 3. Unsupported file type is rejected
    const badFileForm = new FormData();
    badFileForm.append("title", "Bad file task");
    badFileForm.append("owner", "Hariharan");
    badFileForm.append(
        "attachments",
        new Blob(["console.log(1)"], { type: "application/javascript" }),
        "script.js"
    );
    const badFileRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}` },
        body: badFileForm,
    });
    assert.equal(badFileRes.status, 400);
    assert.equal(cloudinaryUploads.length, 0);

    // 4. Oversized file (> 1 MB in this test) is rejected with 413
    const bigForm = new FormData();
    bigForm.append("title", "Large file task");
    bigForm.append("owner", "Hariharan");
    bigForm.append(
        "attachments",
        new Blob([Buffer.alloc(1024 * 1024 + 100, 0x41)], {
            type: "text/plain",
        }),
        "large.txt"
    );
    const bigRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}` },
        body: bigForm,
    });
    assert.equal(bigRes.status, 413);
    assert.equal(cloudinaryUploads.length, 0);

    // 5. Create task with both an image and a PDF document
    const validForm = new FormData();
    validForm.append("title", "Quarterly Report");
    validForm.append("description", "Review attached files");
    validForm.append("owner", "Hariharan");
    validForm.append("status", "To do");
    validForm.append(
        "attachments",
        new Blob(["%PDF-1.4 report content"], { type: "application/pdf" }),
        "../secret/../Q1 Report.pdf"
    );
    validForm.append(
        "attachments",
        new Blob(["fake-png-bytes"], { type: "image/png" }),
        "chart.png"
    );

    const createRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}` },
        body: validForm,
    });
    assert.equal(createRes.status, 201);
    const createdTask = await createRes.json();
    assert.equal(createdTask.attachments.length, 2);

    const pdfAtt = createdTask.attachments[0];
    const pngAtt = createdTask.attachments[1];
    assert.equal(pdfAtt.resourceType, "raw");
    assert.equal(pngAtt.resourceType, "image");
    assert.ok(pdfAtt.publicId.startsWith(`pulse-ai/tasks/${userA}/`));
    assert.ok(!pdfAtt.publicId.includes(".."));
    assert.ok(pdfAtt.secureUrl.startsWith("https://"));

    // 6. Another user (userB) CANNOT modify or attach files to userA's task
    const hijackForm = new FormData();
    hijackForm.append("title", "Hijacked");
    hijackForm.append(
        "attachments",
        new Blob(["hi"], { type: "text/plain" }),
        "note.txt"
    );
    const uploadsBeforeHijack = cloudinaryUploads.length;
    const hijackRes = await fetch(`${baseUrl}/api/task/${createdTask._id}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${tokenB}` },
        body: hijackForm,
    });
    assert.equal(hijackRes.status, 404);
    assert.equal(cloudinaryUploads.length, uploadsBeforeHijack);

    // 7. UserA removes PDF attachment via PUT; Cloudinary destroy receives resource_type: "raw"
    const updateRes = await fetch(`${baseUrl}/api/task/${createdTask._id}`, {
        method: "PUT",
        headers: {
            Authorization: `Bearer ${tokenA}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            status: "Complete",
            removeAttachmentIds: [pdfAtt._id],
        }),
    });
    assert.equal(updateRes.status, 200);
    const updateBody = await updateRes.json();
    assert.equal(updateBody.updatedtask.status, "Complete");
    assert.equal(updateBody.updatedtask.attachments.length, 1);
    assert.equal(cloudinaryDestroys.length, 1);
    assert.equal(cloudinaryDestroys[0].publicId, pdfAtt.publicId);
    assert.equal(cloudinaryDestroys[0].options.resource_type, "raw");

    // 8. Rollback partial Cloudinary uploads when one of multiple uploads fails
    const destroysBeforeRollback = cloudinaryDestroys.length;
    const uploadsBeforeRollback = cloudinaryUploads.length;
    uploadCallCount = 0;
    failUploadOnNthCall = 2;
    const rollbackForm = new FormData();
    rollbackForm.append("title", "Rollback Test");
    rollbackForm.append("owner", "Hariharan");
    rollbackForm.append(
        "attachments",
        new Blob(["first-file"], { type: "text/plain" }),
        "first.txt"
    );
    rollbackForm.append(
        "attachments",
        new Blob(["second-file"], { type: "text/plain" }),
        "second.txt"
    );
    const rollbackRes = await fetch(`${baseUrl}/api/task`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokenA}` },
        body: rollbackForm,
    });
    assert.equal(rollbackRes.status, 502);
    assert.equal(cloudinaryUploads.length, uploadsBeforeRollback + 1);
    assert.equal(cloudinaryDestroys.length, destroysBeforeRollback + 1);
    assert.equal(
        cloudinaryDestroys[destroysBeforeRollback].publicId,
        cloudinaryUploads[uploadsBeforeRollback].publicId
    );
    failUploadOnNthCall = null;

    // 9. Delete task cleans up remaining attachment (even if Cloudinary throws, DB remains clean)
    const destroysBeforeDelete = cloudinaryDestroys.length;
    shouldFailNextDestroy = true;
    const origConsoleError = console.error;
    const loggedErrors = [];
    console.error = (...args) => loggedErrors.push(args.join(" "));
    try {
        const delRes = await fetch(`${baseUrl}/api/task/${createdTask._id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${tokenA}` },
        });
        assert.equal(delRes.status, 200);
        assert.equal(store.has(String(createdTask._id)), false);
        assert.equal(cloudinaryDestroys.length, destroysBeforeDelete + 1);
        assert.equal(cloudinaryDestroys[destroysBeforeDelete].publicId, pngAtt.publicId);
        assert.equal(cloudinaryDestroys[destroysBeforeDelete].options.resource_type, "image");
        assert.ok(
            loggedErrors.some((msg) =>
                msg.includes("Failed to delete Cloudinary attachment")
            )
        );
    } finally {
        console.error = origConsoleError;
    }
});

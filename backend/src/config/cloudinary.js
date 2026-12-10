import crypto from "node:crypto";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import logger from "./logger.js";

const CLOUDINARY_BASE_FOLDER = "pulse-ai/tasks";
const DEFAULT_CLOUDINARY_TIMEOUT_MS = 300000;

const getCloudinaryTimeoutMs = () => {
    const parsed = Number.parseInt(process.env.CLOUDINARY_TIMEOUT_MS, 10);
    return Number.isFinite(parsed) && parsed > 0
        ? parsed
        : DEFAULT_CLOUDINARY_TIMEOUT_MS;
};

/**
 * Reads Cloudinary credentials dynamically so ESM import order never precedes env loading.
 */
const getCloudinaryCredentials = () => ({
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || "",
    apiKey: process.env.CLOUDINARY_API_KEY?.trim() || "",
    apiSecret: process.env.CLOUDINARY_API_SECRET?.trim() || "",
});

export const isCloudinaryConfigured = () => {
    const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
    return Boolean(cloudName && apiKey && apiSecret);
};

export const getConfiguredCloudinary = () => {
    const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
    if (!cloudName || !apiKey || !apiSecret) {
        const err = new Error(
            "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET."
        );
        err.statusCode = 503;
        throw err;
    }

    cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
    });

    return cloudinary;
};

const sanitizeSegment = (value) =>
    String(value || "")
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, "");

const sanitizeBaseName = (originalName) => {
    const parsed = path.parse(String(originalName || "attachment"));
    const cleaned = parsed.name
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 50);

    return cleaned || "attachment";
};

/**
 * Uploads an in-memory file buffer to Cloudinary and returns normalized metadata for Task.attachments.
 */
export const uploadAttachmentBuffer = async ({
    buffer,
    originalName,
    mimeType,
    size,
    extension,
    resourceType,
    userId,
}) => {
    const cloudinaryClient = getConfiguredCloudinary();
    const safeUserId = sanitizeSegment(userId);
    const folder = safeUserId
        ? `${CLOUDINARY_BASE_FOLDER}/${safeUserId}`
        : CLOUDINARY_BASE_FOLDER;

    const uniqueSuffix = crypto.randomUUID().slice(0, 8);
    const baseName = sanitizeBaseName(originalName);
    const ext = sanitizeSegment(extension).toLowerCase();
    // Raw resources retain their extension in public_id so secure_url preserves the file type.
    const publicId =
        resourceType === "raw" && ext
            ? `${baseName}-${uniqueSuffix}.${ext}`
            : `${baseName}-${uniqueSuffix}`;

    const timeoutMs = getCloudinaryTimeoutMs();

    const uploadResult = await new Promise((resolve, reject) => {
        let isSettled = false;
        const settleResolve = (value) => {
            if (isSettled) return;
            isSettled = true;
            resolve(value);
        };
        const settleReject = (err) => {
            if (isSettled) return;
            isSettled = true;
            reject(err);
        };

        logger.info("[CLOUDINARY] starting upload_stream", {
            originalName,
            resourceType,
            folder,
            publicId,
            bufferBytes: buffer?.length ?? 0,
            timeoutMs,
        });

        const stream = cloudinaryClient.uploader.upload_stream(
            {
                folder,
                public_id: publicId,
                resource_type: resourceType,
                overwrite: false,
                unique_filename: false,
                timeout: timeoutMs,
            },
            (error, result) => {
                if (error) {
                    logger.error("[CLOUDINARY] upload failed", {
                        originalName,
                        errorMessage: error?.message,
                        httpCode: error?.http_code,
                    });
                    settleReject(error);
                    return;
                }
                logger.info("[CLOUDINARY] upload completed", {
                    publicId: result?.public_id,
                    resourceType: result?.resource_type,
                    bytes: result?.bytes,
                });
                settleResolve(result);
            }
        );

        stream.on("error", (streamErr) => {
            logger.error("[CLOUDINARY] upload_stream error", {
                originalName,
                message: streamErr?.message,
            });
            settleReject(streamErr);
        });
        stream.end(buffer);
    });

    return {
        originalName: String(originalName || "attachment").trim(),
        publicId: uploadResult.public_id,
        secureUrl: uploadResult.secure_url,
        resourceType,
        format: uploadResult.format || ext || "",
        mimeType,
        size: typeof uploadResult.bytes === "number" ? uploadResult.bytes : size,
        uploadedAt: uploadResult.created_at
            ? new Date(uploadResult.created_at)
            : new Date(),
    };
};

/**
 * Deletes a list of Cloudinary attachments using each attachment's stored resourceType.
 * Returns summary with any failures instead of aborting remaining deletions.
 */
export const deleteCloudinaryAttachments = async (attachments = []) => {
    if (!Array.isArray(attachments) || attachments.length === 0) {
        return { deletedCount: 0, failures: [] };
    }

    if (!isCloudinaryConfigured()) {
        return {
            deletedCount: 0,
            failures: attachments.map((att) => ({
                publicId: att.publicId,
                resourceType: att.resourceType,
                reason: "Cloudinary credentials are not configured",
            })),
        };
    }

    const cloudinaryClient = getConfiguredCloudinary();

    const results = await Promise.allSettled(
        attachments.map((att) =>
            cloudinaryClient.uploader.destroy(att.publicId, {
                resource_type: att.resourceType || "raw",
                invalidate: true,
            })
        )
    );

    const failures = [];
    let deletedCount = 0;

    results.forEach((outcome, index) => {
        const target = attachments[index];
        if (outcome.status === "rejected") {
            failures.push({
                publicId: target.publicId,
                resourceType: target.resourceType,
                reason: outcome.reason?.message || "Cloudinary destroy failed",
            });
            return;
        }

        const destroyResult = outcome.value?.result;
        if (destroyResult === "ok" || destroyResult === "not found") {
            deletedCount += 1;
        } else {
            failures.push({
                publicId: target.publicId,
                resourceType: target.resourceType,
                reason: `Unexpected Cloudinary destroy result: ${destroyResult || "unknown"}`,
            });
        }
    });

    return { deletedCount, failures };
};

import path from "node:path";
import multer from "multer";
import logger from "../config/logger.js";

const DEFAULT_MAX_FILE_SIZE_MB = 10;
const DEFAULT_MAX_ATTACHMENTS_PER_TASK = 5;

export const ALLOWED_FILE_TYPES = {
    pdf: {
        mimeTypes: ["application/pdf"],
        resourceType: "raw",
    },
    doc: {
        mimeTypes: ["application/msword"],
        resourceType: "raw",
    },
    docx: {
        mimeTypes: [
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ],
        resourceType: "raw",
    },
    xls: {
        mimeTypes: ["application/vnd.ms-excel"],
        resourceType: "raw",
    },
    xlsx: {
        mimeTypes: [
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ],
        resourceType: "raw",
    },
    ppt: {
        mimeTypes: ["application/vnd.ms-powerpoint"],
        resourceType: "raw",
    },
    pptx: {
        mimeTypes: [
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ],
        resourceType: "raw",
    },
    txt: {
        mimeTypes: ["text/plain"],
        resourceType: "raw",
    },
    csv: {
        mimeTypes: [
            "text/csv",
            "application/csv",
            "application/vnd.ms-excel",
            "text/plain",
        ],
        resourceType: "raw",
    },
    jpg: {
        mimeTypes: ["image/jpeg"],
        resourceType: "image",
    },
    jpeg: {
        mimeTypes: ["image/jpeg"],
        resourceType: "image",
    },
    png: {
        mimeTypes: ["image/png"],
        resourceType: "image",
    },
    webp: {
        mimeTypes: ["image/webp"],
        resourceType: "image",
    },
};

export const getMaxFileSizeMB = () => {
    const parsed = Number(process.env.MAX_FILE_SIZE_MB);
    return Number.isFinite(parsed) && parsed > 0
        ? parsed
        : DEFAULT_MAX_FILE_SIZE_MB;
};

export const getMaxFileSizeBytes = () =>
    Math.floor(getMaxFileSizeMB() * 1024 * 1024);

export const getMaxAttachmentsPerTask = () => {
    const parsed = Number.parseInt(process.env.MAX_ATTACHMENTS_PER_TASK, 10);
    return Number.isFinite(parsed) && parsed > 0
        ? parsed
        : DEFAULT_MAX_ATTACHMENTS_PER_TASK;
};

/**
 * Validates both file extension and MIME type against the allow-list.
 */
export const validateUploadedFile = (file) => {
    const ext = path
        .extname(file?.originalname || "")
        .slice(1)
        .toLowerCase();

    if (!ext || !Object.hasOwn(ALLOWED_FILE_TYPES, ext)) {
        const err = new Error(
            `Unsupported file type${ext ? ` (.${ext})` : ""}. Allowed types: ${Object.keys(
                ALLOWED_FILE_TYPES
            )
                .map((item) => `.${item}`)
                .join(", ")}.`
        );
        err.statusCode = 400;
        throw err;
    }

    const mimeType = String(file?.mimetype || "")
        .split(";")[0]
        .trim()
        .toLowerCase();

    const spec = ALLOWED_FILE_TYPES[ext];
    if (!mimeType || !spec.mimeTypes.includes(mimeType)) {
        const err = new Error(
            `File "${file.originalname}" has unsupported MIME type "${
                mimeType || "unknown"
            }" for .${ext} files.`
        );
        err.statusCode = 400;
        throw err;
    }

    return {
        extension: ext,
        mimeType,
        resourceType: spec.resourceType,
    };
};

/**
 * Parses multipart/form-data attachments when present, passing JSON requests straight through.
 */
export const parseTaskAttachments = (req, res, next) => {
    req.uploadedFiles = [];

    if (!req.is("multipart/form-data")) {
        return next();
    }

    const maxSizeBytes = getMaxFileSizeBytes();
    const maxSizeMB = getMaxFileSizeMB();
    const maxFiles = getMaxAttachmentsPerTask();

    const upload = multer({
        storage: multer.memoryStorage(),
        limits: {
            fileSize: maxSizeBytes,
            files: maxFiles,
        },
        fileFilter: (_req, file, cb) => {
            try {
                const validated = validateUploadedFile(file);
                file.detectedExtension = validated.extension;
                file.normalizedMimeType = validated.mimeType;
                file.cloudinaryResourceType = validated.resourceType;
                cb(null, true);
            } catch (err) {
                cb(err);
            }
        },
    }).fields([
        { name: "attachments", maxCount: maxFiles },
        { name: "attachments[]", maxCount: maxFiles },
        { name: "attachment", maxCount: 1 },
    ]);

    upload(req, res, (err) => {
        if (err) {
            if (err instanceof multer.MulterError) {
                logger.warn("[UPLOAD] multer error", {
                    code: err.code,
                    message: err.message,
                });
                if (err.code === "LIMIT_FILE_SIZE") {
                    return res.status(413).json({
                        message: `File size exceeds the ${maxSizeMB} MB limit.`,
                    });
                }
                if (err.code === "LIMIT_FILE_COUNT") {
                    return res.status(400).json({
                        message: `You can attach at most ${maxFiles} files per task.`,
                    });
                }
                return res.status(400).json({
                    message: err.message || "Invalid file upload.",
                });
            }

            logger.warn("[UPLOAD] invalid file attachment", {
                message: err.message,
                statusCode: err.statusCode,
            });
            return res.status(err.statusCode || 400).json({
                message: err.message || "Invalid file attachment.",
            });
        }

        const filesMap = req.files || {};
        const combined = [
            ...(filesMap.attachments || []),
            ...(filesMap["attachments[]"] || []),
            ...(filesMap.attachment || []),
        ];

        if (combined.length > maxFiles) {
            logger.warn("[UPLOAD] attachment limit exceeded", {
                count: combined.length,
                maxFiles,
            });
            return res.status(400).json({
                message: `You can attach at most ${maxFiles} files per task.`,
            });
        }

        req.uploadedFiles = combined;
        if (combined.length > 0) {
            logger.info("[UPLOAD] files parsed", {
                files: combined.map((file) => ({
                    originalname: file.originalname,
                    mimetype: file.normalizedMimeType || file.mimetype,
                    size: file.size,
                    resourceType: file.cloudinaryResourceType,
                })),
            });
        }
        return next();
    });
};

export const MAX_FILE_SIZE_MB = 10;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_TASK = 5;

export const ALLOWED_EXTENSION_MIMES = {
    pdf: ["application/pdf"],
    doc: ["application/msword"],
    docx: [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    xls: ["application/vnd.ms-excel"],
    xlsx: [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
    ppt: ["application/vnd.ms-powerpoint"],
    pptx: [
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
    txt: ["text/plain"],
    csv: [
        "text/csv",
        "application/csv",
        "application/vnd.ms-excel",
        "text/plain",
    ],
    jpg: ["image/jpeg"],
    jpeg: ["image/jpeg"],
    png: ["image/png"],
    webp: ["image/webp"],
};

export const ALLOWED_ATTACHMENT_ACCEPT = Object.keys(ALLOWED_EXTENSION_MIMES)
    .map((ext) => `.${ext}`)
    .join(",");

export const getFileExtension = (fileName = "") => {
    const parts = String(fileName).split(".");
    return parts.length > 1 ? parts.pop().toLowerCase() : "";
};

export const validateAttachmentFile = (file) => {
    if (!file) {
        return { valid: false, error: "Invalid file selected." };
    }

    const ext = getFileExtension(file.name);
    if (!ext || !Object.hasOwn(ALLOWED_EXTENSION_MIMES, ext)) {
        return {
            valid: false,
            error: `"${file.name}" is not a supported file type. Allowed: ${ALLOWED_ATTACHMENT_ACCEPT}.`,
        };
    }

    const mime = String(file.type || "").split(";")[0].trim().toLowerCase();
    if (mime && !ALLOWED_EXTENSION_MIMES[ext].includes(mime)) {
        return {
            valid: false,
            error: `"${file.name}" has an invalid MIME type (${mime}) for .${ext} files.`,
        };
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
        return {
            valid: false,
            error: `"${file.name}" (${formatFileSize(file.size)}) exceeds the ${MAX_FILE_SIZE_MB} MB limit.`,
        };
    }

    return { valid: true };
};

export const formatFileSize = (bytes) => {
    if (typeof bytes !== "number" || Number.isNaN(bytes) || bytes < 0) {
        return "";
    }
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const isImageAttachment = (attachment) =>
    attachment?.resourceType === "image" ||
    String(attachment?.mimeType || "").startsWith("image/");

export const getAttachmentBadge = (attachment) => {
    const ext =
        attachment?.format || getFileExtension(attachment?.originalName);
    return ext ? String(ext).toUpperCase().slice(0, 5) : "FILE";
};

export const downloadAttachment = async (attachment) => {
    if (!attachment?.secureUrl) return;

    try {
        const response = await fetch(attachment.secureUrl);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = blobUrl;
        link.download = attachment.originalName || "attachment";
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(blobUrl);
    } catch {
        window.open(attachment.secureUrl, "_blank", "noopener,noreferrer");
    }
};

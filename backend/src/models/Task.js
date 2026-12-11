import mongoose from "mongoose";

const attachmentSchema = new mongoose.Schema(
    {
        originalName: {
            type: String,
            required: true,
            trim: true
        },
        publicId: {
            type: String,
            required: true,
            trim: true
        },
        secureUrl: {
            type: String,
            required: true,
            trim: true
        },
        resourceType: {
            type: String,
            enum: ["image", "raw"],
            required: true
        },
        format: {
            type: String,
            default: "",
            trim: true
        },
        mimeType: {
            type: String,
            required: true,
            trim: true
        },
        size: {
            type: Number,
            required: true,
            min: 0
        },
        uploadedAt: {
            type: Date,
            default: Date.now
        }
    },
    { _id: true }
);

const taskSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true
    },
    owner: {
        type: String,
        required: true,
        trim: true
    },
    ownerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: false,
        default: null
    },
    status: {
        type: String,
        enum: ['To do', 'Complete'],
        default: "To do"
    },
    description: {
        type: String,
        required: false
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    workspaceId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Workspace",
        required: false
    },
    visibility: {
        type: String,
        enum: ["personal", "collaborate"],
        default: "personal"
    },
    attachments: {
        type: [attachmentSchema],
        default: []
    }
});

const Task = mongoose.model("Task", taskSchema, "tasks");

export default Task;
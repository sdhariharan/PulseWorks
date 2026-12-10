import mongoose from "mongoose";

const workspaceUserMapSchema = new mongoose.Schema({

    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    workspaceId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Workspace",
        required: true
    },

    role: {
        type: String,
        enum: ["admin", "member"],
        default: "member",
        required: true
    }

});

workspaceUserMapSchema.index(
    { userId: 1, workspaceId: 1 },
    { unique: true }
);

const WorkspaceUserMap = mongoose.model(
    "WorkspaceUserMap",
    workspaceUserMapSchema,
    "workspaceusermaps"
);

export default WorkspaceUserMap;
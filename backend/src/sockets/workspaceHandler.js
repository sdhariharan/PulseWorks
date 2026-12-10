import mongoose from "mongoose";
import WorkspaceUserMap from "../models/WorkspaceUserMap.js";

const workspaceHandler = (io) => {

    // 1. JOIN WORKSPACE ROOM
    const joinRoom = async (socket, workspaceId) => {

        if (!mongoose.isValidObjectId(workspaceId)) {
            throw new Error("Invalid workspace ID");
        }

        const userId = socket.user.userId;

        const membership = await WorkspaceUserMap.findOne({
            userId,
            workspaceId
        });

        if (!membership) {
            throw new Error("User is not a member of this workspace");
        }

        const roomName = `workspace:${workspaceId}`;

        await socket.join(roomName);

        return roomName;
    };


    // 2. LEAVE WORKSPACE ROOM
    const leaveRoom = async (socket, workspaceId) => {

        if (!mongoose.isValidObjectId(workspaceId)) {
            throw new Error("Invalid workspace ID");
        }

        const roomName = `workspace:${workspaceId}`;

        await socket.leave(roomName);

        return roomName;
    };


    // 3. BROADCAST WORKSPACE EVENT
    const broadcastEvent = (workspaceId, event, data) => {

        const roomName = `workspace:${workspaceId}`;

        io.to(roomName).emit(event, data);

    };


    // 4. ADD ALL CONNECTED USER SOCKETS TO WORKSPACE ROOM
    const addUserToRoom = async (userId, workspaceId) => {

        if (
            !mongoose.isValidObjectId(userId) ||
            !mongoose.isValidObjectId(workspaceId)
        ) {
            throw new Error("Invalid user ID or workspace ID");
        }

        // Verify that the user is actually a workspace member
        const membership = await WorkspaceUserMap.findOne({
            userId,
            workspaceId
        });

        if (!membership) {
            throw new Error("User is not a member of this workspace");
        }

        const userRoom = `user:${userId}`;
        const workspaceRoom = `workspace:${workspaceId}`;

        // Move all connected sockets belonging to this user
        // into the workspace room
        await io.in(userRoom).socketsJoin(workspaceRoom);

        return workspaceRoom;
    };


    return {
        joinRoom,
        leaveRoom,
        broadcastEvent,
        addUserToRoom
    };

};

export default workspaceHandler;
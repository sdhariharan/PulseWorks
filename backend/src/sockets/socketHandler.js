import logger from "../config/logger.js";

const SERVER_ONLY_TASK_EVENTS = new Set([
    "task_created",
    "task_updated",
    "task_deleted",
]);

const socketHandler = (io, workspaceSockets) => {

    const {
        joinRoom,
        leaveRoom,
        broadcastEvent
    } = workspaceSockets;


    io.on("connection", async (socket) => {

        logger.info("User connected", { socketId: socket.id });

        const userId = socket.user.userId;

        // 1. CREATE PERSONAL USER ROOM
        const userRoom = `user:${userId}`;

        await socket.join(userRoom);

        logger.info("User joined personal room", {
            userId,
            room: userRoom,
        });


        // 2. JOIN WORKSPACE
        socket.on("join_workspace", async (workspaceId) => {

            try {

                await joinRoom(socket, workspaceId);

                socket.emit("workspace_joined", {
                    workspaceId,
                    message: "Successfully joined workspace"
                });

                logger.info("User joined workspace room", {
                    userId,
                    workspaceId,
                });

            } catch (error) {

                logger.warn("Failed to join workspace room", {
                    userId,
                    workspaceId,
                    error: error.message,
                });

                socket.emit("workspace_error", {
                    message: error.message
                });

            }

        });


        // 3. LEAVE WORKSPACE
        socket.on("leave_workspace", async (workspaceId) => {

            try {

                await leaveRoom(socket, workspaceId);

                socket.emit("workspace_left", {
                    workspaceId,
                    message: "Successfully left workspace"
                });

            } catch (error) {

                logger.warn("Failed to leave workspace room", {
                    userId,
                    workspaceId,
                    error: error.message,
                });

                socket.emit("workspace_error", {
                    message: error.message
                });

            }

        });


        // 4. BROADCAST WORKSPACE EVENT
        socket.on("workspace_broadcast", async (data) => {

            try {

                const { workspaceId, event, payload } = data || {};

                if (
                    typeof event !== "string" ||
                    !event.trim() ||
                    !payload ||
                    typeof payload !== "object" ||
                    Array.isArray(payload)
                ) {
                    throw new Error("Invalid broadcast data");
                }

                if (SERVER_ONLY_TASK_EVENTS.has(event.trim())) {
                    throw new Error(
                        "Task events cannot be broadcast directly by clients"
                    );
                }

                // Verify membership before broadcasting
                await joinRoom(socket, workspaceId);

                broadcastEvent(workspaceId, event, {
                    ...payload,
                    sender: userId
                });

            } catch (error) {

                logger.warn("Workspace broadcast rejected", {
                    userId,
                    workspaceId: data?.workspaceId,
                    event: data?.event,
                    error: error.message,
                });

                socket.emit("workspace_error", {
                    message: error.message
                });

            }

        });


        // 5. DISCONNECT
        socket.on("disconnect", () => {

            logger.info("User disconnected", {
                socketId: socket.id,
                userId,
            });

        });

    });

};

export default socketHandler;
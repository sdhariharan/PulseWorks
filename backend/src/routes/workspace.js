import { Router } from "express";
import mongoose from "mongoose";

import Workspace from "../models/Workspace.js";
import WorkspaceUserMap from "../models/WorkspaceUserMap.js";
import User from "../models/User.js";
import Task from "../models/Task.js";
import logger from "../config/logger.js";

const router = Router();


// --------------------------------------------------
// GET ALL WORKSPACES FOR AUTHENTICATED USER
// --------------------------------------------------

router.get("/", async (req, res) => {

    const userId = req.user.userId;

    try {

        const memberships = await WorkspaceUserMap.find({ userId }).lean();

        if (memberships.length === 0) {
            logger.info("Fetched workspaces", { userId, count: 0 });
            return res.json({ workspaces: [] });
        }

        const workspaceIds = memberships.map((m) => m.workspaceId);

        const roleByWorkspaceId = new Map(
            memberships.map((m) => [String(m.workspaceId), m.role])
        );

        const [workspaceDocs, memberCounts, taskCounts] = await Promise.all([

            Workspace.find({ _id: { $in: workspaceIds } })
                .sort({ createdAt: -1 })
                .lean(),

            WorkspaceUserMap.aggregate([
                {
                    $match: {
                        workspaceId: { $in: workspaceIds }
                    }
                },
                {
                    $group: {
                        _id: "$workspaceId",
                        count: { $sum: 1 }
                    }
                }
            ]),

            Task.aggregate([
                {
                    $match: {
                        visibility: "collaborate",
                        workspaceId: { $in: workspaceIds }
                    }
                },
                {
                    $group: {
                        _id: "$workspaceId",
                        count: { $sum: 1 }
                    }
                }
            ])

        ]);

        const memberCountMap = new Map(
            memberCounts.map((item) => [String(item._id), item.count])
        );

        const taskCountMap = new Map(
            taskCounts.map((item) => [String(item._id), item.count])
        );

        const workspaces = workspaceDocs.map((ws) => {

            const idStr = String(ws._id);

            return {
                _id: ws._id,
                id: ws._id,
                name: ws.name,
                role: roleByWorkspaceId.get(idStr),
                memberCount: memberCountMap.get(idStr) ?? 0,
                taskCount: taskCountMap.get(idStr) ?? 0,
                createdBy: ws.createdBy,
                createdAt: ws.createdAt
            };

        });

        logger.info("Fetched workspaces", {
            userId,
            count: workspaces.length,
        });

        return res.json({ workspaces });

    } catch (err) {

        logger.error("Fetch workspaces error", {
            userId,
            error: err?.message || String(err),
            stack: err?.stack,
        });

        return res.status(500).json({
            message: "Failed to fetch workspaces"
        });

    }

});


// --------------------------------------------------
// GET WORKSPACE MEMBERS
// ONLY WORKSPACE MEMBERS CAN VIEW MEMBERS
// --------------------------------------------------

router.get("/:workspaceId/members", async (req, res) => {

    const { workspaceId } = req.params;
    const userId = req.user.userId;

    try {

        if (!mongoose.isValidObjectId(workspaceId)) {
            logger.warn("Fetch workspace members failed: invalid workspace ID", {
                workspaceId,
                userId,
            });
            return res.status(400).json({
                message: "Invalid workspace ID"
            });

        }

        const workspace = await Workspace.findById(workspaceId).lean();

        if (!workspace) {
            logger.warn("Fetch workspace members failed: workspace not found", {
                workspaceId,
                userId,
            });
            return res.status(404).json({
                message: "Workspace not found"
            });

        }

        const requesterMembership = await WorkspaceUserMap.findOne({
            userId,
            workspaceId
        }).lean();

        if (!requesterMembership) {
            logger.warn("Fetch workspace members forbidden: user is not a member", {
                workspaceId,
                userId,
            });
            return res.status(403).json({
                message: "You are not a member of this workspace"
            });

        }

        const memberMappings = await WorkspaceUserMap.find({ workspaceId })
            .populate("userId", "name email avatar")
            .lean();

        const members = memberMappings.map((mapping) => {

            const user =
                mapping.userId && typeof mapping.userId === "object"
                    ? mapping.userId
                    : null;

            return {
                userId: user?._id ?? mapping.userId ?? null,
                mappingId: mapping._id,
                name: user?.name || (user ? "" : "Unknown User"),
                email: user?.email || "",
                avatar: user?.avatar || "",
                isMissing: !user,
                role: mapping.role,
                workspaceId: mapping.workspaceId
            };

        });

        logger.info("Fetched workspace members", {
            workspaceId,
            userId,
            count: members.length,
        });

        return res.json({
            workspaceId,
            currentUserRole: requesterMembership.role,
            members
        });

    } catch (err) {

        logger.error("Fetch workspace members error", {
            workspaceId,
            userId,
            error: err?.message || String(err),
            stack: err?.stack,
        });

        return res.status(500).json({
            message: "Failed to fetch workspace members"
        });

    }

});


// --------------------------------------------------
// CREATE WORKSPACE
// CREATOR AUTOMATICALLY BECOMES ADMIN
// --------------------------------------------------

router.post("/", async (req, res) => {

    const { name } = req.body || {};
    const userId = req.user.userId;

    if (!name || typeof name !== "string" || !name.trim()) {
        logger.warn("Workspace creation failed: workspace name is required", {
            userId,
        });
        return res.status(400).json({
            message: "Workspace name is required"
        });

    }

    let createdWorkspace;

    try {

        createdWorkspace = await Workspace.create({
            name: name.trim(),
            createdBy: userId
        });

        try {

            await WorkspaceUserMap.create({
                userId,
                workspaceId: createdWorkspace._id,
                role: "admin"
            });

        } catch (mappingError) {

            await Workspace.findByIdAndDelete(createdWorkspace._id);

            throw mappingError;

        }

        logger.info("Workspace created", {
            workspaceId: String(createdWorkspace._id),
            userId,
        });

        return res.status(201).json({
            message: "Workspace created successfully",
            workspace: createdWorkspace
        });

    } catch (err) {

        logger.error("Workspace creation error", {
            userId,
            error: err?.message || String(err),
            stack: err?.stack,
        });

        return res.status(500).json({
            message: "Failed to create workspace"
        });

    }

});


// --------------------------------------------------
// ADD MEMBER TO WORKSPACE
// ONLY ADMIN CAN ADD MEMBERS
// --------------------------------------------------

router.post("/:workspaceId", async (req, res) => {

    const { workspaceId } = req.params;
    const { email } = req.body || {};

    const adminId = req.user.userId;

    try {

        // STEP 1: VALIDATE WORKSPACE ID

        if (!mongoose.isValidObjectId(workspaceId)) {
            logger.warn("Add workspace member failed: invalid workspace ID", {
                workspaceId,
                adminId,
            });
            return res.status(400).json({
                message: "Invalid workspace ID"
            });

        }


        // STEP 2: VALIDATE EMAIL

        if (!email || typeof email !== "string" || !email.trim()) {
            logger.warn("Add workspace member failed: email is required", {
                workspaceId,
                adminId,
            });
            return res.status(400).json({
                message: "Email is required"
            });

        }

        const normalizedEmail = email.trim().toLowerCase();


        // STEP 3: VERIFY WORKSPACE EXISTS

        const workspace = await Workspace.findById(workspaceId);

        if (!workspace) {
            logger.warn("Add workspace member failed: workspace not found", {
                workspaceId,
                adminId,
            });
            return res.status(404).json({
                message: "Workspace not found"
            });

        }


        // STEP 4: VERIFY REQUESTER IS ADMIN

        const adminMembership = await WorkspaceUserMap.findOne({
            userId: adminId,
            workspaceId,
            role: "admin"
        });

        if (!adminMembership) {
            logger.warn("Add workspace member forbidden: requester is not admin", {
                workspaceId,
                adminId,
            });
            return res.status(403).json({
                message: "Only workspace admins can add members"
            });

        }


        // STEP 5: FIND USER USING EMAIL

        const newUser = await User.findOne({
            email: normalizedEmail
        }).select("_id name email avatar");

        if (!newUser) {
            logger.warn("Add workspace member failed: user not found", {
                workspaceId,
                adminId,
                email: normalizedEmail,
            });
            return res.status(404).json({
                message: "No registered user found with this email"
            });

        }


        // STEP 6: CHECK EXISTING MEMBERSHIP

        const existingMembership = await WorkspaceUserMap.findOne({
            userId: newUser._id,
            workspaceId
        });

        if (existingMembership) {
            logger.warn("Add workspace member failed: user already a member", {
                workspaceId,
                adminId,
                memberId: String(newUser._id),
            });
            return res.status(409).json({
                message: "User is already a member of this workspace"
            });

        }


        // STEP 7: ADD USER AS MEMBER

        const newMembership = await WorkspaceUserMap.create({
            userId: newUser._id,
            workspaceId,
            role: "member"
        });


        // STEP 8: ADD USER'S CONNECTED SOCKETS TO WORKSPACE ROOM

        try {

            await req.workspaceSockets.addUserToRoom(
                newUser._id,
                workspaceId
            );

            logger.info("User joined workspace room", {
                userId: String(newUser._id),
                workspaceId,
            });

        } catch (socketError) {

            // Membership is already saved in MongoDB.
            // Socket synchronization failure should not undo membership.

            logger.error("Workspace room synchronization error", {
                workspaceId,
                userId: String(newUser._id),
                error: socketError?.message || String(socketError),
            });

        }


        // STEP 9: SEND RESPONSE

        logger.info("Member added to workspace", {
            workspaceId,
            memberId: String(newUser._id),
            addedBy: adminId,
        });

        return res.status(201).json({

            message: "Member added successfully",

            member: {
                userId: newUser._id,
                name: newUser.name || "",
                email: newUser.email,
                avatar: newUser.avatar || "",
                role: newMembership.role,
                workspaceId: newMembership.workspaceId
            }

        });

    } catch (err) {

        // HANDLE DUPLICATE MEMBERSHIP

        if (err.code === 11000) {
            logger.warn("Add workspace member failed: duplicate membership", {
                workspaceId,
                adminId,
            });
            return res.status(409).json({
                message: "User is already a member of this workspace"
            });

        }

        logger.error("Add workspace member error", {
            workspaceId,
            adminId,
            error: err?.message || String(err),
            stack: err?.stack,
        });

        return res.status(500).json({
            message: "Failed to add workspace member"
        });

    }

});


export default router;
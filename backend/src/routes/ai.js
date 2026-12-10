import { Router } from "express";
import mongoose from "mongoose";
import { generateContent } from "../ai/gemini-test.js";
import Task from "../models/Task.js";
import WorkspaceUserMap from "../models/WorkspaceUserMap.js";
import logger from "../config/logger.js";

const router = Router();

const buildPrompt = (description, customPrompt) => {
    if (customPrompt) {
        return `
Task description:
${description}

User instruction:
${customPrompt}

Provide a helpful response to the user instruction based on the task description above.
`;
    }

    return `
Analyse the following task:

${description}

Provide useful analysis and suggestions for completing this task.
`;
};

router.post("/analyse/:taskId", async (req, res) => {
    const { taskId } = req.params;
    const userId = req.user?.userId;

    if (!taskId || !mongoose.isValidObjectId(taskId)) {
        logger.warn("AI analysis failed: invalid task ID", { taskId, userId });
        return res.status(400).json({
            message: "Invalid task ID",
        });
    }

    const rawPrompt = req.body?.prompt;
    if (rawPrompt !== undefined && rawPrompt !== null && typeof rawPrompt !== "string") {
        logger.warn("AI analysis failed: prompt must be a string", { taskId, userId });
        return res.status(400).json({
            message: "Prompt must be a string",
        });
    }

    const customPrompt = typeof rawPrompt === "string" ? rawPrompt.trim() : "";

    try {
        const task = await Task.findById(taskId).lean();

        if (!task) {
            logger.warn("AI analysis failed: task not found", { taskId, userId });
            return res.status(404).json({
                message: "Task not found",
            });
        }

        const hasAccess =
            task.visibility === "personal"
                ? String(task.userId) === String(req.user.userId)
                : Boolean(
                      task.workspaceId &&
                          (await WorkspaceUserMap.findOne({
                              userId: req.user.userId,
                              workspaceId: task.workspaceId,
                          }).lean())
                  );

        if (!hasAccess) {
            logger.warn("AI analysis forbidden: user lacks access to task", {
                taskId,
                userId,
            });
            return res.status(403).json({
                message: "You do not have permission to analyse this task",
            });
        }

        const description = task.description?.trim();

        if (!description) {
            logger.warn("AI analysis failed: empty task description", {
                taskId,
                userId,
            });
            return res.status(400).json({
                message: "Task description is empty",
            });
        }

        const prompt = buildPrompt(description, customPrompt);
        const reply = await generateContent(prompt);

        if (!reply || !reply.trim()) {
            logger.error("AI task analysis returned empty response", {
                taskId,
                userId,
            });
            return res.status(500).json({
                message: "Failed to generate analysis",
            });
        }

        logger.info("AI task analysis completed", {
            taskId: String(task._id),
            userId,
            hasCustomPrompt: Boolean(customPrompt),
        });

        return res.json({
            taskId: task._id,
            task: description,
            response: reply,
        });
    } catch (err) {
        logger.error("AI task analysis error", {
            taskId,
            userId,
            error: err?.message || String(err),
            stack: err?.stack,
        });

        return res.status(500).json({
            message: "Failed to analyse task. Please try again later.",
        });
    }
});

export default router;
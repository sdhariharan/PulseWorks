export const normalizeTaskStatus = (status) => {
    const lower = status?.toLowerCase();

    return lower === "complete" || lower === "completed"
        ? "Complete"
        : "To do";
};

export const getTaskId = (task) => task?._id ?? task?.id ?? null;

export const upsertTaskById = (tasks, incomingTask) => {
    const incomingId = getTaskId(incomingTask);
    if (!incomingId) return tasks;

    const targetId = String(incomingId);
    let found = false;

    const nextTasks = tasks.map((task) => {
        if (String(getTaskId(task)) === targetId) {
            found = true;
            return incomingTask;
        }
        return task;
    });

    return found ? nextTasks : [...nextTasks, incomingTask];
};

export const removeTaskById = (tasks, taskId) => {
    if (!taskId) return tasks;
    const targetId = String(taskId);
    return tasks.filter((task) => String(getTaskId(task)) !== targetId);
};

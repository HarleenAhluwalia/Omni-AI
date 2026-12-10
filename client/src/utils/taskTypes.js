// What kind of item a task is (tasks.task_type). Only assignments go on the To-Do list by default.
export const TASK_TYPES = [
  ["assignment", "Assignment", "Something you turn in. Shows on your To-Do list."],
  ["exam", "Exam or final", "Calendar only; nothing to submit."],
  ["project", "Project", "Calendar only; nothing to submit."],
  ["study", "Study session", "Calendar only."],
  ["event", "Event", "Calendar only."],
];

// rows saved before the task_type column existed count as assignments
export const taskTypeOf = (task) => task?.task_type || "assignment";

export const taskTypeLabel = (task) =>
  TASK_TYPES.find(([key]) => key === taskTypeOf(task))?.[1] ?? "Assignment";

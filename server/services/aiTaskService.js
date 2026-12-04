// Turns an add_task request from Claude into a saved task for one user.
const supabase = require("../config/supabase");
const { withTaskTypeFallback } = require("../controllers/taskController");

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const PRIORITIES = ["low", "medium", "high"];
const TASK_TYPES = ["assignment", "exam", "project", "study", "event"];
const MAX_TITLE_LENGTH = 120;

const isRealDate = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
};

// Wall-clock date + time in an IANA zone -> UTC ISO string (handles DST).
function zonedTimeToUtc(date, time, timeZone) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);

  const offsetAt = (instant) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
        .formatToParts(new Date(instant))
        .map((p) => [p.type, p.value])
    );
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    return asUtc - instant;
  };

  let utc = wall - offsetAt(wall);
  utc = wall - offsetAt(utc); // second pass settles DST edges
  return new Date(utc).toISOString();
}

const addMinutes = (time, minutes) => {
  const [hh, mm] = time.split(":").map(Number);
  const total = Math.min(hh * 60 + mm + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

// Returns { fields } ready to insert, or { error } in words Claude can relay.
function buildTaskFromToolInput(input, timeZone) {
  const title = typeof input?.title === "string" ? input.title.trim().replace(/\s+/g, " ") : "";
  if (!title) return { error: "A title is required." };
  if (title.length > MAX_TITLE_LENGTH) return { error: `Keep the title under ${MAX_TITLE_LENGTH} characters.` };

  const date = input.date;
  if (typeof date !== "string" || !DATE_PATTERN.test(date) || !isRealDate(date)) {
    return { error: "date must be a real day written as YYYY-MM-DD." };
  }

  const { start_time: start, end_time: end } = input;
  for (const [name, value] of [["start_time", start], ["end_time", end]]) {
    if (value !== undefined && (typeof value !== "string" || !TIME_PATTERN.test(value))) {
      return { error: `${name} must be a 24-hour time written as HH:MM.` };
    }
  }

  if (input.task_type !== undefined && !TASK_TYPES.includes(input.task_type)) {
    return { error: "task_type must be assignment, exam, project, study or event." };
  }

  if (input.priority !== undefined && !PRIORITIES.includes(input.priority)) {
    return { error: "priority must be low, medium or high." };
  }

  const effort = input.estimated_effort_minutes;
  if (effort !== undefined && (!Number.isSafeInteger(effort) || effort <= 0)) {
    return { error: "estimated_effort_minutes must be a positive whole number." };
  }

  const fields = {
    title,
    description:
      typeof input.description === "string" && input.description.trim()
        ? input.description.trim()
        : null,
    priority: input.priority ?? "medium",
    task_type: input.task_type ?? "assignment",
    estimated_effort_minutes: effort ?? null,
  };

  if (!start && !end) {
    // all-day: same convention as the Add Task form (end of the UTC day)
    return { fields: { ...fields, due_date: `${date}T23:59:59Z`, has_due_time: false, start_time: null } };
  }

  const startTime = start ?? null;
  const endTime = end ?? addMinutes(start, effort ?? 60);
  if (startTime && endTime <= startTime) {
    return { error: "end_time must be later than start_time on the same day." };
  }

  return {
    fields: {
      ...fields,
      has_due_time: true,
      due_date: zonedTimeToUtc(date, endTime, timeZone),
      start_time: startTime ? zonedTimeToUtc(date, startTime, timeZone) : null,
    },
  };
}

// Builds the addTask callback askAI uses; created tasks are pushed into `created`.
function makeAddTask({ userId, timeZone, created }) {
  return async (input) => {
    const { fields, error } = buildTaskFromToolInput(input, timeZone);
    if (error) return { ok: false, error };

    const { data, error: dbError } = await withTaskTypeFallback(
      { ...fields, user_id: userId },
      (row) => supabase.from("tasks").insert([row]).select().single()
    );

    if (dbError || !data) return { ok: false, error: "The task could not be saved." };

    created.push(data);
    return {
      ok: true,
      task: { title: data.title, date: input.date, start_time: input.start_time ?? null, end_time: input.end_time ?? null },
    };
  };
}

module.exports = { buildTaskFromToolInput, makeAddTask, zonedTimeToUtc };

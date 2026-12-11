const supabase = require("../config/supabase");
const {
  calculateTaskPriority,
} = require("../services/priorityService");
const {
  resolveAndReschedule,
} = require("../services/schedulingService");
const {
  getDayInTimeZone,
} = require("../services/workloadService");
const {
  EVENTS,
  logSecurityEvent,
  logDatabaseFailure,
  logBackendError,
} = require("../src/utils/securityLogger");

// ---------------------------------------------------------
// CC7.2 monitoring helper.
//
// Task queries are scoped with .eq("user_id", ...), so a task owned by
// someone else and a task that does not exist both come back as "no row".
// The API response stays a plain 404 for both (so it never reveals whether
// another user's task exists), but monitoring must still be able to tell
// them apart. After a 404 this checks, by id only and selecting just the id,
// whether the row exists; if it does, the attempt is an authorization
// violation and AUTH_ACCESS_DENIED is logged.
//
// Never throws and never alters the response already decided by the caller.
// ---------------------------------------------------------
const logIfTaskOwnedByAnotherUser = async (req, taskId) => {
  try {
    const { data } = await supabase
      .from("tasks")
      .select("id")
      .eq("id", taskId)
      .maybeSingle();

    if (data) {
      logSecurityEvent({
        event: EVENTS.AUTH_ACCESS_DENIED,
        reason: "task_not_owned",
        req,
        status: 404,
      });
    }
  } catch {
    // Monitoring must not change the outcome of the request.
  }
};


// ---------------------------------------------------------
// Fields the frontend is allowed to write.
// id, user_id, created_at and updated_at are managed
// separately by the backend/database.
// ---------------------------------------------------------
const WRITABLE_FIELDS = [
  "title",
  "description",
  "due_date",
  "has_due_time",
  "start_time",
  "point_value",
  "estimated_effort_minutes",
  "priority",
  "completion_status",
  "task_type"
];

const VALID_PRIORITIES = [
  "low",
  "medium",
  "high"
];

const VALID_TASK_TYPES = [
  "assignment",
  "exam",
  "project",
  "study",
  "event"
];

// shortcut: until migration 006_task_type.sql is run, the tasks table has no
// task_type column; save without it instead of failing. Remove once migrated.
const isMissingTaskTypeColumn = (error) =>
  Boolean(error) && /task_type/.test(String(error.message || ""));

const withTaskTypeFallback = async (fields, save) => {
  const result = await save(fields);
  if (isMissingTaskTypeColumn(result.error) && "task_type" in fields) {
    const { task_type: _unused, ...withoutType } = fields;
    return save(withoutType);
  }
  return result;
};

const VALID_STATUSES = [
  "not_started",
  "in_progress",
  "completed"
];


const pickWritableFields = (body) => {
  const fields = {};

  for (const key of WRITABLE_FIELDS) {
    if (body[key] !== undefined) {
      fields[key] = body[key];
    }
  }

  return fields;
};

const isValidUuid = (value) => {
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  return uuidPattern.test(value);
};


// ---------------------------------------------------------
// Validate Task fields.
// ---------------------------------------------------------
const validateFields = (fields) => {
  if (
    fields.task_type !== undefined &&
    !VALID_TASK_TYPES.includes(fields.task_type)
  ) {
    return `task_type must be one of: ${VALID_TASK_TYPES.join(", ")}`;
  }

  if (
    fields.priority !== undefined &&
    fields.priority !== null &&
    !VALID_PRIORITIES.includes(
      fields.priority
    )
  ) {
    return `priority must be one of: ${VALID_PRIORITIES.join(", ")}`;
  }

  if (
    fields.completion_status !== undefined &&
    !VALID_STATUSES.includes(
      fields.completion_status
    )
  ) {
    return `completion_status must be one of: ${VALID_STATUSES.join(", ")}`;
  }

  if (
    fields.point_value !== undefined &&
    fields.point_value !== null
  ) {
    if (
      fields.point_value === "" ||
      !Number.isFinite(Number(fields.point_value))
    ) {
      return "point_value must be a number";
    }

    if (Number(fields.point_value) < 0) {
      return "point_value must be nonnegative";
    }
  }

  if (
    fields.estimated_effort_minutes !== undefined &&
    fields.estimated_effort_minutes !== null
  ) {
    const effort = Number(fields.estimated_effort_minutes);

    if (
      fields.estimated_effort_minutes === "" ||
      !Number.isFinite(effort)
    ) {
      return "estimated_effort_minutes must be a number";
    }

    if (!Number.isInteger(effort)) {
      return "estimated_effort_minutes must be an integer";
    }

    if (effort < 0) {
      return "estimated_effort_minutes must be nonnegative";
    }
  }

  if (
    fields.due_date !== undefined &&
    fields.due_date !== null &&
    fields.due_date !== ""
  ) {
    const dueDate = new Date(fields.due_date);

    if (Number.isNaN(dueDate.getTime())) {
      return "due_date must be a valid date";
    }
  }
  // Validate whether the task has a specific due time.
  if (
    fields.has_due_time !== undefined &&
    typeof fields.has_due_time !== "boolean"
  ) {
    return "has_due_time must be a boolean";
  }

  // Validate the optional start timestamp.
  if (
    fields.start_time !== undefined &&
    fields.start_time !== null
  ) {
    if (
      typeof fields.start_time !== "string" ||
      fields.start_time.trim() === "" ||
      Number.isNaN(new Date(fields.start_time).getTime())
    ) {
      return "start_time must be a valid timestamp";
    }
  }

  // A timed task must have a deadline.
  if (
    fields.has_due_time === true &&
    fields.due_date === null
  ) {
    return "A due date is required when a due time is specified";
  }

  // A start time requires a deadline.
  if (
    fields.start_time != null &&
    fields.due_date === null
  ) {
    return "A due date is required when a start time is specified";
  }

  // Validate the start/end order when both are provided.
  if (
    fields.start_time != null &&
    fields.due_date != null &&
    fields.due_date !== undefined
  ) {
    const start = new Date(fields.start_time);
    const due = new Date(fields.due_date);

    if (start >= due) {
      return "Start date and time must be before the due date and time";
    }
  }
  
  if (
    fields.description !== undefined &&
    fields.description !== null &&
    typeof fields.description !== "string"
  ) {
    return "description must be a string";
  }

  return null;
};


// =========================================================
// READ ALL TASKS
// GET /api/tasks
// (requireAuth populates req.user.id)
// =========================================================
const getTasks = async (req, res) => {
  const user_id = req.user.id;

  try {
    const {
      data,
      error
    } = await supabase
      .from("tasks")
      .select("*")
      .eq("user_id", user_id)
      .order("created_at", {
        ascending: true
      });

    if (error) {

      logDatabaseFailure(req, "task_list_failed", error);

      return res.status(500).json({
        success: false,
        error: "Could not load tasks."
      });
    }

    return res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    logDatabaseFailure(req, "task_list_failed", error);

    return res.status(500).json({
      success: false,
      error: "Could not load tasks."
    });
  }
};


// =========================================================
// READ ONE TASK
// GET /api/tasks/:id
// =========================================================
const getTaskById = async (req, res) => {
  const { id } = req.params;
  if (!isValidUuid(id)) {
    return res.status(400).json({
      success: false,
      error: "task id must be a valid UUID"
    });
  }

  const user_id = req.user.id;

  try {
    const {
      data,
      error
    } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", id)
      .eq("user_id", user_id)
      .maybeSingle();

    if (error) {

      logDatabaseFailure(req, "task_read_failed", error);

      return res.status(500).json({
        success: false,
        error: "Could not load task."
      });
    }

    if (!data) {
      await logIfTaskOwnedByAnotherUser(req, id);

      return res.status(404).json({
        success: false,
        error: "Task not found"
      });
    }

    return res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    logDatabaseFailure(req, "task_read_failed", error);

    return res.status(500).json({
      success: false,
      error: "Could not load task."
    });
  }
};


// =========================================================
// CREATE TASK
// POST /api/tasks
// =========================================================
const createTask = async (req, res) => {
  const { title } = req.body || {};

  const user_id = req.user.id;

  if (
    typeof title !== "string" ||
    !title.trim()
  ) {
    return res.status(400).json({
      success: false,
      error: "title must be a non-empty string"
    });
  }

  const fields = pickWritableFields(req.body || {});

  const validationError =
    validateFields(fields);

  if (validationError) {
    return res.status(400).json({
      success: false,
      error: validationError
    });
  }

  try {
    const {
      data,
      error
    } = await withTaskTypeFallback(
      { ...fields, title: title.trim(), user_id },
      (row) => supabase.from("tasks").insert([row]).select().single()
    );

    if (error) {

      logDatabaseFailure(req, "task_create_failed", error);

      return res.status(500).json({
        success: false,
        error: "Could not create task."
      });
    }

    return res.status(201).json({
      success: true,
      data
    });
  } catch (error) {
    logDatabaseFailure(req, "task_create_failed", error);

    return res.status(500).json({
      success: false,
      error: "Could not create task."
    });
  }
};


// =========================================================
// UPDATE TASK
// PUT /api/tasks/:id
// =========================================================
const updateTask = async (req, res) => {
  const { id } = req.params;
  if (!isValidUuid(id)) {
    return res.status(400).json({
      success: false,
      error: "task id must be a valid UUID"
    });
  }

  const user_id = req.user.id;

  const updates = pickWritableFields(req.body || {});

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({
      error: "No valid fields provided for update"
    });
  }

  if (updates.title !== undefined) {
    if (
      typeof updates.title !== "string" ||
      !updates.title.trim()
    ) {
      return res.status(400).json({
        success: false,
        error: "title must be a non-empty string"
      });
    }

    updates.title = updates.title.trim();
  }

  const validationError =
    validateFields(updates);

  if (validationError) {
    return res.status(400).json({
      success: false,
      error: validationError
    });
  }

  try {
    const {
      data,
      error
    } = await withTaskTypeFallback(updates, (row) =>
      supabase
        .from("tasks")
        .update(row)
        .eq("id", id)
        .eq("user_id", user_id)
        .select()
        .maybeSingle()
    );

    if (error) {

      logDatabaseFailure(req, "task_update_failed", error);

      return res.status(500).json({
        success: false,
        error: "Could not update task."
      });
    }

    if (!data) {
      await logIfTaskOwnedByAnotherUser(req, id);

      return res.status(404).json({
        success: false,
        error: "Task not found"
      });
    }

    return res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    logDatabaseFailure(req, "task_update_failed", error);

    return res.status(500).json({
      success: false,
      error: "Could not update task."
    });
  }
};


// =========================================================
// DELETE TASK
// DELETE /api/tasks/:id
// =========================================================
const deleteTask = async (req, res) => {
  const { id } = req.params;
  if (!isValidUuid(id)) {
    return res.status(400).json({
      success: false,
      error: "task id must be a valid UUID"
    });
  }

  const user_id = req.user.id;

  try {
    const {
      data,
      error
    } = await supabase
      .from("tasks")
      .delete()
      .eq("id", id)
      .eq("user_id", user_id)
      .select()
      .maybeSingle();

    if (error) {

      logDatabaseFailure(req, "task_delete_failed", error);

      return res.status(500).json({
        success: false,
        error: "Could not delete task."
      });
    }

    if (!data) {
      await logIfTaskOwnedByAnotherUser(req, id);

      return res.status(404).json({
        success: false,
        error: "Task not found"
      });
    }

    return res.status(200).json({
      success: true,
      data
    });
  } catch (error) {
    logDatabaseFailure(req, "task_delete_failed", error);

    return res.status(500).json({
      success: false,
      error: "Could not delete task."
    });
  }
};

const getPrioritizedTasks = async (req, res) => {
  const user_id = req.user.id;
  const availableMinutes = Number(
    req.query.available_minutes ?? 120
  );

  if (
    !Number.isFinite(availableMinutes) ||
    availableMinutes < 0
  ) {
    return res.status(400).json({
      success: false,
      error: "available_minutes must be a nonnegative number",
    });
  }

  try {
    const { data, error } = await supabase
      .from("tasks")
      .select("*")
      .eq("user_id", user_id);

    if (error) {

      logDatabaseFailure(req, "task_prioritized_failed", error);

      return res.status(500).json({
        success: false,
        error: "Could not load prioritized tasks.",
      });
    }

    const prioritizedTasks = (data || []).map((task) => {
      const priorityResult = calculateTaskPriority(
        task,
        availableMinutes
      );

      return {
        ...task,
        calculated_priority_score: priorityResult.score,
        priority_breakdown: priorityResult.breakdown,
      };
    });

    const sortedTasks = [...prioritizedTasks].sort((a, b) => {
      const aCompleted =
        a.completion_status === "completed";

      const bCompleted =
        b.completion_status === "completed";

      // Active tasks before completed tasks.
      if (aCompleted !== bCompleted) {
        return aCompleted ? 1 : -1;
      }

      // Higher calculated priority score first.
      const scoreDifference =
        b.calculated_priority_score -
        a.calculated_priority_score;

      if (scoreDifference !== 0) {
        return scoreDifference;
      }

      // If scores are tied, earlier deadline first.
      if (a.due_date && b.due_date) {
        const dueDifference =
          new Date(a.due_date) -
          new Date(b.due_date);

        if (dueDifference !== 0) {
          return dueDifference;
        }
      }

      if (a.due_date && !b.due_date) {
        return -1;
      }

      if (!a.due_date && b.due_date) {
        return 1;
      }

      return 0;
    });

    return res.status(200).json({
      success: true,
      data: sortedTasks,
    });
  } catch (error) {
    logDatabaseFailure(req, "task_prioritized_failed", error);

    return res.status(500).json({
      success: false,
      error: "Could not load prioritized tasks.",
    });
  }
};

// =========================================================
// RESOLVE SCHEDULING CONFLICT
// POST /api/tasks/resolve-schedule
// =========================================================
const resolveSchedule = async (req, res) => {
  try {
    const {
  taskA,
  taskB,
  scheduledTasks,
  availableMinutes = 60,
  incrementMinutes = 30
} = req.body || {};

if (!taskA || !taskB) {
  return res.status(400).json({
    success: false,
    error: "taskA and taskB are required"
  });
}

    if (!Array.isArray(scheduledTasks)) {
      return res.status(400).json({
        success: false,
        error: "scheduledTasks must be an array",
      });
    }

    if (
      !taskA.start_time ||
      !taskA.end_time ||
      !taskB.start_time ||
      !taskB.end_time
    ) {
      return res.status(400).json({
        success: false,
        error:
          "taskA and taskB must include start_time and end_time",
      });
    }

    const available = Number(availableMinutes);
    const increment = Number(incrementMinutes);

    if (
      !Number.isFinite(available) ||
      available < 0
    ) {
      return res.status(400).json({
        success: false,
        error:
          "availableMinutes must be a nonnegative number",
      });
    }

    if (
      !Number.isFinite(increment) ||
      increment <= 0
    ) {
      return res.status(400).json({
        success: false,
        error:
          "incrementMinutes must be greater than 0",
      });
    }

    const result = resolveAndReschedule(
      taskA,
      taskB,
      scheduledTasks,
      available,
      increment
    );

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    logBackendError(req, "schedule_resolve_failed", error);

    return res.status(500).json({
      success: false,
      error: "Could not resolve scheduling conflict.",
    });
  }
};

// ---------------------------------------------------------
// Daily/Weekly Summary helpers.
//
// A Task with has_due_time false/absent is intentionally
// day-granularity and UTC-anchored - the frontend always writes
// end-of-day UTC for these, and that must keep classifying the same
// way regardless of the viewer's timezone (toUtcDateOnly, unchanged).
//
// A Task with has_due_time true carries a genuine local timestamp
// (the same semantics as a schedule's start_time), matching how
// CalendarView.jsx and PrioritizedTodo.jsx already classify it by
// the viewer's own local day. getClassificationDayMs below applies
// that same rule here, using getDayInTimeZone (workloadService.js) -
// the same tested IANA-timezone utility and request convention
// (time_zone query param, validated via Intl.DateTimeFormat,
// defaulting to UTC) already established by workloadController.js.
// ---------------------------------------------------------
const toUtcDateOnly = (value) => {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  );
};

// Resolves and validates the viewer's time_zone query parameter,
// matching workloadController.js's own getWorkloadAnalysis exactly.
// Returns { timeZone } on success or { error: true } when invalid -
// the caller is responsible for returning the 400 response itself,
// since Daily and Weekly Summary have their own distinct database
// error-handling shape around this point.
const resolveTimeZone = (req) => {
  const timeZone = req.query.time_zone ?? "UTC";

  if (typeof timeZone !== "string") {
    return { error: true };
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
  } catch {
    return { error: true };
  }

  return { timeZone };
};

// The day (as a UTC-midnight-equivalent timestamp) a Task is
// classified under. has_due_time:false/absent Tasks always use the
// existing UTC-only rule; has_due_time:true Tasks use the viewer's
// own local day in timeZone, matching Calendar/To-Do.
const getClassificationDayMs = (task, timeZone) => {
  if (!task.due_date) {
    return null;
  }

  if (task.has_due_time) {
    const date = new Date(task.due_date);

    if (Number.isNaN(date.getTime())) {
      return null;
    }

    return getDayInTimeZone(date, timeZone);
  }

  return toUtcDateOnly(task.due_date);
};

const toSummaryItem = (task) => ({
  id: task.id,
  title: task.title,
  description: task.description,
  due_date: task.due_date,
  priority: task.priority,
  point_value: task.point_value,
  estimated_effort_minutes: task.estimated_effort_minutes,
  completion_status: task.completion_status,
});

const byDueDateAscending = (a, b) =>
  new Date(a.due_date) - new Date(b.due_date);


// =========================================================
// DAILY SUMMARY
// GET /api/tasks/summary/daily
// (requireAuth populates req.user.id)
// =========================================================
const getDailySummary = async (req, res) => {
  const user_id = req.user.id;

  const { timeZone, error: timeZoneError } = resolveTimeZone(req);

  if (timeZoneError) {
    return res.status(400).json({
      success: false,
      error: "Invalid time_zone.",
    });
  }

  const {
    data,
    error
  } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", user_id);

  if (error) {

    logDatabaseFailure(req, "task_daily_summary_failed", error);

    return res.status(500).json({
      success: false,
      error: "Could not load daily summary."
    });
  }

  const tasks = data || [];

  const now = new Date();
  const todayUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  const todayDateString = new Date(todayUtcMs)
    .toISOString()
    .slice(0, 10);

  // Only used for has_due_time:true Tasks - date-only Tasks keep
  // comparing against todayUtcMs, exactly as before.
  const todayLocalMs = getDayInTimeZone(now, timeZone);

  const dueToday = [];
  const overdue = [];
  const upcoming = [];

  let completedCount = 0;
  let highPriorityCount = 0;

  for (const task of tasks) {
    const isCompleted = task.completion_status === "completed";

    if (isCompleted) {
      completedCount += 1;
    }

    if (!isCompleted && task.priority === "high") {
      highPriorityCount += 1;
    }

    // dueToday/overdue/upcoming only ever hold incomplete tasks -
    // a completed task is tracked via counts.completed instead, so
    // it can never be misreported as overdue.
    if (isCompleted) {
      continue;
    }

    const dueDateMs = getClassificationDayMs(task, timeZone);

    if (dueDateMs === null) {
      continue;
    }

    const todayReferenceMs = task.has_due_time
      ? todayLocalMs
      : todayUtcMs;

    if (dueDateMs === todayReferenceMs) {
      dueToday.push(task);
    } else if (dueDateMs < todayReferenceMs) {
      overdue.push(task);
    } else {
      upcoming.push(task);
    }
  }

  dueToday.sort(byDueDateAscending);
  overdue.sort(byDueDateAscending);
  upcoming.sort(byDueDateAscending);

  return res.status(200).json({
    success: true,
    data: {
      date: todayDateString,
      counts: {
        dueToday: dueToday.length,
        overdue: overdue.length,
        completed: completedCount,
        highPriority: highPriorityCount,
        total: tasks.length,
      },
      dueToday: dueToday.map(toSummaryItem),
      overdue: overdue.map(toSummaryItem),
      upcoming: upcoming.slice(0, 5).map(toSummaryItem),
    },
  });
};


// ---------------------------------------------------------
// Weekly Summary helpers.
//
// Week = Monday through Sunday. For has_due_time:false/absent Tasks
// this stays UTC, matching Daily Summary's UTC "today" exactly as
// before. For has_due_time:true Tasks, see getClassificationDayMs
// and getWeeklySummary below - the week boundary is computed in the
// viewer's own timeZone instead.
// ---------------------------------------------------------
const getUtcWeekStart = (date) => {
  const utcDayOfWeek = date.getUTCDay(); // 0 = Sunday ... 6 = Saturday
  const daysSinceMonday = (utcDayOfWeek + 6) % 7;

  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() - daysSinceMonday
  );
};

const sumField = (tasks, field) =>
  tasks.reduce(
    (total, task) => total + (Number(task[field]) || 0),
    0
  );


// =========================================================
// WEEKLY SUMMARY
// GET /api/tasks/summary/weekly
// (requireAuth populates req.user.id)
// =========================================================
const getWeeklySummary = async (req, res) => {
  const user_id = req.user.id;

  const { timeZone, error: timeZoneError } = resolveTimeZone(req);

  if (timeZoneError) {
    return res.status(400).json({
      success: false,
      error: "Invalid time_zone.",
    });
  }

  const {
    data,
    error
  } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", user_id);

  if (error) {

    logDatabaseFailure(req, "task_weekly_summary_failed", error);

    return res.status(500).json({
      success: false,
      error: "Could not load weekly summary."
    });
  }

  const allTasks = data || [];

  const now = new Date();
  const todayUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );

  const weekStartMs = getUtcWeekStart(now);
  const weekEndExclusiveMs =
    weekStartMs + 7 * 24 * 60 * 60 * 1000;
  const weekEndMs = weekEndExclusiveMs - 24 * 60 * 60 * 1000;

  const weekStartDateString = new Date(weekStartMs)
    .toISOString()
    .slice(0, 10);
  const weekEndDateString = new Date(weekEndMs)
    .toISOString()
    .slice(0, 10);

  // Only used for has_due_time:true Tasks - date-only Tasks keep
  // comparing against the UTC week above, exactly as before.
  // getUtcWeekStart is reused unchanged: getDayInTimeZone already
  // returns a UTC-midnight timestamp for the viewer's local calendar
  // date, so feeding that straight back into getUtcWeekStart yields
  // the viewer's own local week start, with no new week-math needed.
  const todayLocalMs = getDayInTimeZone(now, timeZone);
  const weekStartLocalMs = getUtcWeekStart(new Date(todayLocalMs));
  const weekEndExclusiveLocalMs =
    weekStartLocalMs + 7 * 24 * 60 * 60 * 1000;

  const tasksThisWeek = [];
  const overdue = [];
  const upcoming = [];

  for (const task of allTasks) {
    const isCompleted = task.completion_status === "completed";
    const dueDateMs = getClassificationDayMs(task, timeZone);

    if (dueDateMs === null) {
      continue;
    }

    const weekStart = task.has_due_time
      ? weekStartLocalMs
      : weekStartMs;
    const weekEndExclusive = task.has_due_time
      ? weekEndExclusiveLocalMs
      : weekEndExclusiveMs;
    const todayReferenceMs = task.has_due_time
      ? todayLocalMs
      : todayUtcMs;

    if (
      dueDateMs >= weekStart &&
      dueDateMs < weekEndExclusive
    ) {
      tasksThisWeek.push(task);

      // Upcoming = due later this week and not yet overdue, mirroring
      // Daily Summary's dueToday/overdue/upcoming split. A task due
      // earlier this week but still incomplete is "overdue" (below),
      // not "upcoming" - the two are mutually exclusive.
      if (!isCompleted && dueDateMs >= todayReferenceMs) {
        upcoming.push(task);
      }
    }

    if (!isCompleted && dueDateMs < todayReferenceMs) {
      overdue.push(task);
    }
  }

  tasksThisWeek.sort(byDueDateAscending);
  overdue.sort(byDueDateAscending);
  upcoming.sort(byDueDateAscending);

  const completedTasks = tasksThisWeek.filter(
    (task) => task.completion_status === "completed"
  );
  const incompleteTasks = tasksThisWeek.filter(
    (task) => task.completion_status !== "completed"
  );

  const total = tasksThisWeek.length;
  const completed = completedTasks.length;
  const remaining = total - completed;

  const completionPercentage =
    total === 0
      ? 0
      : Math.round((completed / total) * 100);

  return res.status(200).json({
    success: true,
    data: {
      week: {
        start: weekStartDateString,
        end: weekEndDateString,
      },
      counts: {
        total,
        completed,
        remaining,
        overdue: overdue.length,
        upcoming: upcoming.length,
      },
      workload: {
        totalEffortMinutes: sumField(
          tasksThisWeek,
          "estimated_effort_minutes"
        ),
        completedEffortMinutes: sumField(
          completedTasks,
          "estimated_effort_minutes"
        ),
        remainingEffortMinutes: sumField(
          incompleteTasks,
          "estimated_effort_minutes"
        ),
        totalPoints: sumField(tasksThisWeek, "point_value"),
        completedPoints: sumField(completedTasks, "point_value"),
        remainingPoints: sumField(incompleteTasks, "point_value"),
      },
      completionPercentage,
      tasks: tasksThisWeek.map(toSummaryItem),
      overdue: overdue.map(toSummaryItem),
      upcoming: upcoming.map(toSummaryItem),
    },
  });
};


module.exports = {
  withTaskTypeFallback,
  VALID_TASK_TYPES,
  getTasks,
  getTaskById,
  getPrioritizedTasks,
  getDailySummary,
  getWeeklySummary,
  createTask,
  updateTask,
  deleteTask,
  resolveSchedule,
};

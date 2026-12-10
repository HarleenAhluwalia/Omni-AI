import {
  useEffect,
  useMemo,
  useState,
} from "react";

import { useAuth } from "../context/AuthContext";
import NavIcon from "./NavIcon";
import { taskTypeLabel, taskTypeOf } from "../utils/taskTypes.js";

import "./PrioritizedTodo.css";

const DAY_MS = 24 * 60 * 60 * 1000;

// [key, title, what belongs there]; tasks keep the backend's priority order inside each section
const SECTIONS = [
  ["now", "Do now", "Overdue, due within 2 days, or high priority this week"],
  ["soon", "This week", "Due in the next 7 days"],
  ["later", "Later", "Due after this week, or no due date"],
];

const isDone = (task) => task.completion_status === "completed";

const sectionOf = (task, now) => {
  const left = task.due_date ? new Date(task.due_date).getTime() - now : Infinity;
  if (left < 2 * DAY_MS || (task.priority === "high" && left < 7 * DAY_MS)) return "now";
  if (left < 7 * DAY_MS) return "soon";
  return "later";
};

// Must match modal animation duration.
const DELETE_MODAL_ANIMATION_MS = 180;

function PrioritizedTodo({
  refreshKey = 0,
  onEditTask,
}) {
  const { user, token } = useAuth();

  const [tasks, setTasks] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] =
    useState(true);

  const [message, setMessage] =
    useState("");


  const [workload, setWorkload] = useState(null);

  const [workloadLoading, setWorkloadLoading] =
    useState(true);

  const [workloadError, setWorkloadError] =
    useState("");

  const [includeAllTypes, setIncludeAllTypes] = useState(false);
  const [showDone, setShowDone] = useState(false);

  const [deletingTask, setDeletingTask] =
    useState(null);

  const [
    isDeleteClosing,
    setIsDeleteClosing,
  ] = useState(false);

  const [isDeleting, setIsDeleting] =
    useState(false);

  const [deleteError, setDeleteError] =
    useState(null);


  const loadPrioritizedTasks =
    async () => {
      if (!token || !user?.id) {
        setMessage(
          "You must be logged in to view tasks."
        );

        setLoading(false);

        return;
      }

      try {
        setLoading(true);

        const [
          tasksResponse,
          schedulesResponse,
        ] = await Promise.all([
          fetch(
            `${import.meta.env.VITE_API_URL}/tasks/prioritized`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          ),

          fetch(
            `${import.meta.env.VITE_API_URL
            }/schedules?user_id=${encodeURIComponent(
              user.id
            )}`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          ),
        ]);

        const tasksResult =
          await tasksResponse.json();

        const schedulesResult =
          await schedulesResponse.json();

        if (!tasksResponse.ok) {
          throw new Error(
            tasksResult.error ||
            "Could not load prioritized tasks."
          );
        }

        if (!schedulesResponse.ok) {
          throw new Error(
            schedulesResult.error ||
            "Could not load schedules."
          );
        }

        // Preserve backend priority order.
        setTasks(tasksResult.data || []);

        setSchedules(
          schedulesResult.data || []
        );

        setMessage("");
      } catch (error) {
        console.error(
          "Prioritized task load failed:",
          error
        );

        setMessage(
          error.message ||
          "Could not connect to the backend."
        );
      } finally {
        setLoading(false);
      }
    };

  const loadWorkloadAnalysis = async () => {
    if (!token || !user?.id) {
      setWorkload(null);
      setWorkloadError("");
      setWorkloadLoading(false);
      return;
    }

    try {
      setWorkloadLoading(true);

      const browserTimeZone =
        Intl.DateTimeFormat().resolvedOptions().timeZone;

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/tasks/workload?time_zone=${encodeURIComponent(browserTimeZone)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error ||
          "Could not load workload analysis."
        );
      }

      setWorkload(result.data);
      setWorkloadError("");
    } catch (error) {
      console.error("Workload analysis failed:", error);

      setWorkload(null);
      setWorkloadError(
        error.message || "Workload analysis unavailable."
      );
    } finally {
      setWorkloadLoading(false);
    }
  };

  useEffect(() => {
    loadPrioritizedTasks();
    loadWorkloadAnalysis();
  }, [token, user?.id, refreshKey]);


  const otherTypeCount = tasks.filter(
    (task) => taskTypeOf(task) !== "assignment"
  ).length;

  const sections = useMemo(() => {
    const now = Date.now();
    const groups = { now: [], soon: [], later: [], done: [] };
    for (const task of tasks) {
      if (!includeAllTypes && taskTypeOf(task) !== "assignment") continue;
      groups[isDone(task) ? "done" : sectionOf(task, now)].push(task);
    }
    return groups;
  }, [tasks, includeAllTypes]);

  const activeCount =
    sections.now.length + sections.soon.length + sections.later.length;

  const isOverdue = (task) =>
    !isDone(task) &&
    Boolean(task.due_date) &&
    new Date(task.due_date).getTime() < Date.now();


  const formatPriority = (
    priority
  ) => {
    if (!priority) {
      return "Not set";
    }

    return (
      priority.charAt(0).toUpperCase() +
      priority.slice(1)
    );
  };


  // due_date is a date-only value, always written end-of-day UTC by the
  // backend (see taskController.js's Daily/Weekly Summary, and
  // CalendarView.jsx's isToday/getTasksForDay) - the UTC day *is* the
  // intended due date, regardless of the viewer's own timezone. Without
  // timeZone: "UTC" here, a viewer ahead of UTC sees the due date one
  // day late (TODO-DEFECT-001).
  const formatDueDate = (
    dueDate
  ) => {
    if (!dueDate) {
      return "No due date";
    }

    return new Date(
      dueDate
    ).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  };

  const formatTaskDateTime = (value) => {
    if (!value) {
      return "";
    }

    return new Date(value).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const formatTaskDue = (task) => {
    if (!task.due_date) {
      return "No due date";
    }

    if (task.has_due_time) {
      return formatTaskDateTime(task.due_date);
    }

    return formatDueDate(task.due_date);
  };

  const formatTaskStart = (task) => {
    if (!task.start_time) {
      return null;
    }

    if (task.has_due_time) {
      return formatTaskDateTime(task.start_time);
    }

    return formatDueDate(task.start_time);
  };

  const getScheduleForTask = (
    taskId
  ) => {
    return schedules.find(
      (schedule) =>
        schedule.task_id === taskId
    );
  };


  // Unlike due_date above, start_time/end_time are genuine timestamps -
  // a real moment the user picked (see aiController.js's schedule-row
  // creation). Displaying them in the viewer's own local time, as this
  // already does, is correct and intentional - do not add
  // timeZone: "UTC" here to "match" formatDueDate; that would be a
  // regression, not a fix (same distinction as CalendarView.jsx's
  // getSchedulesForDay vs. getTasksForDay).
  const formatScheduledTime = (
    schedule
  ) => {
    if (!schedule) {
      return "Not scheduled";
    }

    const start =
      new Date(schedule.start_time);

    const end =
      new Date(schedule.end_time);

    const date = start.toLocaleDateString(
      "en-US",
      {
        month: "short",
        day: "numeric",
      }
    );

    const timeOptions = {
      hour: "numeric",
      minute: "2-digit",
    };

    const startTime =
      start.toLocaleTimeString(
        [],
        timeOptions
      );

    const endTime =
      end.toLocaleTimeString(
        [],
        timeOptions
      );

    return `${date}, ${startTime} - ${endTime}`;
  };

  const handleComplete =
    async (task) => {
      try {
        const newStatus =
          task.completion_status ===
            "completed"
            ? "not_started"
            : "completed";

        const response =
          await fetch(
            `${import.meta.env
              .VITE_API_URL
            }/tasks/${task.id}`,
            {
              method: "PUT",

              headers: {
                "Content-Type":
                  "application/json",
                Authorization: `Bearer ${token}`,
              },

              body: JSON.stringify({
                completion_status:
                  newStatus,
              }),
            }
          );

        const result =
          await response.json();

        if (!response.ok) {
          throw new Error(
            result.error ||
            "Could not update task."
          );
        }

        // Reload because completion can
        // change prioritization order.
        await loadPrioritizedTasks();
        await loadWorkloadAnalysis();
      } catch (error) {
        console.error(
          "Complete Task failed:",
          error
        );

        setMessage(
          error.message ||
          "Could not update task."
        );
      }
    };


  const openDeleteConfirm = (
    task
  ) => {
    setDeleteError(null);

    setIsDeleteClosing(false);

    setDeletingTask(task);
  };


  const closeDeleteConfirm =
    () => {
      setIsDeleteClosing(true);

      window.setTimeout(() => {
        setDeletingTask(null);

        setIsDeleteClosing(false);

        setDeleteError(null);
      }, DELETE_MODAL_ANIMATION_MS);
    };


  useEffect(() => {
    if (!deletingTask) {
      return;
    }

    const handleKeyDown = (
      event
    ) => {
      if (
        event.key === "Escape"
      ) {
        closeDeleteConfirm();
      }
    };

    document.addEventListener(
      "keydown",
      handleKeyDown
    );

    document.body.style.overflow =
      "hidden";

    return () => {
      document.removeEventListener(
        "keydown",
        handleKeyDown
      );

      document.body.style.overflow =
        "";
    };
  }, [deletingTask]);


  const handleConfirmDelete =
    async () => {
      if (
        !deletingTask ||
        isDeleting
      ) {
        return;
      }

      setIsDeleting(true);

      setDeleteError(null);

      try {
        const response =
          await fetch(
            `${import.meta.env
              .VITE_API_URL
            }/tasks/${deletingTask.id}`,
            {
              method: "DELETE",
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          );

        const result =
          await response.json();

        if (!response.ok) {
          throw new Error(
            result.error ||
            "Could not delete task."
          );
        }

        setTasks(
          (currentTasks) =>
            currentTasks.filter(
              (task) =>
                task.id !==
                deletingTask.id
            )
        );
        loadWorkloadAnalysis();

        closeDeleteConfirm();
      } catch (error) {
        console.error(
          "Delete Task failed:",
          error
        );

        setDeleteError(
          error.message ||
          "Could not delete task."
        );
      } finally {
        setIsDeleting(false);
      }
    };


  if (loading) {
    return (
      <div className="prioritized-page">

        <div className="prioritized-card">

          <p className="todo-loading">
            Loading prioritized
            tasks...
          </p>

        </div>

      </div>
    );
  }


  const renderTask = (task, sectionKey) => {
    const done = isDone(task);
    const overdue = isOverdue(task);
    const schedule = getScheduleForTask(task.id);

    return (
      <li
        key={task.id}
        className={`todo-item todo-item--${sectionKey}`}
      >
        <div className="todo-item-main">
          <div className="todo-item-title-row">
            <span className="todo-task-name">{task.title}</span>
            {taskTypeOf(task) !== "assignment" && (
              <span className="todo-type-badge">{taskTypeLabel(task)}</span>
            )}
            <span
              className={`todo-priority todo-priority--${task.priority || "none"}`}
            >
              {formatPriority(task.priority)}
            </span>
          </div>

          <div className="todo-item-meta">
            <span
              className={overdue ? "todo-due todo-due--overdue" : "todo-due"}
            >
              {overdue ? "Overdue · " : "Due "}
              {formatTaskDue(task)}
            </span>

            {task.start_time && (
              <span>Starts {formatTaskStart(task)}</span>
            )}

            {schedule && (
              <span>Study block {formatScheduledTime(schedule)}</span>
            )}
          </div>
        </div>

        <div className="todo-item-actions">
          <button
            type="button"
            className={done ? "todo-action" : "todo-action todo-action--complete"}
            onClick={() => handleComplete(task)}
            aria-label={`${done ? "Mark not done" : "Complete"}: ${task.title}`}
          >
            <NavIcon name={done ? "undo" : "check"} />
            {done ? "Undo" : "Complete"}
          </button>

          <button
            type="button"
            className="todo-action"
            onClick={() => onEditTask?.(task)}
            aria-label={`Edit ${task.title}`}
          >
            <NavIcon name="edit" />
            Edit
          </button>

          <button
            type="button"
            className="todo-action todo-action--danger"
            onClick={() => openDeleteConfirm(task)}
            aria-label={`Delete ${task.title}`}
          >
            <NavIcon name="trash" />
            Delete
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="prioritized-page todo-layout">
      <div className="todo-main">
        <div className="todo-toolbar">
          <p className="todo-summary">
            <strong>{activeCount}</strong> to do
            {sections.now.length > 0 && (
              <>
                {" · "}
                <strong className="todo-summary-urgent">
                  {sections.now.length}
                </strong>{" "}
                need attention now
              </>
            )}
          </p>

          {otherTypeCount > 0 && (
            <label className="todo-type-toggle">
              <input
                type="checkbox"
                checked={includeAllTypes}
                onChange={(event) => setIncludeAllTypes(event.target.checked)}
              />
              Include exams, projects &amp; events ({otherTypeCount})
            </label>
          )}
        </div>

        {message && (
          <div className="todo-error-message">
            {message}
          </div>
        )}

        {activeCount === 0 && (
          <div className="prioritized-card todo-empty-state">
            Nothing left to do. Nice work!
          </div>
        )}

        {SECTIONS.map(([key, title, hint]) =>
          sections[key].length === 0 ? null : (
            <section
              key={key}
              className={`prioritized-card todo-section todo-section--${key}`}
              aria-label={title}
            >
              <header className="todo-section-header">
                <span className="todo-section-dot" aria-hidden="true" />
                <h2>{title}</h2>
                <span className="todo-section-count">
                  {sections[key].length}
                </span>
                <p>{hint}</p>
              </header>

              <ul className="todo-list">
                {sections[key].map((task) => renderTask(task, key))}
              </ul>
            </section>
          )
        )}

        {sections.done.length > 0 && (
          <section className="prioritized-card todo-section todo-section--done">
            <button
              type="button"
              className="todo-done-toggle"
              onClick={() => setShowDone((open) => !open)}
              aria-expanded={showDone}
            >
              <span className="todo-section-dot" aria-hidden="true" />
              Completed
              <span className="todo-section-count">
                {sections.done.length}
              </span>
              <span className="todo-done-chevron" aria-hidden="true">
                {showDone ? "Hide" : "Show"}
              </span>
            </button>

            {showDone && (
              <ul className="todo-list">
                {sections.done.map((task) => renderTask(task, "done"))}
              </ul>
            )}
          </section>
        )}
      </div>

      <section
        className="workload-panel todo-insights"
        aria-label="Predictive workload analysis"
      >
        <h2>Workload insights</h2>
        <p className="todo-insights-subtitle">
          Predictive workload analysis for the next 7 days
        </p>

        {workloadLoading ? (
          <p>Analyzing your workload...</p>
        ) : workloadError ? (
          <p role="alert">{workloadError}</p>
        ) : workload ? (
          <>
            <div className="workload-stats">
              <div className="workload-stat">
                <strong>{workload.requiredMinutes} min</strong>
                <span>estimated workload</span>
              </div>

              <div className="workload-stat">
                <strong>{workload.availableMinutes} min</strong>
                <span>7-day capacity</span>
              </div>

              <div className="workload-stat">
                <strong>{workload.dueSoonCount}</strong>
                <span>due soon</span>
              </div>
            </div>

            {workload.warnings?.length > 0 && (
              <div className="workload-warnings">
                <h3>Heads up</h3>
                <ul>
                  {workload.warnings.map((warning) => (
                    <li key={warning.type}>
                      {warning.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {workload.recommendedTasks?.length > 0 && (
              <div className="workload-recommendations">
                <h3>Work on next</h3>
                <ol>
                  {workload.recommendedTasks.map((task) => (
                    <li key={task.id}>
                      <span>{task.title}</span>
                      <span className="workload-score">
                        {task.calculated_priority_score}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {workload.activeTaskCount === 0 && (
              <p>No active tasks to analyze.</p>
            )}

            <p className="workload-note">
              Capacity is estimated from your daily study limit,
              not actual free calendar time.
            </p>
          </>
        ) : null}
      </section>

      {/* =========================
          DELETE CONFIRMATION MODAL
      ========================= */}
      {deletingTask && (
        <div
          className={
            isDeleteClosing
              ? "modal-overlay modal-overlay--closing"
              : "modal-overlay"
          }
          onClick={closeDeleteConfirm}
        >
          <div
            className={
              isDeleteClosing
                ? "confirm-delete-modal confirm-delete-modal--closing"
                : "confirm-delete-modal"
            }
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Delete Task"
          >
            <button
              type="button"
              className="modal-close-button"
              onClick={closeDeleteConfirm}
              aria-label="Close Delete Task dialog"
            >
              ×
            </button>

            <h2 className="confirm-delete-heading">
              Delete Task
            </h2>

            <p className="confirm-delete-text">
              Are you sure you want to delete{" "}
              <strong>
                &ldquo;{deletingTask.title}&rdquo;
              </strong>
              ?
            </p>

            {deleteError && (
              <p
                role="alert"
                className="add-task-message add-task-message--error"
              >
                {deleteError}
              </p>
            )}

            <div className="confirm-delete-actions">
              <button
                type="button"
                className="confirm-cancel-button"
                onClick={closeDeleteConfirm}
                disabled={isDeleting}
              >
                Cancel
              </button>

              <button
                type="button"
                className="confirm-delete-button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
              >
                {isDeleting
                  ? "Deleting..."
                  : "Delete Task"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PrioritizedTodo;
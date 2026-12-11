import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { toDateKey } from "../utils/dateKey.js";
import ConflictReview from "./ConflictReview";
import NavIcon from "./NavIcon";

function CalendarView({
  refreshKey = 0,
  onEditTask,
  onAddTaskForDate,
}) {
  const { user, token } = useAuth();

  const today = new Date();

  const [currentDate, setCurrentDate] = useState(
    new Date(today.getFullYear(), today.getMonth(), 1)
  );

  const [tasks, setTasks] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [resolutionMessage, setResolutionMessage] =
    useState("");
  const [resolving, setResolving] =
    useState(false);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const monthLabel = currentDate.toLocaleString("default", {
    month: "long",
    year: "numeric",
  });

  const daysInMonth = new Date(
    year,
    month + 1,
    0
  ).getDate();

  const firstDayOfMonth = new Date(
    year,
    month,
    1
  ).getDay();

  useEffect(() => {
    const loadCalendarData = async () => {
      if (!token || !user?.id) {
        setMessage("You must be logged in to view tasks.");
        setLoading(false);
        return;
      }

      try {
        setLoading(true);

        const [tasksResponse, schedulesResponse] =
          await Promise.all([
            fetch(
              `${import.meta.env.VITE_API_URL}/tasks`,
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
            "Could not load Calendar tasks."
          );
        }

        if (!schedulesResponse.ok) {
          throw new Error(
            schedulesResult.error ||
            "Could not load Calendar schedules."
          );
        }

        setTasks(tasksResult.data || []);
        setSchedules(schedulesResult.data || []);
        setMessage("");
      } catch (error) {
        console.error(
          "Calendar data retrieval failed:",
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

    loadCalendarData();
  }, [token, user?.id, refreshKey]);

  const calendarCells = useMemo(() => {
    const cells = [];

    for (let i = 0; i < firstDayOfMonth; i += 1) {
      cells.push(null);
    }

    for (
      let day = 1;
      day <= daysInMonth;
      day += 1
    ) {
      cells.push(day);
    }

    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    return cells;
  }, [firstDayOfMonth, daysInMonth]);

  const previousMonth = () => {
    setCurrentDate(
      new Date(year, month - 1, 1)
    );
  };

  const nextMonth = () => {
    setCurrentDate(
      new Date(year, month + 1, 1)
    );
  };

  const goToToday = () => {
    setCurrentDate(
      new Date(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        1
      )
    );
  };

  // due_date is a date-only value, always written end-of-day UTC by the
  // backend (see taskController.js's Daily/Weekly Summary) - the UTC day
  // *is* the intended calendar day, regardless of the viewer's own
  // timezone. "Today" has to use the same UTC-day convention, since it
  // exists to answer "which UTC-anchored due dates count as due today" -
  // matching Daily/Weekly Summary's own UTC-today. Reading either with
  // local getters would disagree with the rest of the app by up to a day
  // for anyone not in UTC. (This UTC-day convention only applies when a
  // Task has no specific due time - see getTasksForDay's has_due_time
  // branch below for the genuine-timestamp case, CAL-DEFECT-002.)
  const isToday = (day) => {
    if (!day) {
      return false;
    }

    return (
      // "today" is the student's own day; only all-day due dates are UTC days
      day === today.getDate() &&
      month === today.getMonth() &&
      year === today.getFullYear()
    );
  };

  const getTasksForDay = (day) => {
    if (!day) {
      return [];
    }

    return tasks.filter((task) => {
      if (!task.due_date) {
        return false;
      }

      const taskDate = new Date(task.due_date);

      // has_due_time=true means due_date is a genuine timestamp the
      // user picked (the same semantics as a schedule's start_time
      // below), not a date-only UTC-anchored deadline - it belongs on
      // its LOCAL day. Without this branch, a task with a specific due
      // time could land on the wrong Calendar day for any viewer whose
      // timezone offset straddles a day boundary relative to that time
      // (CAL-DEFECT-002 - the same defect class as CAL-DEFECT-001,
      // reintroduced by the has_due_time feature).
      if (task.has_due_time) {
        return (
          taskDate.getFullYear() === year &&
          taskDate.getMonth() === month &&
          taskDate.getDate() === day
        );
      }

      return (
        taskDate.getUTCFullYear() === year &&
        taskDate.getUTCMonth() === month &&
        taskDate.getUTCDate() === day
      );
    });
  };

  // Unlike due_date, a schedule's start_time/end_time are genuine
  // timestamps - a real moment the user picked (see aiController.js's
  // schedule-row creation and taskController.js's resolveSchedule, both
  // of which treat them as opaque instants, not day-anchored values).
  // formatScheduleTime() below already displays them with
  // toLocaleTimeString() (local time), so which day a block belongs on
  // has to be read in local time too, or a late-night block would show
  // up a day off from the day the user actually scheduled it for. Do
  // not "fix" this to UTC getters to match getTasksForDay above - that
  // would reintroduce a bug, not remove one.
  const getSchedulesForDay = (day) => {
    if (!day) {
      return [];
    }

    return schedules.filter((schedule) => {
      if (!schedule.start_time) {
        return false;
      }

      const scheduleDate =
        new Date(schedule.start_time);

      return (
        scheduleDate.getFullYear() === year &&
        scheduleDate.getMonth() === month &&
        scheduleDate.getDate() === day
      );
    });
  };

  const formatScheduleTime = (schedule) => {
    const start = new Date(
      schedule.start_time
    );

    const end = new Date(
      schedule.end_time
    );

    const options = {
      hour: "numeric",
      minute: "2-digit",
    };

    return `${start.toLocaleTimeString(
      [],
      options
    )} - ${end.toLocaleTimeString(
      [],
      options
    )}`;
  };

  const schedulesConflict = (
    scheduleA,
    scheduleB
  ) => {
    const startA = new Date(
      scheduleA.start_time
    );

    const endA = new Date(
      scheduleA.end_time
    );

    const startB = new Date(
      scheduleB.start_time
    );

    const endB = new Date(
      scheduleB.end_time
    );

    return (
      startA < endB &&
      startB < endA
    );
  };

  // every pair of overlapping study blocks, oldest first
  const conflictPairs = useMemo(() => {
    const pairs = [];
    for (let i = 0; i < schedules.length; i += 1) {
      for (let j = i + 1; j < schedules.length; j += 1) {
        if (schedulesConflict(schedules[i], schedules[j])) {
          pairs.push([schedules[i], schedules[j]]);
        }
      }
    }
    return pairs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedules]);

  const conflictIds = useMemo(
    () => new Set(conflictPairs.flat().map((schedule) => schedule.id)),
    [conflictPairs]
  );

  // conflictReview: { pair, result, error } while the review panel is open
  const [conflictReview, setConflictReview] = useState(null);

  const requestResolution = (pair, preview) =>
    fetch(`${import.meta.env.VITE_API_URL}/schedules/resolve-conflict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        schedule_a_id: pair[0].id,
        schedule_b_id: pair[1].id,
        available_minutes: 60,
        increment_minutes: 30,
        preview,
      }),
    }).then(async (response) => ({
      ok: response.ok,
      result: await response.json(),
    }));

  // step 1: show what would change, without saving
  const handleResolveConflict = async () => {
    if (!user?.id) {
      setMessage("You must be logged in to resolve schedule conflicts.");
      return;
    }

    const pair = conflictPairs[0];
    if (!pair) {
      setResolutionMessage("No scheduling conflicts were found.");
      return;
    }

    setResolutionMessage("");
    setConflictReview({ pair, result: null, error: "" });

    try {
      setResolving(true);
      const { ok, result } = await requestResolution(pair, true);
      setConflictReview({
        pair,
        result: result.data ?? null,
        error: ok ? "" : result.error || "Could not check this conflict.",
      });
    } catch {
      setConflictReview({ pair, result: null, error: "Could not reach the server." });
    } finally {
      setResolving(false);
    }
  };

  // step 2: the student approved the change
  const applyConflictResolution = async () => {
    const pair = conflictReview?.pair;
    if (!pair) return;

    try {
      setResolving(true);
      const { ok, result } = await requestResolution(pair, false);

      // the blocks stopped overlapping since the preview (changed elsewhere)
      if (ok && result.data?.conflict === false) {
        setConflictReview(null);
        setResolutionMessage("These blocks no longer overlap. The calendar is up to date.");
        return;
      }

      if (!ok || !result.data?.updatedSchedule) {
        setConflictReview((review) => ({
          ...review,
          error: result.error || "Could not resolve schedule conflict.",
        }));
        return;
      }

      const { updatedSchedule, originalMoveTask } = result.data;

      setSchedules((current) =>
        current.map((schedule) =>
          schedule.id === updatedSchedule.id
            ? { ...schedule, ...updatedSchedule }
            : schedule
        )
      );
      setConflictReview(null);
      setResolutionMessage(
        `Moved ${originalMoveTask.title} to ${formatScheduleTime(updatedSchedule)}.`
      );
      setMessage("");
    } catch {
      setConflictReview((review) => ({ ...review, error: "Could not reach the server." }));
    } finally {
      setResolving(false);
    }
  };

  const getPriorityClass = (task) => {
    if (task.completion_status === "completed") {
      return "calendar-task-completed";
    }

    if (task.priority === "high") {
      return "calendar-task-high";
    }

    if (task.priority === "medium") {
      return "calendar-task-medium";
    }

    return "calendar-task-low";
  };

  return (
    <section className="calendar-page">

      <div className="calendar-view-header">
        <div className="calendar-header-side">
          <button type="button" className="calendar-today-button" onClick={goToToday}>
            Today
          </button>
        </div>

        <div className="calendar-month-nav">
          <button
            type="button"
            className="calendar-arrow"
            onClick={previousMonth}
            aria-label="Previous month"
          >
            <NavIcon name="chevronLeft" />
          </button>

          <div className="calendar-month-title">
            <h1>{monthLabel}</h1>
            <p>Double-click a day to add a task.</p>
          </div>

          <button
            type="button"
            className="calendar-arrow"
            onClick={nextMonth}
            aria-label="Next month"
          >
            <NavIcon name="chevronRight" />
          </button>
        </div>

        <div className="calendar-header-side calendar-header-side--end">
          <button
            type="button"
            className={
              conflictPairs.length > 0
                ? "calendar-conflict-button calendar-conflict-button--active"
                : "calendar-conflict-button"
            }
            onClick={handleResolveConflict}
            disabled={resolving || conflictPairs.length === 0}
            title={
              conflictPairs.length > 0
                ? "Review overlapping study blocks before anything changes"
                : "No overlapping study blocks"
            }
          >
            {conflictPairs.length > 0
              ? `Resolve conflicts (${conflictPairs.length})`
              : "No conflicts"}
          </button>
        </div>
      </div>

      {loading && (
        <p className="calendar-status-message">
          Loading Calendar tasks...
        </p>
      )}

      {message && (
        <p className="calendar-error-message">
          {message}
        </p>
      )}
      {resolutionMessage && (
        <p className="calendar-status-message">
          {resolutionMessage}
        </p>
      )}

      <div className="full-calendar-grid">

        {[
          "Sunday",
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
        ].map((dayName) => (
          <div
            key={dayName}
            className="full-calendar-heading"
          >
            {dayName}
          </div>
        ))}

        {calendarCells.map((day, index) => {
          const dayTasks =
            getTasksForDay(day);

          const daySchedules =
            getSchedulesForDay(day);

          return (
            <div
              key={`${year}-${month}-${index}`}
              className={
                isToday(day)
                  ? "full-calendar-day current-day"
                  : "full-calendar-day"
              }
              title={day ? "Double-click to add a task on this day" : undefined}
              onDoubleClick={(event) => {
                if (day && !event.target.closest("button")) {
                  onAddTaskForDate?.(toDateKey(year, month, day));
                }
              }}
            >
              {day && (
                <>
                  <div className="full-calendar-date">
                    {day}
                  </div>

                  <div className="calendar-day-tasks">
                    {daySchedules.map((schedule) => {
                      const scheduledTask =
                        schedule.tasks;

                      return (
                        <button
                          type="button"
                          key={`schedule-${schedule.id}`}
                          className={`calendar-task-chip calendar-schedule-chip ${getPriorityClass(
                            scheduledTask || {}
                          )}${conflictIds.has(schedule.id) ? " calendar-schedule-chip--conflict" : ""}`}
                          onClick={() => {
                            if (scheduledTask) {
                              onEditTask?.(scheduledTask);
                            }
                          }}
                          title={
                            scheduledTask
                              ? "Scheduled task - click to edit"
                              : "Scheduled time block"
                          }
                        >
                          {formatScheduleTime(schedule)}
                          {" · "}
                          {scheduledTask?.title ||
                            "Scheduled block"}
                        </button>
                      );
                    })}
                    {dayTasks.map((task) => (
                      <button
                        type="button"
                        key={task.id}
                        className={`calendar-task-chip ${getPriorityClass(
                          task
                        )}`}
                        onClick={() =>
                          onEditTask?.(task)
                        }
                        title="Click to edit task"
                      >
                        {task.title}
                      </button>
                    ))}

                  </div>
                </>
              )}
            </div>
          );
        })}

      </div>

      {conflictReview && (
        <ConflictReview
          result={conflictReview.result}
          error={conflictReview.error}
          applying={resolving && Boolean(conflictReview.result)}
          remaining={conflictPairs.length}
          onApply={applyConflictResolution}
          onCancel={() => setConflictReview(null)}
        />
      )}
    </section>
  );
}

export default CalendarView;
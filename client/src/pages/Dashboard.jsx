
import { useEffect, useRef, useState } from "react";

import AddTask from "./AddTask";
import TaskList from "./TaskList";
import PrioritizedTodo from "./PrioritizedTodo";
import CalendarView from "./CalendarView";
import DailySummary from "./DailySummary";
import WeeklySummary from "./WeeklySummary";
import Preferences from "./Preferences";
import CanvasIntegration from "./CanvasIntegration";

import { useAuth } from "../context/AuthContext";
import "./Dashboard.css";
import "./AppUI.css";
import { applyTheme, getInitialTheme, saveTheme } from "../theme.js";

const ADD_TASK_MODAL_ANIMATION_MS = 180;

const CHAT_SUGGESTIONS = [
  ["What should I work on first?", "text"],
  ["Which deadlines are coming up this week?", "text"],
  ["Plan my next study session.", "schedule"],
];

function Dashboard() {
  const { user, logout } = useAuth();

  const [activeView, setActiveView] = useState("dashboard");
  const [showAddTask, setShowAddTask] = useState(false);
  const [isAddTaskClosing, setIsAddTaskClosing] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [taskRefreshKey, setTaskRefreshKey] = useState(0);

  const [chatInput, setChatInput] = useState("");
  const [availableMinutes, setAvailableMinutes] = useState(120);
  const [chatResponseMode, setChatResponseMode] = useState("text");

  const [chatMessages, setChatMessages] = useState([
    {
      role: "assistant",
      content:
        "Hello! I can help organize your tasks and upcoming deadlines.",
    },
  ]);

  const [chatLoading, setChatLoading] = useState(false);
  const chatScrollRef = useRef(null);
  const chatInputRef = useRef(null);
  const [chatError, setChatError] = useState("");

  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // keep the newest chat message in view
  useEffect(() => {
    const box = chatScrollRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [chatMessages, chatLoading]);

  // only an explicit toggle is saved; until then the app keeps following the computer's setting
  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    saveTheme(next);
    setTheme(next);
  };

  const today = new Date();

  const monthName = today.toLocaleString("default", {
    month: "long",
  });

  const year = today.getFullYear();
  const calendarYear = today.getFullYear();
  const calendarMonth = today.getMonth();

  const daysInMonth = new Date(
    calendarYear,
    calendarMonth + 1,
    0
  ).getDate();

  const firstDayOfMonth = new Date(
    calendarYear,
    calendarMonth,
    1
  ).getDay();

  const dashboardCalendarCells = [];

  for (let i = 0; i < firstDayOfMonth; i += 1) {
    dashboardCalendarCells.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    dashboardCalendarCells.push(day);
  }

  while (dashboardCalendarCells.length % 7 !== 0) {
    dashboardCalendarCells.push(null);
  }

  const getTasksForDashboardDay = (day) => {
    if (!day) {
      return [];
    }

    return tasks.filter((task) => {
      if (!task.due_date) {
        return false;
      }

      const dueDate = new Date(task.due_date);

      return (
        dueDate.getFullYear() === calendarYear &&
        dueDate.getMonth() === calendarMonth &&
        dueDate.getDate() === day
      );
    });
  };

  const openAddTaskModal = () => {
    setEditingTask(null);
    setIsAddTaskClosing(false);
    setShowAddTask(true);
  };

  const openEditTaskModal = (task) => {
    setEditingTask(task);
    setIsAddTaskClosing(false);
    setShowAddTask(true);
  };

  const closeAddTaskModal = () => {
    setIsAddTaskClosing(true);

    window.setTimeout(() => {
      setShowAddTask(false);
      setIsAddTaskClosing(false);
      setEditingTask(null);
    }, ADD_TASK_MODAL_ANIMATION_MS);
  };

  const toggleAddTaskModal = () => {
    if (showAddTask) {
      closeAddTaskModal();
    } else {
      openAddTaskModal();
    }
  };

  useEffect(() => {
    if (!showAddTask) {
      return;
    }

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        closeAddTaskModal();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [showAddTask]);

  const handleTaskSaved = (savedTask) => {
    if (savedTask) {
      setTasks((currentTasks) => {
        const alreadyTracked = currentTasks.some(
          (currentTask) => currentTask.id === savedTask.id
        );

        return alreadyTracked
          ? currentTasks.map((currentTask) =>
              currentTask.id === savedTask.id
                ? savedTask
                : currentTask
            )
          : [...currentTasks, savedTask];
      });
    }

    closeAddTaskModal();
    setTaskRefreshKey((current) => current + 1);
  };

  // Existing AI Chat backend request handler
  const handleSendChatMessage = async (event) => {
    event.preventDefault();

    const trimmedMessage = chatInput.trim();
    const requestedMode = chatResponseMode;
    const requestedMinutes = Number(availableMinutes);

    if (!trimmedMessage || !user?.id || chatLoading) {
      return;
    }

    if (
      !Number.isSafeInteger(requestedMinutes) ||
      requestedMinutes < 0
    ) {
      setChatError(
        "Available study time must be a nonnegative whole number."
      );
      return;
    }

    setChatError("");

    setChatMessages((messages) => [
      ...messages,
      {
        role: "user",
        content: trimmedMessage,
      },
    ]);

    setChatInput("");
    setChatLoading(true);

    try {
      const token = localStorage.getItem("omni_ai_token");

      if (!token) {
        throw new Error(
          "Please log in before requesting a study schedule."
        );
      }

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/ai/chat`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            message: trimmedMessage,
            available_minutes: requestedMinutes,
            response_mode: requestedMode,
            schedule_start_time:
              requestedMode === "schedule"
                ? new Date().toISOString()
                : undefined,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Could not generate AI response."
        );
      }

      if (requestedMode === "schedule") {
        const aiResponse = result.data?.response;
        const savedSchedules = result.data?.schedules;

        if (
          !aiResponse ||
          !Array.isArray(aiResponse.schedule) ||
          !Array.isArray(savedSchedules)
        ) {
          throw new Error(
            "The server returned an invalid schedule."
          );
        }

        setChatMessages((messages) => [
          ...messages,
          {
            role: "assistant",
            content:
              aiResponse.message ||
              "Here is your study schedule.",
            schedules: savedSchedules,
          },
        ]);

        setTaskRefreshKey((current) => current + 1);
      } else {
        setChatMessages((messages) => [
          ...messages,
          {
            role: "assistant",
            content: String(result.data?.response ?? ""),
          },
        ]);
      }
    } catch (error) {
      console.error("AI Chat failed:", error);

      setChatError(
        error.message || "Could not generate AI response."
      );
    } finally {
      setChatLoading(false);
    }
  };

  // Shared AI Chat interface
  // Works on Dashboard and the dedicated AI Chat page.
  const renderAiChat = () => (
    <aside className="ai-chat-card" aria-label="Omni AI assistant">
      <header className="chat-header">
        <div className="ai-avatar" aria-hidden="true">✦</div>
        <div>
          <h2 className="chat-title">Omni AI</h2>
          <p className="chat-subtitle">
            Claude Sonnet · knows your saved tasks
          </p>
        </div>
      </header>

      <div className="chat-messages" ref={chatScrollRef} aria-live="polite">
        {chatMessages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={
              message.role === "user"
                ? "chat-message user-message"
                : "chat-message"
            }
          >
            {message.role === "assistant" && (
              <div className="ai-avatar" aria-hidden="true">✦</div>
            )}

            <div className="chat-bubble">
              <p>{message.content}</p>

              {Array.isArray(message.schedules) &&
                message.schedules.length > 0 && (
                  <div className="generated-schedule">
                    <h4>Your Study Schedule</h4>

                    {message.schedules.map((block, index) => (
                      <div
                        className="schedule-block"
                        key={
                          block.id ||
                          `${block.task_id}-${index}`
                        }
                      >
                        <strong>
                          {block.task_title || "Study Task"}
                        </strong>

                        <p>
                          {new Date(
                            block.start_time
                          ).toLocaleString([], {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                          {" – "}
                          {new Date(
                            block.end_time
                          ).toLocaleTimeString([], {
                            timeStyle: "short",
                          })}
                        </p>

                        <small>
                          {block.allocated_minutes} minutes
                        </small>
                      </div>
                    ))}
                  </div>
                )}
            </div>

            {message.role === "user" && (
              <div className="user-chat-avatar" aria-hidden="true">
                {(user?.name || user?.email || "U")
                  .charAt(0)
                  .toUpperCase()}
              </div>
            )}
          </div>
        ))}

        {chatMessages.length === 1 && !chatLoading && (
          <div className="chat-suggestions">
            {CHAT_SUGGESTIONS.map(([label, mode]) => (
              <button
                type="button"
                key={label}
                className="chat-chip"
                onClick={() => {
                  setChatResponseMode(mode);
                  setChatInput(label);
                  chatInputRef.current?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {chatLoading && (
          <div className="chat-message">
            <div className="ai-avatar" aria-hidden="true">✦</div>

            <div className="chat-bubble chat-typing">
              <span className="sr-only">Omni AI is thinking...</span>
              <i /><i /><i />
            </div>
          </div>
        )}
      </div>

      {chatError && (
        <div className="chat-error" role="alert">
          {chatError}
        </div>
      )}

      <form
        className="chat-form"
        onSubmit={handleSendChatMessage}
      >
        <div className="chat-time-row">
          <div
            className="chat-mode-toggle"
            role="group"
            aria-label="AI response mode"
          >
            {[
              ["text", "Chat"],
              ["schedule", "Schedule"],
            ].map(([mode, label]) => (
              <button
                type="button"
                key={mode}
                aria-pressed={chatResponseMode === mode}
                onClick={() => setChatResponseMode(mode)}
                disabled={chatLoading}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="chat-time" htmlFor="available-minutes">
            Available
            <input
              id="available-minutes"
              type="number"
              min="0"
              value={availableMinutes}
              onChange={(e) =>
                setAvailableMinutes(e.target.value)
              }
            />
            min
          </label>
        </div>

        <div className="chat-input-row">
          <input
            ref={chatInputRef}
            type="text"
            value={chatInput}
            onChange={(e) =>
              setChatInput(e.target.value)
            }
            placeholder={
              chatResponseMode === "schedule"
                ? "Describe what you want scheduled..."
                : "Ask Omni AI about your tasks..."
            }
            disabled={chatLoading}
            aria-label="AI Chat message"
          />

          <button
            type="submit"
            disabled={chatLoading || !chatInput.trim()}
          >
            {chatLoading ? "Sending..." : "Send"}
          </button>
        </div>
      </form>
    </aside>
  );

  return (
    <div
      className={`dashboard-page app-ui ${
        theme === "dark" ? "dark-mode" : ""
      }`}
    >
      {/* SIDEBAR */}
      <aside className="dashboard-sidebar">
        <h2 className="sidebar-logo">
          Omni <span>AI</span>
        </h2>

        <nav
          className="sidebar-nav"
          aria-label="Main navigation"
        >
          {/* Dashboard */}
          <button
            type="button"
            className={
              activeView === "dashboard"
                ? "sidebar-item active-menu"
                : "sidebar-item"
            }
            onClick={() => setActiveView("dashboard")}
          >
            <span>⌂</span>
            Dashboard
          </button>

          {/* To-Do List */}
          <button
            type="button"
            className={
              activeView === "todo"
                ? "sidebar-item active-menu"
                : "sidebar-item"
            }
            onClick={() => setActiveView("todo")}
          >
            <span>☷</span>
            To-Do List
          </button>

          {/* Calendar */}
          <button
            type="button"
            className={
              activeView === "calendar"
                ? "sidebar-item active-menu"
                : "sidebar-item"
            }
            onClick={() => setActiveView("calendar")}
          >
            <span>▣</span>
            Calendar
          </button>

          {/* AI Chat */}
          <button
            type="button"
            className={
              activeView === "ai"
                ? "sidebar-item active-menu"
                : "sidebar-item"
            }
            onClick={() => setActiveView("ai")}
          >
            <span>✎</span>
            AI Chat
          </button>

          {/* Preferences */}
          <button
            type="button"
            className={
              activeView === "preferences"
                ? "sidebar-item active-menu"
                : "sidebar-item"
            }
            onClick={() => setActiveView("preferences")}
          >
            <span>⚙</span>
            Preferences
          </button>

          {/* Canvas Integration */}
          <button
            type="button"
            className={
              activeView === "canvas"
                ? "sidebar-item active-menu"
                : "sidebar-item"
            }
            onClick={() => setActiveView("canvas")}
          >
            <span>▤</span>
            Canvas Integration
          </button>
        </nav>

        {/* Theme and Account Controls */}
        <div className="sidebar-account-controls">
          <div className="theme-toggle-section">
            <span className="theme-toggle-label">
              {theme === "dark" ? "Dark Mode" : "Light Mode"}
            </span>

            <button
              type="button"
              className={`theme-toggle ${
                theme === "dark"
                  ? "theme-toggle--dark"
                  : ""
              }`}
              onClick={toggleTheme}
              aria-label="Toggle dark and light mode"
            >
              <span className="theme-toggle-knob">
                {theme === "dark" ? "☾" : "☀"}
              </span>
            </button>
          </div>

          {/* User Profile */}
          <div className="user-section">
            <div className="user-profile-row">
              <div className="user-avatar">
                {(user?.name || user?.email || "H")
                  .charAt(0)
                  .toUpperCase()}
              </div>

              <div>
                <strong>
                  {user?.name ||
                    user?.display_name ||
                    user?.email ||
                    "Omni AI User"}
                </strong>

                <small>Omni AI User</small>
              </div>
            </div>

            <button
              type="button"
              className="logout-button"
              onClick={logout}
            >
              Log Out
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="dashboard-main">
        {/* Preferences */}
        {activeView === "preferences" && (
          <Preferences />
        )}

        {/* Canvas Integration */}
        {activeView === "canvas" && (
          <CanvasIntegration />
        )}

        {/* Dedicated AI Chat Page */}
        {activeView === "ai" && (
          <section className="full-ai-view">
            <div className="calendar-header">
              <div>
                <h1>AI Chat</h1>
                <p>
                  Get personalized task recommendations
                  and generate study schedules.
                </p>
              </div>
            </div>

            {renderAiChat()}
          </section>
        )}

        {/* DASHBOARD VIEW */}
        {activeView === "dashboard" && (
          <>
            <div className="dashboard-top-row">
              {/* Calendar */}
              <section className="dashboard-calendar-card">
                <div className="calendar-top-header">
                  <h1>
                    {monthName} {year}
                  </h1>

                  <div className="calendar-actions">
                    <button
                      className="text-action-button"
                      onClick={toggleAddTaskModal}
                    >
                      + Add Task
                    </button>

                    <button
                      className="text-action-button"
                      disabled
                      title="Canvas integration is a later sprint task."
                    >
                      📥 Import from Canvas
                    </button>
                  </div>
                </div>

                <div className="calendar-grid">
                  {[
                    "Sunday",
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                    "Friday",
                    "Saturday",
                  ].map((day) => (
                    <div
                      key={day}
                      className="calendar-heading"
                    >
                      {day}
                    </div>
                  ))}

                  {dashboardCalendarCells.map(
                    (day, index) => {
                      const dayTasks = day
                        ? getTasksForDashboardDay(day)
                        : [];

                      return (
                        <div
                          key={`${calendarYear}-${calendarMonth}-${index}`}
                          className={
                            day === today.getDate()
                              ? "calendar-day dashboard-current-day"
                              : "calendar-day"
                          }
                        >
                          {day && (
                            <>
                              <span className="calendar-number">
                                {day}
                              </span>

                              <div className="dashboard-calendar-tasks">
                                {dayTasks
                                  .slice(0, 3)
                                  .map((task) => (
                                    <button
                                      type="button"
                                      key={task.id}
                                      className={`dashboard-calendar-task dashboard-calendar-task-${
                                        task.priority || "low"
                                      }`}
                                      title={task.title}
                                      onClick={() =>
                                        openEditTaskModal(task)
                                      }
                                    >
                                      {task.title}
                                    </button>
                                  ))}

                                {dayTasks.length > 3 && (
                                  <button
                                    type="button"
                                    className="dashboard-calendar-more"
                                    onClick={() =>
                                      setActiveView("calendar")
                                    }
                                  >
                                    +{dayTasks.length - 3} more
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    }
                  )}
                </div>
              </section>

              {/* AI Chat on Dashboard */}
              {renderAiChat()}
            </div>

            {/* Dashboard Bottom Row */}
            <div className="dashboard-bottom-row">
              <section className="todo-dashboard-card">
                <div className="section-title-row">
                  <h2>Tasks</h2>

                  <button
                    className="view-all-button"
                    onClick={() =>
                      setActiveView("todo")
                    }
                  >
                    Prioritized To-Do List
                  </button>
                </div>

                <TaskList
                  tasks={tasks}
                  setTasks={setTasks}
                  onEditTask={openEditTaskModal}
                  refreshKey={taskRefreshKey}
                />
              </section>

              <section className="summary-column">
                <DailySummary
                  onEditTask={openEditTaskModal}
                  refreshKey={taskRefreshKey}
                />

                <WeeklySummary
                  onEditTask={openEditTaskModal}
                  refreshKey={taskRefreshKey}
                />
              </section>
            </div>
          </>
        )}

        {/* FULL TO-DO LIST */}
        {activeView === "todo" && (
          <section className="full-todo-view">
            <div className="calendar-header">
              <div>
                <h1>Prioritized To-Do List</h1>

                <p>
                  Tasks returned by the backend
                  in prioritized order.
                </p>
              </div>

              <button
                className="add-task-header-button"
                onClick={toggleAddTaskModal}
              >
                + Add Task
              </button>
            </div>

            <PrioritizedTodo
              refreshKey={taskRefreshKey}
              onEditTask={openEditTaskModal}
            />
          </section>
        )}

        {/* CALENDAR VIEW */}
        {activeView === "calendar" && (
          <CalendarView
            refreshKey={taskRefreshKey}
            onEditTask={openEditTaskModal}
          />
        )}
      </main>

      {/* ADD TASK MODAL */}
      {(showAddTask || isAddTaskClosing) && (
        <div
          className={
            isAddTaskClosing
              ? "modal-overlay modal-overlay--closing"
              : "modal-overlay"
          }
          onClick={closeAddTaskModal}
        >
          <div
            className={
              isAddTaskClosing
                ? "add-task-modal add-task-modal--closing"
                : "add-task-modal"
            }
            onClick={(event) =>
              event.stopPropagation()
            }
            role="dialog"
            aria-modal="true"
            aria-label={
              editingTask
                ? "Edit Task"
                : "Add Task"
            }
          >
            <button
              type="button"
              className="modal-close-button"
              onClick={closeAddTaskModal}
              aria-label={
                editingTask
                  ? "Close Edit Task dialog"
                  : "Close Add Task dialog"
              }
            >
              ×
            </button>

            <AddTask
              task={editingTask}
              onTaskSaved={handleTaskSaved}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;

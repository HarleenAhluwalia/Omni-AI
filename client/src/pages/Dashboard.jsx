
import { useEffect, useRef, useState } from "react";

import AddTask from "./AddTask";
import StudyTimer from "./StudyTimer";
import TaskList from "./TaskList";
import PrioritizedTodo from "./PrioritizedTodo";
import CalendarView from "./CalendarView";
import DailySummary from "./DailySummary";
import WeeklySummary from "./WeeklySummary";
import Preferences from "./Preferences";
import CanvasIntegration from "./CanvasIntegration";
import Settings from "./Settings";
import { AVATAR_EVENT, getAvatar } from "../utils/avatar.js";

import { useAuth } from "../context/AuthContext";
import NavIcon from "./NavIcon";
import TypewriterText from "./TypewriterText";
import FormattedText from "./FormattedText";
import OmniSprite from "./OmniSprite";
import "./Dashboard.css";
import "./AppUI.css";
import { applyTheme, getInitialTheme, saveTheme } from "../theme.js";
import { toDateKey } from "../utils/dateKey.js";

const ADD_TASK_MODAL_ANIMATION_MS = 180;

// double-clicking a task chip inside a day should edit that task, not add a new one
const isOnButton = (event) => Boolean(event.target.closest("button"));

const SIDEBAR_KEY = "omni-sidebar";

// [view, label, icon]
const NAV_ITEMS = [
  ["dashboard", "Dashboard", "dashboard"],
  ["todo", "To-Do List", "todo"],
  ["calendar", "Calendar", "calendar"],
  ["timer", "Study Timer", "timer"],
  ["ai", "Omni AI", "ai"],
  ["preferences", "Preferences", "preferences"],
  ["canvas", "Canvas Integration", "canvas"],
  ["settings", "Settings", "settings"],
];

// "Fri, Dec 18 · 3:00 – 4:00 PM", or "Fri, Dec 18 · All day"
const formatTaskWhen = (task) => {
  const due = new Date(task.due_date);
  if (!task.has_due_time) {
    const day = due.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
    return `${day} · All day`;
  }
  const day = due.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  const end = due.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const start = task.start_time
    ? new Date(task.start_time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : null;
  return `${day} · ${start ? `${start} – ${end}` : `Due ${end}`}`;
};

const CHAT_SUGGESTIONS = [
  ["What should I work on first?", "text"],
  ["Which deadlines are coming up this week?", "text"],
  ["Add a 2-hour study session tomorrow at 3 PM.", "text"],
  ["Plan my next study session.", "schedule"],
];

function Dashboard() {
  const { user, token, logout } = useAuth();

  const [activeView, setActiveView] = useState("dashboard");
  const [showAddTask, setShowAddTask] = useState(false);
  const [isAddTaskClosing, setIsAddTaskClosing] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [newTaskDate, setNewTaskDate] = useState("");
  const [tasks, setTasks] = useState([]);
  const [taskRefreshKey, setTaskRefreshKey] = useState(0);
  // bumped when a task is completed or deleted from the dashboard list, so the summaries recount
  const [summaryRefreshKey, setSummaryRefreshKey] = useState(0);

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
  const [miniChatOpen, setMiniChatOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === "collapsed";
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((collapsed) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, collapsed ? "open" : "collapsed");
      } catch {
        // not saved; the toggle still works for this visit
      }
      return !collapsed;
    });
  };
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
  const chooseTheme = (next) => {
    saveTheme(next);
    setTheme(next);
  };

  const toggleTheme = () => chooseTheme(theme === "light" ? "dark" : "light");

  // the profile photo from Settings, also shown in the sidebar
  const [avatarUrl, setAvatarUrl] = useState(() => getAvatar(user?.id));
  useEffect(() => {
    const sync = () => setAvatarUrl(getAvatar(user?.id));
    sync();
    window.addEventListener(AVATAR_EVENT, sync);
    return () => window.removeEventListener(AVATAR_EVENT, sync);
  }, [user?.id]);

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

  const openAddTaskModal = (date = "") => {
    setEditingTask(null);
    setNewTaskDate(date);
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
            time_zone:
              Intl.DateTimeFormat().resolvedOptions().timeZone,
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
            typing: true,
          },
        ]);

        setTaskRefreshKey((current) => current + 1);
      } else {
        const createdTasks = Array.isArray(result.data?.created_tasks)
          ? result.data.created_tasks
          : [];

        setChatMessages((messages) => [
          ...messages,
          {
            role: "assistant",
            content: String(result.data?.response ?? ""),
            createdTasks,
            typing: true,
          },
        ]);

        // tasks Omni AI added show up on the calendar and lists right away
        if (createdTasks.length > 0) {
          setTasks((currentTasks) => [...currentTasks, ...createdTasks]);
          setTaskRefreshKey((current) => current + 1);
        }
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
  // onClose: shown as a close button when the chat opens from the corner character
  const renderAiChat = ({ onClose } = {}) => (
    <aside className="ai-chat-card" aria-label="Omni AI assistant">
      <header className="chat-header">
        <div className="ai-avatar" aria-hidden="true"><OmniSprite size={32} /></div>
        <div>
          <h2 className="chat-title">Omni AI</h2>
          <p className="chat-subtitle">
            Claude Sonnet · knows your saved tasks
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            className="chat-close"
            onClick={onClose}
            aria-label="Close Omni AI chat"
          >
            ×
          </button>
        )}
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
              <div className="ai-avatar" aria-hidden="true"><OmniSprite size={32} /></div>
            )}

            <div className="chat-bubble">
              {message.typing ? (
                <TypewriterText
                  text={message.content}
                  onDone={() =>
                    setChatMessages((messages) =>
                      messages.map((m, i) =>
                        i === index ? { ...m, typing: false } : m
                      )
                    )
                  }
                />
              ) : message.role === "assistant" ? (
                <FormattedText text={message.content} />
              ) : (
                <p>{message.content}</p>
              )}

              {!message.typing &&
                message.createdTasks?.length > 0 && (
                  <div className="generated-schedule">
                    <h4>Added to your calendar</h4>

                    {message.createdTasks.map((task) => (
                      <button
                        type="button"
                        className="schedule-block added-task-block"
                        key={task.id}
                        onClick={() => openEditTaskModal(task)}
                        title="Open this task"
                      >
                        <strong>{task.title}</strong>
                        <p>{formatTaskWhen(task)}</p>
                      </button>
                    ))}
                  </div>
                )}

              {!message.typing &&
                Array.isArray(message.schedules) &&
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
            <div className="ai-avatar" aria-hidden="true"><OmniSprite size={32} motion="lively" /></div>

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
        sidebarCollapsed ? "sidebar-collapsed " : ""
      }${
        theme === "dark" ? "dark-mode" : ""
      }`}
    >
      {/* SIDEBAR */}
      <aside className="dashboard-sidebar">
        <div className="sidebar-top">
          <h2 className="sidebar-logo">
            <OmniSprite size={36} />
            <span className="nav-label">Omni </span>
            <span className="logo-badge">AI</span>
          </h2>

          <button
            type="button"
            className="sidebar-collapse-button"
            onClick={toggleSidebar}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <NavIcon name={sidebarCollapsed ? "expand" : "collapse"} />
          </button>
        </div>

        <nav
          className="sidebar-nav"
          aria-label="Main navigation"
        >
          {NAV_ITEMS.map(([view, label, icon]) => (
            <button
              type="button"
              key={view}
              className={
                activeView === view
                  ? "sidebar-item active-menu"
                  : "sidebar-item"
              }
              aria-current={activeView === view ? "page" : undefined}
              onClick={() => setActiveView(view)}
              title={sidebarCollapsed ? label : undefined}
            >
              <NavIcon name={icon} />
              <span className="nav-label">{label}</span>
            </button>
          ))}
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
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" />
                ) : (
                  (user?.name || user?.email || "H")
                    .charAt(0)
                    .toUpperCase()
                )}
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
              <NavIcon name="logout" />
              <span className="nav-label">Log Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="dashboard-main">
        {/* Study Timer */}
        <div hidden={activeView !== "timer"}>
          <StudyTimer />
        </div>
        
        {/* Preferences */}
        {activeView === "preferences" && (
          <Preferences />
        )}

        {/* Canvas Integration */}
        {activeView === "canvas" && (
          <CanvasIntegration />
        )}

        {activeView === "settings" && (
          <Settings
            theme={theme}
            onThemeChange={chooseTheme}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={toggleSidebar}
          />
        )}

        {/* Dedicated AI Chat Page */}
        {activeView === "ai" && (
          <section className="full-ai-view">
            <div className="calendar-header">
              <div>
                <h1>Omni AI</h1>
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
                          title={day ? "Double-click to add a task on this day" : undefined}
                          onDoubleClick={(event) => {
                            if (day && !isOnButton(event)) {
                              openAddTaskModal(toDateKey(calendarYear, calendarMonth, day));
                            }
                          }}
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
                  onTasksChanged={() => setSummaryRefreshKey((key) => key + 1)}
                />
              </section>

              <section className="summary-column">
                <DailySummary
                  onEditTask={openEditTaskModal}
                  refreshKey={taskRefreshKey + summaryRefreshKey}
                />

                <WeeklySummary
                  onEditTask={openEditTaskModal}
                  refreshKey={taskRefreshKey + summaryRefreshKey}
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
                <h1>To-Do List</h1>

                <p>
                  Your tasks, highest priority first.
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
            onAddTaskForDate={openAddTaskModal}
          />
        )}
      </main>

      {/* Corner Omni AI on pages without the chat */}
      {!["dashboard", "ai"].includes(activeView) && (
        <div className="omni-buddy">
          {miniChatOpen && (
            <div className="omni-buddy-panel">
              {renderAiChat({ onClose: () => setMiniChatOpen(false) })}
            </div>
          )}

          <button
            type="button"
            className={
              miniChatOpen
                ? "omni-buddy-button omni-buddy-button--open"
                : "omni-buddy-button"
            }
            onClick={() => setMiniChatOpen((open) => !open)}
            aria-expanded={miniChatOpen}
            aria-label={
              miniChatOpen ? "Close Omni AI chat" : "Ask Omni AI"
            }
            title="Ask Omni AI"
          >
            <OmniSprite motion="lively" />
          </button>
        </div>
      )}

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
              initialDate={newTaskDate}
              onTaskSaved={handleTaskSaved}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;

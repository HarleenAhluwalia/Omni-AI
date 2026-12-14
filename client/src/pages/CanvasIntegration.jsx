
import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import {
  canvasImportPayload,
  canvasRequest,
  importableAssignmentPairs,
} from "../api/canvasApi";
import NavIcon from "./NavIcon";
import "./CanvasIntegration.css";

const API_URL = import.meta.env.VITE_API_URL;

const STATUS_LABELS = {
  locked: "Locked",
  imported: "Imported",
  pending: "Not imported",
};

// Canvas dates are plain "YYYY-MM-DD"; build them as local dates so the day never shifts.
function formatDueDate(value) {
  if (!value) return "No deadline";

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return `Due ${value}`;

  const [, year, month, day] = match.map(Number);
  return `Due ${new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;
}

function CanvasIntegration() {
  const { token } = useAuth();

  const [connected, setConnected] = useState(false);
  const [courses, setCourses] = useState([]);
  const [selectedCourse, setSelectedCourse] = useState("all");

  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);

  const [syncResult, setSyncResult] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const importablePairs = importableAssignmentPairs(courses);

  const visibleCourses =
    selectedCourse === "all"
      ? courses
      : courses.filter(
          (course) => String(course.id) === selectedCourse
        );

  const loadCourses = async () => {
    if (!token) {
      throw new Error("Please log in to use Canvas integration.");
    }

    const data = await canvasRequest(API_URL, token, "/canvas/courses");

    if (!Array.isArray(data?.courses)) {
      throw new Error("Invalid Canvas course response.");
    }

    setCourses(data.courses);
    return data.courses;
  };

  const handleConnect = async () => {
    if (loading || importing) return;

    if (connected) {
      setConnected(false);
      setCourses([]);
      setSelectedCourse("all");
      setSyncResult(null);
      setMessage("");
      setError("");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");

    try {
      await loadCourses();

      setConnected(true);
      setMessage("Connected to the Omni AI Canvas simulation.");
    } catch (err) {
      setConnected(false);
      setError(err.message || "Could not connect to Canvas.");
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async (assignmentPairs) => {
    if (!connected || importing || loading) return;

    const validPairs = (assignmentPairs || []).filter(
      (pair) =>
        Number.isInteger(pair.course_id) &&
        pair.course_id > 0 &&
        Number.isInteger(pair.assignment_id) &&
        pair.assignment_id > 0
    );

    if (validPairs.length === 0) {
      setMessage("No eligible assignments to import.");
      return;
    }

    if (!token) {
      setError("Please log in to use Canvas integration.");
      return;
    }

    setImporting(true);
    setError("");
    setMessage("");

    try {
      const data = await canvasRequest(
        API_URL,
        token,
        "/canvas/import",
        {
          method: "POST",
          body: JSON.stringify(canvasImportPayload(validPairs)),
        }
      );

      const result = {
        imported: Array.isArray(data?.imported)
          ? data.imported
          : [],
        updated: Array.isArray(data?.updated)
          ? data.updated
          : [],
        skipped: Array.isArray(data?.skipped)
          ? data.skipped
          : [],
        failed: Array.isArray(data?.failed)
          ? data.failed
          : [],
      };

      console.log("LATEST CANVAS SYNC RESULT:", result);
console.log("CANVAS SYNC DEBUG:", {
  time: new Date().toISOString(),
  result,
});
console.log("CANVAS RESULT RECEIVED:", {
  imported: result.imported.length,
  updated: result.updated.length,
  skipped: result.skipped.length,
  failed: result.failed.length,
});

setSyncResult(result);

      setMessage(
        result.failed.length > 0
          ? "Synchronization completed with some failures."
          : "Canvas synchronization completed."
      );

      // Refresh from the backend so imported statuses
      // reflect persisted Omni AI Tasks.
      try {
        await loadCourses();
      } catch (refreshError) {
        setError(
          `Import finished, but course refresh failed: ${
            refreshError.message
          }`
        );
      }
    } catch (err) {
      setError(err.message || "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  const handleImportAll = () => {
    handleImport(importablePairs);
  };

  const handleSingleImport = (course, assignment) => {
    handleImport([
      { course_id: course.id, assignment_id: assignment.id },
    ]);
  };

  
const getResultCount = (key) => {
  // Imported shows the total number of assignments
  // currently imported into Omni AI.
  if (key === "imported") {
    return courses.reduce(
      (total, course) =>
        total +
        (course.assignments || []).filter(
          (assignment) => assignment.imported === true
        ).length,
      0
    );
  }

  // Other counts reflect the latest synchronization.
  return syncResult?.[key]?.length || 0;
};


  useEffect(() => {
    // Clear connected state when the authenticated
    // application session changes.
    setConnected(false);
    setCourses([]);
    setSyncResult(null);
    setError("");
    setMessage("");
  }, [token]);

  return (
    <section className="canvas-integration-page">
      <div className="canvas-integration-header">
        <div>
          <h1>Canvas Integration</h1>
          <p>Import simulated Canvas assignments into Omni AI.</p>
        </div>
        <span className="canvas-integration-badge">Simulated Canvas</span>
      </div>

      <div className="canvas-integration-card canvas-integration-connection">
        <span className="canvas-integration-icon">
          <NavIcon name="canvas" />
        </span>

        <div className="canvas-integration-connection-text">
          <h2>Canvas connection</h2>
          <p className="canvas-integration-status">
            <span
              className={`canvas-integration-dot ${connected ? "connected" : ""}`}
            />
            {connected ? "Connected" : "Not connected"}
          </p>
        </div>

        <button
          type="button"
          className={`settings-button ${
            connected ? "" : "settings-button--primary"
          }`}
          onClick={handleConnect}
          disabled={loading || importing}
        >
          {loading
            ? "Connecting..."
            : connected
            ? "Disconnect"
            : "Connect Canvas"}
        </button>
      </div>

      {message && (
        <p className="canvas-integration-notice" role="status">
          {message}
        </p>
      )}

      {error && (
        <p
          className="canvas-integration-notice canvas-integration-notice--error"
          role="alert"
        >
          {error}
        </p>
      )}

      {syncResult && (
        <div className="canvas-integration-card">
          <h2>Latest sync</h2>

          <dl className="canvas-integration-stats">
            {[
              ["Total imported", "imported"],
              ["Updated", "updated"],
              ["Skipped", "skipped"],
              ["Failed", "failed"],
            ].map(([label, key]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{getResultCount(key)}</dd>
              </div>
            ))}
          </dl>

          {syncResult.failed.length > 0 && (
            <div className="canvas-integration-failures">
              <h3>Failed assignments</h3>

              {syncResult.failed.map((item, index) => (
                <p key={`${item.assignment_id}-${index}`}>
                  Assignment {item.assignment_id}:{" "}
                  {item.reason || "Unknown failure"}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="canvas-integration-card">
        <div className="canvas-integration-section-header">
          <h2>Courses & assignments</h2>

          {connected && courses.length > 0 && (
            <div className="canvas-integration-toolbar">
              <select
                aria-label="Filter by class"
                value={selectedCourse}
                onChange={(event) => setSelectedCourse(event.target.value)}
              >
                <option value="all">All classes</option>

                {courses.map((course) => (
                  <option key={course.id} value={String(course.id)}>
                    {course.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="settings-button settings-button--primary"
                onClick={handleImportAll}
                disabled={
                  importing || loading || importablePairs.length === 0
                }
              >
                {importing ? "Importing..." : "Import all"}
              </button>
            </div>
          )}
        </div>

        {!connected ? (
          <p className="canvas-integration-empty">
            Connect Canvas to see your courses and choose what to import.
          </p>
        ) : courses.length === 0 ? (
          <p className="canvas-integration-empty">No courses available.</p>
        ) : (
          visibleCourses.map((course) => {
            const assignments = course.assignments || [];

            return (
              <div className="canvas-integration-course" key={course.id}>
                <div className="canvas-integration-course-header">
                  <h3>{course.name}</h3>
                  <span>
                    {assignments.length}{" "}
                    {assignments.length === 1 ? "assignment" : "assignments"}
                  </span>
                </div>

                <ul>
                  {assignments.map((assignment) => {
                    const status = assignment.locked
                      ? "locked"
                      : assignment.imported
                      ? "imported"
                      : "pending";

                    return (
                      <li key={assignment.id}>
                        <div className="canvas-integration-assignment">
                          <strong>{assignment.title}</strong>
                          <span>
                            {formatDueDate(assignment.due_date)}
                            {assignment.points != null &&
                              ` · ${assignment.points} points`}
                          </span>
                        </div>

                        <span
                          className={`canvas-integration-pill canvas-integration-pill--${status}`}
                        >
                          {STATUS_LABELS[status]}
                        </span>

                        {!assignment.locked && (
                          <button
                            type="button"
                            className="settings-button"
                            aria-label={`${
                              assignment.imported ? "Sync again" : "Import"
                            }: ${assignment.title}`}
                            onClick={() =>
                              handleSingleImport(course, assignment)
                            }
                            disabled={importing || loading}
                          >
                            {assignment.imported ? "Sync again" : "Import"}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

export default CanvasIntegration;

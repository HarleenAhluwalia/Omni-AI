import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { AVATAR_EVENT, getAvatar, resizeImage, setAvatar } from "../utils/avatar.js";

const API = import.meta.env.VITE_API_URL;

// [title, one-line summary]; the full texts are written before launch
const POLICIES = [
  ["Privacy Policy", "What Omni AI stores about you and why."],
  ["Terms of Service", "The rules for using Omni AI."],
  ["Cookie Policy", "How the app uses browser storage."],
  ["Accessibility Statement", "Our commitment to an accessible app."],
  ["Community Guidelines", "How to use Omni AI responsibly."],
];

function Modal({ title, children, onClose }) {
  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="modal-close-button" onClick={onClose} aria-label="Close">
          ×
        </button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export default function Settings({ theme, onThemeChange, sidebarCollapsed, onToggleSidebar }) {
  const { user, token, logout } = useAuth();
  const [avatar, setAvatarState] = useState(() => getAvatar(user?.id));
  const [photoError, setPhotoError] = useState("");
  const [policy, setPolicy] = useState(null);
  const [dialog, setDialog] = useState(null); // "freeze" | "delete"
  const [confirmEmail, setConfirmEmail] = useState("");
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    const sync = () => setAvatarState(getAvatar(user?.id));
    window.addEventListener(AVATAR_EVENT, sync);
    return () => window.removeEventListener(AVATAR_EVENT, sync);
  }, [user?.id]);

  const name = user?.name || user?.display_name || "Omni AI User";
  const initial = (name || user?.email || "?").charAt(0).toUpperCase();

  const pickPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPhotoError("");
    try {
      setAvatar(user.id, await resizeImage(file));
    } catch (error) {
      setPhotoError(error.message);
    }
  };

  const closeDialog = () => {
    setDialog(null);
    setConfirmEmail("");
    setActionError("");
  };

  const runAccountAction = async (path, method, body) => {
    setWorking(true);
    setActionError("");
    try {
      const response = await fetch(`${API}${path}`, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: body ? JSON.stringify(body) : undefined,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Something went wrong. Try again.");
      if (method === "DELETE") setAvatar(user.id, null);
      await logout();
    } catch (error) {
      setActionError(error.message);
      setWorking(false);
    }
  };

  const emailMatches =
    confirmEmail.trim().toLowerCase() === String(user?.email || "").toLowerCase();

  return (
    <section className="settings-page">
      <div className="calendar-header">
        <div>
          <h1>Settings</h1>
          <p>Your profile, appearance, policies and account.</p>
        </div>
      </div>

      <div className="settings-card">
        <h2>Profile</h2>
        <div className="settings-profile">
          <div className="settings-avatar" aria-hidden="true">
            {avatar ? <img src={avatar} alt="" /> : initial}
          </div>
          <div className="settings-profile-text">
            <strong>{name}</strong>
            <span>{user?.email}</span>
          </div>
          <div className="settings-profile-actions">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={pickPhoto}
            />
            <button type="button" className="settings-button" onClick={() => fileRef.current?.click()}>
              {avatar ? "Change photo" : "Upload photo"}
            </button>
            {avatar && (
              <button type="button" className="settings-button settings-button--ghost" onClick={() => setAvatar(user.id, null)}>
                Remove
              </button>
            )}
          </div>
        </div>
        {photoError && <p className="settings-error" role="alert">{photoError}</p>}
        <p className="settings-note">Your photo is saved in this browser.</p>
      </div>

      <div className="settings-card">
        <h2>Appearance</h2>
        <div className="settings-row">
          <div>
            <strong>Theme</strong>
            <span>Light or dark, remembered on this device.</span>
          </div>
          <div className="settings-segmented" role="radiogroup" aria-label="Theme">
            {["light", "dark"].map((option) => (
              <button
                type="button"
                key={option}
                role="radio"
                aria-checked={theme === option}
                onClick={() => onThemeChange(option)}
              >
                {option === "light" ? "Light" : "Dark"}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row">
          <div>
            <strong>Compact sidebar</strong>
            <span>Show only icons in the sidebar.</span>
          </div>
          <label className="settings-switch">
            <input type="checkbox" checked={sidebarCollapsed} onChange={onToggleSidebar} />
            <span aria-hidden="true" />
            <span className="sr-only">Compact sidebar</span>
          </label>
        </div>
      </div>

      <div className="settings-card">
        <h2>Legal &amp; policies</h2>
        <ul className="settings-links">
          {POLICIES.map(([title, summary]) => (
            <li key={title}>
              <button type="button" onClick={() => setPolicy([title, summary])}>
                <span>
                  <strong>{title}</strong>
                  <span>{summary}</span>
                </span>
                <span aria-hidden="true">›</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="settings-card settings-card--danger">
        <h2>Account</h2>
        <div className="settings-row">
          <div>
            <strong>Freeze account</strong>
            <span>Sign out everywhere and pause your account. Log in again any time to unfreeze it.</span>
          </div>
          <button type="button" className="settings-button" onClick={() => setDialog("freeze")}>
            Freeze account
          </button>
        </div>
        <div className="settings-row">
          <div>
            <strong>Delete account</strong>
            <span>Permanently delete your account, tasks, schedules and preferences. This can't be undone.</span>
          </div>
          <button type="button" className="settings-button settings-button--danger" onClick={() => setDialog("delete")}>
            Delete account
          </button>
        </div>
      </div>

      {policy && (
        <Modal title={policy[0]} onClose={() => setPolicy(null)}>
          <p className="settings-modal-text">{policy[1]}</p>
          <p className="settings-modal-text settings-placeholder">
            The full {policy[0].toLowerCase()} will be published here before Omni AI launches.
          </p>
        </Modal>
      )}

      {dialog === "freeze" && (
        <Modal title="Freeze your account?" onClose={closeDialog}>
          <p className="settings-modal-text">
            You'll be signed out on every device. Your tasks stay safe, and logging in again unfreezes the account.
          </p>
          {actionError && <p className="settings-error" role="alert">{actionError}</p>}
          <div className="settings-modal-actions">
            <button type="button" className="settings-button settings-button--ghost" onClick={closeDialog}>
              Cancel
            </button>
            <button
              type="button"
              className="settings-button settings-button--primary"
              disabled={working}
              onClick={() => runAccountAction("/auth/account/freeze", "POST")}
            >
              {working ? "Freezing..." : "Freeze account"}
            </button>
          </div>
        </Modal>
      )}

      {dialog === "delete" && (
        <Modal title="Delete your account?" onClose={closeDialog}>
          <p className="settings-modal-text">
            This permanently deletes your account and everything in it: tasks, study blocks, preferences and
            notifications. <strong>It can't be undone.</strong>
          </p>
          <label className="settings-confirm-label" htmlFor="delete-confirm">
            Type <strong>{user?.email}</strong> to confirm
          </label>
          <input
            id="delete-confirm"
            className="settings-input"
            value={confirmEmail}
            onChange={(event) => setConfirmEmail(event.target.value)}
            autoComplete="off"
          />
          {actionError && <p className="settings-error" role="alert">{actionError}</p>}
          <div className="settings-modal-actions">
            <button type="button" className="settings-button settings-button--ghost" onClick={closeDialog}>
              Cancel
            </button>
            <button
              type="button"
              className="settings-button settings-button--danger"
              disabled={!emailMatches || working}
              onClick={() => runAccountAction("/auth/account", "DELETE", { confirm_email: confirmEmail })}
            >
              {working ? "Deleting..." : "Delete my account"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

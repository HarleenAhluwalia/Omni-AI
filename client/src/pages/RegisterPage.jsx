// same file in client-integration/src/pages/RegisterPage.jsx
import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import "./Login.css";

export default function RegisterPage({ onSuccess, onBackToLogin }) {
  const { register, error } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    const success = await register(name, email, password);
    setSubmitting(false);
    if (!success) return;
    if (onSuccess) onSuccess();
    else if (onBackToLogin) onBackToLogin(); // App.jsx only passes onBackToLogin
  }

  return (
    <div className="login-page">
      <form className="login-container" onSubmit={handleSubmit}>
        <h1 className="logo">Omni AI</h1>
        <h2>Create Account</h2>
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        <input
          className="login-input"
          aria-label="Name"
          placeholder="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          className="login-input"
          aria-label="Email"
          placeholder="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          className="login-input"
          aria-label="Password"
          placeholder="Password (at least 8 characters)"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          required
        />
        <button className="login-button" type="submit" disabled={submitting}>
          {submitting ? "Creating account..." : "Sign Up"}
        </button>
        {onBackToLogin && (
          <button type="button" className="link-button" onClick={onBackToLogin}>
            Back to login
          </button>
        )}
      </form>
    </div>
  );
}

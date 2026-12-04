// same file in client-integration/src/pages/RegisterPage.jsx
import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import AuthLayout from "./AuthLayout";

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
    <AuthLayout>
      <form className="login-container" onSubmit={handleSubmit}>
        <h2>Create your account</h2>
        <p className="auth-subtitle">Start planning in under a minute.</p>
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        <label className="field-label" htmlFor="register-name">Name</label>
        <input
          id="register-name"
          className="login-input"
          placeholder="Your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          required
        />
        <label className="field-label" htmlFor="register-email">Email</label>
        <input
          id="register-email"
          className="login-input"
          placeholder="you@school.edu"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
        <label className="field-label" htmlFor="register-password">Password</label>
        <input
          id="register-password"
          className="login-input"
          placeholder="At least 8 characters"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <button className="login-button" type="submit" disabled={submitting}>
          {submitting ? "Creating account..." : "Sign Up"}
        </button>
        {onBackToLogin && (
          <p className="auth-switch">
            Already have an account?{" "}
            <button type="button" className="link-button" onClick={onBackToLogin}>
              Log in
            </button>
          </p>
        )}
      </form>
    </AuthLayout>
  );
}

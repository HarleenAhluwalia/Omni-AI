import "./Login.css";

const FEATURES = [
  ["AI study plans", "Claude builds study blocks around your real deadlines."],
  ["Canvas import", "Bring your assignments in without retyping them."],
  ["One prioritized list", "See what matters first, every day."],
];

// Shared frame for the login, password reset and sign-up screens.
export default function AuthLayout({ children }) {
  return (
    <div className="login-page">
      <aside className="auth-brand">
        <p className="auth-logo">
          Omni <span>AI</span>
        </p>
        <div className="auth-pitch">
          <h1>Plan your semester with confidence.</h1>
          <ul className="auth-features">
            {FEATURES.map(([title, text]) => (
              <li key={title}>
                <span className="auth-check" aria-hidden="true">✓</span>
                <span>
                  <strong>{title}</strong>
                  {text}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="auth-foot">Tasks, calendar and AI planning in one place.</p>
      </aside>
      <main className="auth-panel">{children}</main>
    </div>
  );
}

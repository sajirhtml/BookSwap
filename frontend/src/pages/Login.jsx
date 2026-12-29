import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext.jsx";
import GoogleButton from "../components/GoogleButton.jsx";
import { useAuthForm } from "../lib/useAuthForm";

export default function Login() {
  const { login, status } = useAuth();
  const { run, busy, error } = useAuthForm();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const opening = status === "loading";

  if (!opening && status !== "guest") return <Navigate to={location.state?.from || "/dashboard"} replace />;

  function submit(e) {
    e.preventDefault();
    run(() => login(email.trim(), password));
  }

  return (
    <div className="auth-card">
      <h1>Log in</h1>
      {error && <div className="alert">{error}</div>}
      <GoogleButton busy={busy || opening} run={run} />
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email" type="email" autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} required
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password" type="password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} required
          />
        </div>
        <button className="btn btn-primary" disabled={busy || opening}>
          {busy || opening ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p className="muted small">
        <Link to="/forgot-password">Forgot your password?</Link>
      </p>
      <p className="muted small">
        No account? <Link to="/register" state={location.state}>Sign up</Link>. If you joined before we added Google
        login, sign up again with the same email to get your account back.
      </p>
    </div>
  );
}

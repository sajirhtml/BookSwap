import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext.jsx";
import GoogleButton from "../components/GoogleButton.jsx";
import { useAuthForm } from "../lib/useAuthForm";

export default function Register() {
  const { register, status } = useAuth();
  const { run, busy, error } = useAuthForm();
  const location = useLocation();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const opening = status === "loading";

  if (!opening && status !== "guest") return <Navigate to={location.state?.from || "/dashboard"} replace />;

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function submit(e) {
    e.preventDefault();
    run(() => register(form.name.trim(), form.email.trim(), form.password));
  }

  return (
    <div className="auth-card">
      <h1>Create account</h1>
      {error && <div className="alert">{error}</div>}
      <GoogleButton busy={busy || opening} run={run} />
      <form className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="name">Full name</label>
          <input id="name" autoComplete="name" maxLength={100} value={form.name} onChange={set("name")} required />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" value={form.email} onChange={set("email")} required />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password" type="password" autoComplete="new-password" minLength={6} value={form.password}
            onChange={set("password")} required
          />
        </div>
        <button className="btn btn-primary" disabled={busy || opening}>
          {busy || opening ? "Creating…" : "Sign up"}
        </button>
      </form>
      <p className="muted small">
        Already have an account? <Link to="/login" state={location.state}>Log in</Link>.
      </p>
    </div>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../AuthContext.jsx";
import { useAuthForm } from "../lib/useAuthForm";

export default function ForgotPassword() {
  const { resetPassword } = useAuth();
  const { run, busy, error } = useAuthForm();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const done = await run(() =>
      // Say the same thing either way, so this page doesn't reveal who has an account.
      resetPassword(email.trim()).catch((err) => {
        if (err.code !== "auth/user-not-found") throw err;
      })
    );
    setSent(done);
  }

  return (
    <div className="auth-card">
      <h1>Reset your password</h1>
      {error && <div className="alert">{error}</div>}
      {sent ? (
        <div className="notice">
          If there's an account for {email.trim()}, we've sent a link to choose a new password. Check your spam folder
          too.
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email" type="email" autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)} required
            />
          </div>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
        </form>
      )}
      <p className="muted small"><Link to="/login">Back to log in</Link></p>
    </div>
  );
}

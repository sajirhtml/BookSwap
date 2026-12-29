import { useEffect, useState } from "react";
import { useAuth } from "../AuthContext.jsx";
import { loginError } from "../firebase";

const WAIT_SECONDS = 60;

export default function VerifyBanner() {
  const { unverified, status, email, resend, recheck } = useAuth();
  const [wait, setWait] = useState(0);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!wait) return undefined;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  if (!unverified) return null;

  async function sendAgain() {
    setWait(WAIT_SECONDS);
    try {
      await resend();
      setMessage("Sent. Check your spam folder too.");
    } catch (err) {
      setMessage(loginError(err));
    }
  }

  async function check() {
    try {
      if (!(await recheck())) setMessage("Not verified yet. Open the link in the email first.");
    } catch (err) {
      setMessage(loginError(err));
    }
  }

  return (
    <div className="verify-banner" role="status">
      <div className="container">
        <p>
          <strong>Check your inbox.</strong> We sent a link to {email}.{" "}
          {status === "verify"
            ? "Open it to get your BookSwap account back."
            : "Open it to sell books and make offers."}
          {message && <span className="verify-message"> {message}</span>}
        </p>
        <div className="card-actions">
          <button className="btn btn-primary" onClick={check}>I've verified</button>
          <button className="btn btn-ghost" onClick={sendAgain} disabled={wait > 0}>
            {wait > 0 ? `Resend in ${wait}s` : "Resend link"}
          </button>
        </div>
      </div>
    </div>
  );
}

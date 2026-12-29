import { useState } from "react";
import { useAuth } from "../AuthContext.jsx";
import { loginError } from "../firebase";

// Busy and error handling shared by the login, sign-up and reset forms.
export function useAuthForm() {
  const { available, problem } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (err) {
      setError(loginError(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    run,
    busy: busy || !available,
    error: available ? error || problem : "Login isn't set up on this website yet. You can still browse books.",
  };
}

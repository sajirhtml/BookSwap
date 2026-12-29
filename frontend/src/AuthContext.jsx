import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { api } from "./api";
import { auth } from "./firebase";

const AuthContext = createContext(null);

// loading   finding out who this is
// guest     not logged in
// ready     logged in, `user` is their BookSwap account
// verify    logged in, but their old account stays locked until the email is verified
// offline   logged in, but BookSwap can't be reached
const GUEST = { status: "guest", user: null, email: null };

// A login token remembers "not verified" for up to an hour, so after the link
// is clicked we have to ask for a new one.
async function freshen(login) {
  if (!login.emailVerified) await login.reload().catch(() => {});
  const { claims } = await login.getIdTokenResult();
  if (login.emailVerified && !claims.email_verified) await login.getIdToken(true);
}

const sendLink = (login) => sendEmailVerification(login, { url: `${window.location.origin}/` });

export function AuthProvider({ children }) {
  const [state, setState] = useState({ ...GUEST, status: auth ? "loading" : "guest" });
  const [problem, setProblem] = useState(null);
  const newName = useRef("");

  // Opens the BookSwap account that belongs to a Firebase login.
  const openAccount = useCallback(async (login) => {
    const stillThem = () => auth.currentUser?.uid === login.uid;
    try {
      await freshen(login);
      const user = await api("/auth/session", { method: "POST", body: { name: newName.current } });
      if (stillThem()) setState({ status: "ready", user, email: login.email });
    } catch (err) {
      if (!stillThem()) return;
      if (err.reason === "verify_email") {
        setState({ status: "verify", user: null, email: login.email });
      } else if ([400, 401, 403, 409].includes(err.status)) {
        setProblem(err.message);
        await signOut(auth);
      } else {
        // Our trouble, not theirs, so don't log them out.
        setState((now) => (now.status === "ready" ? now : { status: "offline", user: null, email: login.email }));
      }
    }
  }, []);

  useEffect(() => {
    if (!auth) return undefined;
    return onAuthStateChanged(auth, (login) => {
      if (!login) {
        newName.current = "";
        return setState(GUEST);
      }
      setProblem(null);
      setState((now) => (now.status === "guest" ? { ...now, status: "loading" } : now));
      openAccount(login);
    });
  }, [openAccount]);

  const unverified = state.status === "verify" || (state.status === "ready" && !state.user.email_verified);

  // Usually they click the link in another tab, then come back to this one.
  const recheck = useCallback(async () => {
    const login = auth?.currentUser;
    if (!login) return false;
    await login.reload();
    if (login.emailVerified) await openAccount(login);
    return login.emailVerified;
  }, [openAccount]);

  useEffect(() => {
    if (!unverified) return undefined;
    const onFocus = () => recheck().catch(() => {});
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [unverified, recheck]);

  const value = useMemo(
    () => ({
      ...state,
      loading: state.status === "loading",
      available: Boolean(auth),
      unverified,
      problem,
      recheck,
      retry: () => openAccount(auth.currentUser),
      resend: () => sendLink(auth.currentUser),
      // These only log in to Firebase. The listener above does the rest.
      async login(email, password) {
        setProblem(null);
        await signInWithEmailAndPassword(auth, email, password);
      },
      async loginWithGoogle() {
        setProblem(null);
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        await signInWithPopup(auth, provider);
      },
      async register(name, email, password) {
        setProblem(null);
        newName.current = name;
        try {
          const { user } = await createUserWithEmailAndPassword(auth, email, password);
          // The banner has a Resend button if this doesn't go through.
          await sendLink(user).catch(() => {});
        } catch (err) {
          newName.current = "";
          throw err;
        }
      },
      resetPassword: (email) => sendPasswordResetEmail(auth, email, { url: `${window.location.origin}/login` }),
      async logout() {
        newName.current = "";
        await signOut(auth);
      },
    }),
    [state, problem, unverified, recheck, openAccount]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

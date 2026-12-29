import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext.jsx";
import { useState } from "react";

export default function Navbar() {
  const { user, email, loading, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <header className="nav">
      <div className="container nav-inner">
        <Link to="/" className="brand">
          Book<span>Swap</span>
        </Link>
        <button
          className="nav-toggle"
          aria-label="Toggle navigation"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M6 6L18 18M6 18L18 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7H21M3 12H21M3 17H21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          )}
        </button>

        <div className={`nav-menu ${open ? "open" : ""}`}>
          <nav className="nav-links">
            <NavLink to="/" end onClick={() => setOpen(false)}>Browse</NavLink>
            {user && <NavLink to="/dashboard" onClick={() => setOpen(false)}>My listings</NavLink>}
            {user && <NavLink to="/wishlist" onClick={() => setOpen(false)}>Wishlist</NavLink>}
            {user && <NavLink to="/offers" onClick={() => setOpen(false)}>My offers</NavLink>}
            {user && <NavLink to="/transactions" onClick={() => setOpen(false)}>Transactions</NavLink>}
          </nav>
          <div className="nav-actions">
          {loading ? null : email ? (
            <>
              {user && <Link className="btn btn-primary" to="/sell" onClick={() => setOpen(false)}>+ New listing</Link>}
              <span className="who">{user ? user.name : email}</span>
              <button
                className="btn btn-ghost"
                onClick={() => {
                  setOpen(false);
                  navigate("/");
                  logout();
                }}
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link className="btn btn-ghost" to="/login" onClick={() => setOpen(false)}>Log in</Link>
              <Link className="btn btn-primary" to="/register" onClick={() => setOpen(false)}>Sign up</Link>
            </>
          )}
          </div>
        </div>
      </div>
    </header>
  );
}

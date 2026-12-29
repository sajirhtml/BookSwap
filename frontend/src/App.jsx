import { Routes, Route, Navigate, useLocation, Link } from "react-router-dom";
import Navbar from "./components/Navbar.jsx";
import VerifyBanner from "./components/VerifyBanner.jsx";
import { useAuth } from "./AuthContext.jsx";
import Browse from "./pages/Browse.jsx";
import ListingDetail from "./pages/ListingDetail.jsx";
import CreateListing from "./pages/CreateListing.jsx";
import EditListing from "./pages/EditListing.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Wishlist from "./pages/Wishlist.jsx";
import MyOffers from "./pages/MyOffers.jsx";
import Transactions from "./pages/Transactions.jsx";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";

function Protected({ children, verified = false }) {
  const { status, unverified, loading, retry } = useAuth();
  const location = useLocation();
  if (loading) return <div className="container"><p className="muted">Loading…</p></div>;
  if (status === "guest") return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (status === "offline") {
    return (
      <div className="empty">
        <h2>Can't open your account right now</h2>
        <p className="muted">You're still logged in. Please try again in a moment.</p>
        <button className="btn btn-primary" onClick={retry}>Try again</button>
      </div>
    );
  }
  if (status === "verify" || (verified && unverified)) {
    return (
      <div className="empty">
        <h2>Verify your email first</h2>
        <p className="muted">
          {status === "verify"
            ? "You already have a BookSwap account. It opens as soon as you click the link we sent you."
            : "Click the link we sent you, then you can list books and make offers."}
        </p>
      </div>
    );
  }
  return children;
}

export default function App() {
  return (
    <>
      <Navbar />
      <VerifyBanner />
      <main className="container">
        <Routes>
          <Route path="/" element={<Browse />} />
          <Route path="/listings/:id" element={<ListingDetail />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/sell" element={<Protected verified><CreateListing /></Protected>} />
          <Route path="/listings/:id/edit" element={<Protected><EditListing /></Protected>} />
          <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
          <Route path="/wishlist" element={<Protected><Wishlist /></Protected>} />
          <Route path="/offers" element={<Protected><MyOffers /></Protected>} />
          <Route path="/transactions" element={<Protected><Transactions /></Protected>} />
          <Route path="*" element={<div className="empty"><h2>Page not found</h2></div>} />
        </Routes>
      </main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <div className="brand">Book<span>Swap</span></div>
            <p className="muted small">Exchange books with your local community — discover, list, and swap.</p>
          </div>

          <div className="footer-col">
            <h4>Explore</h4>
            <nav className="footer-links">
              <Link to="/">Browse</Link>
              <Link to="/sell">Sell</Link>
              <Link to="/wishlist">Wishlist</Link>
              <Link to="/offers">My offers</Link>
              <Link to="/transactions">Transactions</Link>
              <Link to="/dashboard">Dashboard</Link>
            </nav>
          </div>

          <div className="footer-col">
            <h4>Support</h4>
            <a href="/help">Help Center</a>
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
          </div>

          <div className="footer-col">
            <h4>Contact</h4>
            <p className="small muted">hello@bookswap.example</p>
            <div className="social-icons">
              <a href="#" aria-label="twitter" className="icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M20 7.5c-.6.25-1.25.42-1.95.5.7-.42 1.24-1.08 1.5-1.86-.67.4-1.42.7-2.2.86A3.6 3.6 0 0014.5 6c-1.98 0-3.6 1.6-3.6 3.6 0 .28.03.55.08.82C7.8 10.25 5.1 8.6 3.27 6.1c-.3.53-.47 1.14-.47 1.8 0 1.24.63 2.33 1.6 2.97-.58-.02-1.12-.18-1.6-.44v.04c0 1.74 1.24 3.2 2.88 3.53-.3.08-.62.12-.95.12-.23 0-.46-.02-.68-.06.46 1.44 1.8 2.48 3.4 2.51A7.2 7.2 0 013 18.4 10.15 10.15 0 008.6 20c6.04 0 9.35-5 9.35-9.34v-.43c.64-.46 1.12-1.04 1.53-1.7-.58.26-1.2.43-1.85.5z" fill="currentColor"/></svg>
              </a>
              <a href="#" aria-label="instagram" className="icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M7 2h10a5 5 0 015 5v10a5 5 0 01-5 5H7a5 5 0 01-5-5V7a5 5 0 015-5zm5 6.2a4.8 4.8 0 100 9.6 4.8 4.8 0 000-9.6zm5.2-2.3a1.12 1.12 0 11-2.24 0 1.12 1.12 0 012.24 0z" fill="currentColor"/></svg>
              </a>
              <a href="#" aria-label="github" className="icon">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 .5a12 12 0 00-3.8 23.4c.6.1.8-.26.8-.58v-2.03c-3.3.72-4-1.6-4-1.6-.54-1.38-1.3-1.75-1.3-1.75-1.07-.73.08-.72.08-.72 1.18.08 1.8 1.21 1.8 1.21 1.05 1.8 2.76 1.28 3.43.98.1-.76.42-1.28.76-1.57-2.64-.3-5.42-1.32-5.42-5.88 0-1.3.47-2.36 1.24-3.2-.12-.3-.54-1.52.12-3.17 0 0 1-.32 3.3 1.22a11.4 11.4 0 016 0c2.3-1.54 3.3-1.22 3.3-1.22.66 1.65.24 2.87.12 3.17.77.84 1.24 1.9 1.24 3.2 0 4.57-2.8 5.58-5.46 5.88.43.38.82 1.12.82 2.26v3.34c0 .32.2.7.82.58A12 12 0 0012 .5z" fill="currentColor"/></svg>
              </a>
            </div>
          </div>
        </div>
        <div className="container footer-bottom small muted">© {new Date().getFullYear()} BookSwap — All rights reserved.</div>
      </footer>
    </>
  );
}

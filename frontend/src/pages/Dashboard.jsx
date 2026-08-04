import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import ListingCard from "../components/ListingCard.jsx";

const TABS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "reserved", label: "Reserved" },
  { key: "sold", label: "Sold" },
  { key: "withdrawn", label: "Withdrawn" },
];

export default function Dashboard() {
  const [listings, setListings] = useState([]);
  const [tab, setTab] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  function load() {
    setLoading(true);
    api("/listings/mine")
      .then(setListings)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }
  useEffect(load, []);

  async function setStatus(listing, status) {
    try {
      await api(`/listings/${listing.listing_id}/status`, { method: "PATCH", body: { status } });
      setListings((ls) => ls.map((l) => (l.listing_id === listing.listing_id ? { ...l, status } : l)));
      setNotice(status === "withdrawn" ? "Listing withdrawn — buyers can no longer see it." : "Listing updated.");
    } catch (e) {
      setError(e.message);
    }
  }

  async function remove(listing) {
    if (!window.confirm(`Permanently delete "${listing.title}"? This can't be undone.`)) return;
    try {
      await api(`/listings/${listing.listing_id}`, { method: "DELETE" });
      setListings((ls) => ls.filter((l) => l.listing_id !== listing.listing_id));
      setNotice("Listing deleted.");
    } catch (e) {
      setError(e.message);
    }
  }

  const visible = tab === "all" ? listings : listings.filter((l) => l.status === tab);
  const counts = listings.reduce((acc, l) => ({ ...acc, [l.status]: (acc[l.status] || 0) + 1 }), {});

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">My listings</h1>
        <Link className="btn btn-primary" to="/sell">+ New listing</Link>
      </div>

      <div className="tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`tab ${tab === t.key ? "active" : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.label} ({t.key === "all" ? listings.length : counts[t.key] || 0})
          </button>
        ))}
      </div>

      {error && <div className="alert">{error}</div>}
      {notice && <div className="notice">{notice}</div>}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : visible.length === 0 ? (
        <div className="empty">
          <h2>Nothing here</h2>
          <p className="muted">No listings with this status yet.</p>
        </div>
      ) : (
        <div className="grid">
          {visible.map((l) => (
            <ListingCard
              key={l.listing_id}
              listing={l}
              showStatus
              actions={
                <>
                  <Link className="btn btn-ghost" to={`/listings/${l.listing_id}/edit`}>Edit</Link>
                  {l.status === "withdrawn" ? (
                    <button className="btn btn-ghost" onClick={() => setStatus(l, "active")}>Relist</button>
                  ) : (
                    <button className="btn btn-ghost" onClick={() => setStatus(l, "withdrawn")}>Withdraw</button>
                  )}
                  <button className="btn btn-danger" onClick={() => remove(l)}>Delete</button>
                </>
              }
            />
          ))}
        </div>
      )}
    </>
  );
}

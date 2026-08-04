import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext.jsx";
import ListingCard from "../components/ListingCard.jsx";
import { CONDITION_LABELS } from "../lib/format";
import { Link } from "react-router-dom";

export default function Browse() {
  const { user } = useAuth();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [course, setCourse] = useState("");
  const [condition, setCondition] = useState("");

  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (course.trim()) params.set("course_code", course.trim());
    if (condition) params.set("condition", condition);

    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      api(`/listings?${params.toString()}`)
        .then((data) => !cancelled && setListings(data))
        .catch((e) => !cancelled && setError(e.message))
        .finally(() => !cancelled && setLoading(false));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [search, course, condition]);

  async function toggleWishlist(listing) {
    if (!user) return;
    const next = !listing.wishlisted;
    setListings((ls) =>
      ls.map((l) => (l.listing_id === listing.listing_id ? { ...l, wishlisted: next } : l))
    );
    try {
      if (next) await api("/wishlist", { method: "POST", body: { listing_id: listing.listing_id } });
      else await api(`/wishlist/${listing.listing_id}`, { method: "DELETE" });
    } catch (e) {
      setListings((ls) =>
        ls.map((l) => (l.listing_id === listing.listing_id ? { ...l, wishlisted: !next } : l))
      );
      setError(e.message);
    }
  }

  return (
    <>
      <section className="hero">
        <h1>Textbooks, traded between students.</h1>
        <p className="muted">Find your course books cheap — or list the ones gathering dust.</p>
      </section>

      <div className="filters">
        <input
          placeholder="Search title or author…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <input
          placeholder="Course code"
          value={course}
          onChange={(e) => setCourse(e.target.value.toUpperCase())}
        />
        <select value={condition} onChange={(e) => setCondition(e.target.value)}>
          <option value="">Any condition</option>
          {Object.entries(CONDITION_LABELS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </div>

      {error && <div className="alert">{error}</div>}
      {loading ? (
        <p className="muted">Loading listings…</p>
      ) : listings.length === 0 ? (
        <div className="empty">
          <h2>No listings yet</h2>
          <p className="muted">Be the first — <Link to="/sell">post a book</Link>.</p>
        </div>
      ) : (
        <div className="grid">
          {listings.map((l) => (
            <ListingCard
              key={l.listing_id}
              listing={l}
              onToggleWishlist={user && user.user_id !== l.seller_id ? toggleWishlist : undefined}
            />
          ))}
        </div>
      )}
    </>
  );
}

import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext.jsx";
import ListingCard from "../components/ListingCard.jsx";
import { CONDITION_LABELS } from "../lib/format";
import { Link } from "react-router-dom";

export default function Browse() {
  const { user } = useAuth();
  const [listings, setListings] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total_pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [course, setCourse] = useState("");
  const [condition, setCondition] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [search, course, condition, minPrice, maxPrice]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (course.trim()) params.set("course_code", course.trim());
    if (condition) params.set("condition", condition);
    if (minPrice !== "") params.set("min_price", minPrice);
    if (maxPrice !== "") params.set("max_price", maxPrice);
    params.set("page", page);
    params.set("limit", 6);

    let cancelled = false;
    setLoading(true);
    setError(null);

    const t = setTimeout(() => {
      api(`/listings?${params.toString()}`)
        .then((data) => {
          if (cancelled) return;
          setListings(data.listings);
          setPagination(data.pagination);
          if (data.pagination.page !== page) setPage(data.pagination.page);
        })
        .catch((e) => !cancelled && setError(e.message))
        .finally(() => !cancelled && setLoading(false));
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [search, course, condition, minPrice, maxPrice, page]);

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
          placeholder="Search title, author or course code…"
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
        <input
          type="number"
          min="0"
          placeholder="Min price"
          value={minPrice}
          onChange={(e) => setMinPrice(e.target.value)}
        />
        <input
          type="number"
          min="0"
          placeholder="Max price"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
        />
      </div>

      {error && <div className="alert">{error}</div>}
      {loading ? (
        <p className="muted">Loading listings…</p>
      ) : listings.length === 0 ? (
        <div className="empty">
          <h2>No listings found</h2>
          <p className="muted">Try changing the filters, or <Link to="/sell">post a book</Link>.</p>
        </div>
      ) : (
        <>
          <p className="muted small">{pagination.total} listing{pagination.total === 1 ? "" : "s"} found</p>
          <div className="grid">
            {listings.map((l) => (
              <ListingCard
                key={l.listing_id}
                listing={l}
                onToggleWishlist={user && user.user_id !== l.seller_id ? toggleWishlist : undefined}
              />
            ))}
          </div>

          <div className="pagination">
            <button
              className="btn btn-ghost"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <span>Page {pagination.page} of {pagination.total_pages}</span>
            <button
              className="btn btn-ghost"
              disabled={pagination.page >= pagination.total_pages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </>
  );
}

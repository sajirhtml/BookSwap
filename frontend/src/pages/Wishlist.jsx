import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, photoUrl } from "../api";
import { CONDITION_LABELS, STATUS_LABELS, formatPrice } from "../lib/format";

export default function Wishlist() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    api("/wishlist")
      .then(setItems)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  async function remove(listingId) {
    const prev = items;
    setItems((list) => list.filter((i) => i.listing_id !== listingId));
    try {
      await api(`/wishlist/${listingId}`, { method: "DELETE" });
    } catch (e) {
      setItems(prev);
      setError(e.message);
    }
  }

  if (loading) return <p className="muted">Loading…</p>;

  return (
    <>
      <h1 className="page-title">My wishlist</h1>
      <p className="muted">Saved books, with whatever their seller marked them as right now.</p>
      {error && <div className="alert">{error}</div>}

      {items.length === 0 ? (
        <div className="empty">
          <h2>Nothing saved yet</h2>
          <p className="muted">Hit “Save” on any listing while <Link to="/">browsing</Link>.</p>
        </div>
      ) : (
        <ul className="wishlist">
          {items.map((item) => {
            const cover = item.photos && item.photos.length ? photoUrl(item.photos[0].photo_url) : null;
            const unavailable = item.status !== "active";
            return (
              <li key={item.wishlist_id} className={`wish-row ${unavailable ? "dim" : ""}`}>
                <Link to={`/listings/${item.listing_id}`} className="wish-media">
                  {cover ? <img src={cover} alt={item.title} /> : <div className="card-media-empty">No photo</div>}
                </Link>
                <div className="wish-body">
                  <Link to={`/listings/${item.listing_id}`} className="card-title">{item.title}</Link>
                  <p className="muted small">
                    {item.author || "Unknown author"}
                    {item.course_code ? ` · ${item.course_code}` : ""} · {CONDITION_LABELS[item.condition]}
                  </p>
                  <p className="muted small">Seller: {item.seller_name}</p>
                </div>
                <div className="wish-side">
                  <span className="price">{formatPrice(item)}</span>
                  <span className={`status status-${item.status}`}>{STATUS_LABELS[item.status]}</span>
                  <button className="btn btn-ghost" onClick={() => remove(item.listing_id)}>Remove</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

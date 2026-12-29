import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";

function offerSummary(offer) {
  if (offer.offer_type === "purchase") {
    return `Purchase offer: ৳${Number(offer.offer_amount).toLocaleString()}`;
  }
  return `Swap offer: ${offer.swap_item_description}`;
}

export default function MyOffers() {
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  function load() {
    setLoading(true);
    setError(null);
    api("/offers/mine")
      .then(setOffers)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }

  useEffect(load, []);

  async function cancelOffer(offer) {
    if (!window.confirm(`Cancel your offer on "${offer.listing_title}"?`)) return;

    try {
      const updated = await api(`/offers/${offer.offer_id}/cancel`, { method: "PATCH" });
      setOffers((items) => items.map((o) => (o.offer_id === updated.offer_id ? { ...o, ...updated } : o)));
      setNotice("Offer cancelled.");
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1 className="page-title">My offers</h1>
        <Link className="btn btn-ghost" to="/">Browse listings</Link>
      </div>

      {error && <div className="alert">{error}</div>}
      {notice && <div className="notice">{notice}</div>}

      {loading ? (
        <p className="muted">Loading offers…</p>
      ) : offers.length === 0 ? (
        <div className="empty">
          <h2>No offers yet</h2>
          <p className="muted">Open a listing and submit a purchase or swap offer.</p>
        </div>
      ) : (
        <div className="offer-list">
          {offers.map((offer) => (
            <article className="offer-row" key={offer.offer_id}>
              <div>
                <Link className="card-title" to={`/listings/${offer.listing_id}`}>{offer.listing_title}</Link>
                <p className="muted small">Seller: {offer.seller_name}</p>
                <p>{offerSummary(offer)}</p>
                <p className="muted small">Submitted: {new Date(offer.created_at).toLocaleString()}</p>
              </div>
              <div className="offer-side">
                <span className={`offer-status offer-status-${offer.status}`}>{offer.status}</span>
                {offer.status === "pending" && (
                  <button className="btn btn-danger" onClick={() => cancelOffer(offer)}>Cancel</button>
                )}
                {offer.status === "accepted" && <Link className="btn btn-ghost" to="/transactions">View deal</Link>}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api, photoUrl } from "../api";
import { useAuth } from "../AuthContext.jsx";
import { CONDITION_LABELS, STATUS_LABELS, formatPrice } from "../lib/format";

export default function ListingDetail() {
  const { id } = useParams();
  const { user, unverified } = useAuth();
  const navigate = useNavigate();
  const [listing, setListing] = useState(null);
  const [error, setError] = useState(null);
  const [active, setActive] = useState(0);
  const [offerType, setOfferType] = useState("purchase");
  const [offerAmount, setOfferAmount] = useState("");
  const [swapDescription, setSwapDescription] = useState("");
  const [offerNotice, setOfferNotice] = useState(null);
  const [submittingOffer, setSubmittingOffer] = useState(false);

  useEffect(() => {
    api(`/listings/${id}`)
      .then((data) => {
        setListing(data);
        setActive(0);
        setOfferAmount(data.price !== null && data.price !== undefined ? String(data.price) : "");
      })
      .catch((e) => setError(e.message));
  }, [id]);

  async function toggleWishlist() {
    if (!user) return navigate("/login");
    const next = !listing.wishlisted;
    setListing((l) => ({ ...l, wishlisted: next }));
    try {
      if (next) await api("/wishlist", { method: "POST", body: { listing_id: listing.listing_id } });
      else await api(`/wishlist/${listing.listing_id}`, { method: "DELETE" });
    } catch (e) {
      setListing((l) => ({ ...l, wishlisted: !next }));
      setError(e.message);
    }
  }

  async function submitOffer(e) {
    e.preventDefault();
    if (!user) return navigate("/login");

    setSubmittingOffer(true);
    setError(null);
    setOfferNotice(null);

    const body = {
      listing_id: listing.listing_id,
      offer_type: offerType,
    };

    if (offerType === "purchase") body.offer_amount = offerAmount;
    else body.swap_item_description = swapDescription;

    try {
      await api("/offers", { method: "POST", body });
      setOfferNotice("Offer submitted successfully. You can track it from My offers.");
      if (offerType === "swap") setSwapDescription("");
    } catch (e) {
      setError(e.message);
    } finally {
      setSubmittingOffer(false);
    }
  }

  if (error && !listing) return <div className="alert">{error}</div>;
  if (!listing) return <p className="muted">Loading…</p>;

  const photos = listing.photos || [];
  const canOffer = !listing.is_owner && listing.status === "active";

  return (
    <article className="detail">
      <div className="detail-media">
        {photos.length ? (
          <>
            <img src={photoUrl(photos[active].photo_url)} alt={listing.title} />
            {photos.length > 1 && (
              <div className="thumbs">
                {photos.map((p, i) => (
                  <button
                    key={p.photo_id}
                    className={`thumb ${i === active ? "sel" : ""}`}
                    onClick={() => setActive(i)}
                  >
                    <img src={photoUrl(p.photo_url)} alt="" />
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="card-media-empty tall">No photo</div>
        )}
      </div>

      <div className="detail-body">
        <span className={`status status-${listing.status}`}>{STATUS_LABELS[listing.status]}</span>
        <h1>{listing.title}</h1>
        <p className="muted">{listing.author || "Unknown author"}</p>
        <p className="price big">{formatPrice(listing)}</p>

        <dl className="specs">
          <div><dt>Condition</dt><dd>{CONDITION_LABELS[listing.condition]}</dd></div>
          <div><dt>Course</dt><dd>{listing.course_code || "—"}</dd></div>
          <div><dt>Swap for</dt><dd>{listing.exchange_preference || "—"}</dd></div>
          <div><dt>Seller</dt><dd>{listing.seller_name}</dd></div>
        </dl>

        <div className="card-actions">
          {listing.is_owner ? (
            <Link className="btn btn-primary" to={`/listings/${listing.listing_id}/edit`}>Edit listing</Link>
          ) : (
            <button className={`btn btn-primary ${listing.wishlisted ? "active" : ""}`} onClick={toggleWishlist}>
              {listing.wishlisted ? "♥ Saved to wishlist" : "♡ Save to wishlist"}
            </button>
          )}
          <Link className="btn btn-ghost" to="/">Back to browse</Link>
        </div>

        {error && <div className="alert">{error}</div>}
        {offerNotice && <div className="notice">{offerNotice}</div>}

        {canOffer && unverified && (
          <p className="notice">Verify your email to make an offer. Click the link we sent you.</p>
        )}
        {canOffer && !unverified && (
          <form className="offer-box" onSubmit={submitOffer}>
            <h2>Make an offer</h2>
            {!user && <p className="muted small">You will be asked to log in before submitting.</p>}

            <div className="field">
              <label>Offer type</label>
              <select value={offerType} onChange={(e) => setOfferType(e.target.value)}>
                <option value="purchase">Purchase</option>
                <option value="swap">Swap</option>
              </select>
            </div>

            {offerType === "purchase" ? (
              <div className="field">
                <label>Offer amount (৳)</label>
                <input
                  type="number"
                  min="10"
                  max="500000"
                  step="0.01"
                  required
                  value={offerAmount}
                  onChange={(e) => setOfferAmount(e.target.value)}
                  placeholder="Enter your offer amount"
                />
              </div>
            ) : (
              <div className="field">
                <label>What will you swap?</label>
                <textarea
                  maxLength="255"
                  required
                  value={swapDescription}
                  onChange={(e) => setSwapDescription(e.target.value)}
                  placeholder="Describe the book or resource you want to exchange"
                />
              </div>
            )}

            <button className="btn btn-primary" disabled={submittingOffer}>
              {submittingOffer ? "Submitting…" : "Submit offer"}
            </button>
          </form>
        )}
      </div>
    </article>
  );
}

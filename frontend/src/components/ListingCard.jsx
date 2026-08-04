import { Link } from "react-router-dom";
import { photoUrl } from "../api";
import { CONDITION_LABELS, STATUS_LABELS, formatPrice } from "../lib/format";

export default function ListingCard({ listing, showStatus = false, actions = null, onToggleWishlist }) {
  const cover = listing.photos && listing.photos.length ? photoUrl(listing.photos[0].photo_url) : null;

  return (
    <article className="card">
      <Link to={`/listings/${listing.listing_id}`} className="card-media">
        {cover ? (
          <img src={cover} alt={listing.title} loading="lazy" />
        ) : (
          <div className="card-media-empty">No photo</div>
        )}
        {showStatus && (
          <span className={`status status-${listing.status}`}>{STATUS_LABELS[listing.status]}</span>
        )}
      </Link>
      <div className="card-body">
        <Link to={`/listings/${listing.listing_id}`} className="card-title">
          {listing.title}
        </Link>
        <p className="muted small">
          {listing.author || "Unknown author"}
          {listing.course_code ? ` · ${listing.course_code}` : ""}
        </p>
        <div className="card-meta">
          <span className="price">{formatPrice(listing)}</span>
          <span className="chip">{CONDITION_LABELS[listing.condition]}</span>
        </div>
        {listing.exchange_preference && (
          <p className="muted small">Swap for: {listing.exchange_preference}</p>
        )}
        {listing.seller_name && <p className="muted small">Seller: {listing.seller_name}</p>}

        <div className="card-actions">
          {onToggleWishlist && (
            <button
              className={`btn btn-ghost ${listing.wishlisted ? "active" : ""}`}
              onClick={() => onToggleWishlist(listing)}
            >
              {listing.wishlisted ? "♥ Saved" : "♡ Save"}
            </button>
          )}
          {actions}
        </div>
      </div>
    </article>
  );
}

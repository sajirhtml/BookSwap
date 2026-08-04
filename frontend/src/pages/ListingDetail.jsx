import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { api, photoUrl } from "../api";
import { useAuth } from "../AuthContext.jsx";
import { CONDITION_LABELS, STATUS_LABELS, formatPrice } from "../lib/format";

export default function ListingDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [listing, setListing] = useState(null);
  const [error, setError] = useState(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    api(`/listings/${id}`)
      .then((data) => {
        setListing(data);
        setActive(0);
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

  if (error) return <div className="alert">{error}</div>;
  if (!listing) return <p className="muted">Loading…</p>;

  const photos = listing.photos || [];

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
      </div>
    </article>
  );
}

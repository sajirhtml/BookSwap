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

function offerSummary(offer) {
  if (offer.offer_type === "purchase") {
    return `Purchase: ৳${Number(offer.offer_amount).toLocaleString()}`;
  }
  return `Swap: ${offer.swap_item_description}`;
}

export default function Dashboard() {
  const [listings, setListings] = useState([]);
  const [offersByListing, setOffersByListing] = useState({});
  const [tab, setTab] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  async function load() {
    setLoading(true);
    setError(null);

    try {
      const mine = await api("/listings/mine");
      setListings(mine);

      const entries = await Promise.all(
        mine.map(async (listing) => {
          const offers = await api(`/offers/listing/${listing.listing_id}`);
          return [listing.listing_id, offers];
        })
      );

      setOffersByListing(Object.fromEntries(entries));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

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
      setOffersByListing((current) => {
        const next = { ...current };
        delete next[listing.listing_id];
        return next;
      });
      setNotice("Listing deleted.");
    } catch (e) {
      setError(e.message);
    }
  }

  async function respondToOffer(offer, action) {
    try {
      await api(`/offers/${offer.offer_id}/${action}`, { method: "PATCH" });
      setNotice(action === "accept" ? "Offer accepted. Follow the deal on the Transactions page." : "Offer declined.");
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  const visible = tab === "all" ? listings : listings.filter((l) => l.status === tab);
  const counts = listings.reduce((acc, l) => ({ ...acc, [l.status]: (acc[l.status] || 0) + 1 }), {});
  const incomingCount = Object.values(offersByListing).reduce((sum, offers) => sum + offers.length, 0);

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
                  {l.has_deal ? (
                    <Link className="btn btn-ghost" to="/transactions">View deal</Link>
                  ) : (
                    <>
                      {l.status === "withdrawn" ? (
                        <button className="btn btn-ghost" onClick={() => setStatus(l, "active")}>Relist</button>
                      ) : (
                        <button className="btn btn-ghost" onClick={() => setStatus(l, "withdrawn")}>Withdraw</button>
                      )}
                      <button className="btn btn-danger" onClick={() => remove(l)}>Delete</button>
                    </>
                  )}
                </>
              }
            />
          ))}
        </div>
      )}

      <section className="incoming-section">
        <h2>Incoming offers ({incomingCount})</h2>
        <p className="muted small">Offers submitted by buyers on your listings.</p>

        {!loading && incomingCount === 0 ? (
          <div className="empty compact">
            <p className="muted">No incoming offers yet.</p>
          </div>
        ) : (
          <div className="incoming-groups">
            {listings.map((listing) => {
              const offers = offersByListing[listing.listing_id] || [];
              if (!offers.length) return null;

              return (
                <div className="incoming-group" key={listing.listing_id}>
                  <div className="incoming-group-head">
                    <Link className="card-title" to={`/listings/${listing.listing_id}`}>{listing.title}</Link>
                    <span className={`status status-${listing.status}`}>{listing.status}</span>
                  </div>

                  {offers.map((offer) => (
                    <div className="incoming-offer" key={offer.offer_id}>
                      <div>
                        <strong>{offer.buyer_name}</strong>
                        <p>{offerSummary(offer)}</p>
                        <p className="muted small">Received: {new Date(offer.created_at).toLocaleString()}</p>
                      </div>

                      <div className="offer-side">
                        <span className={`offer-status offer-status-${offer.status}`}>{offer.status}</span>
                        {offer.status === "pending" && (
                          <div className="card-actions">
                            <button
                              className="btn btn-primary"
                              disabled={listing.status !== "active"}
                              onClick={() => respondToOffer(offer, "accept")}
                            >
                              Accept
                            </button>
                            <button className="btn btn-danger" onClick={() => respondToOffer(offer, "decline")}>
                              Decline
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

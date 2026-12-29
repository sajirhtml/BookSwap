import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, photoUrl } from "../api";

const TABS = [
  { key: "all", label: "All" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

const ACTIONS = {
  handover: {
    label: "I handed it over",
    style: "btn-primary",
    confirm: (d) => `Have you given "${d.listing_title}" to ${d.buyer_name}? You can't cancel the deal after this.`,
    done: "Marked as handed over. The buyer can now confirm.",
  },
  receive: {
    label: "I received it",
    style: "btn-primary",
    confirm: (d) => `Do you have "${d.listing_title}"? This completes the deal and can't be undone.`,
    done: "Deal completed.",
  },
  problem: {
    label: "I didn't receive it",
    style: "btn-ghost",
    confirm: (d) => `Tell ${d.seller_name} that you never received "${d.listing_title}"?`,
    done: "Reported. The deal stays open until you two sort it out.",
  },
  cancel: {
    label: "Cancel deal",
    style: "btn-danger",
    confirm: (d) => `Cancel the deal for "${d.listing_title}"? The book goes back on sale.`,
    done: "Deal cancelled. The book is back on sale.",
  },
};

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// Short status label, plus one line saying what happens next.
function describe(deal) {
  const selling = deal.role === "seller";
  const other = selling ? deal.buyer_name : deal.seller_name;

  if (deal.status === "completed") {
    return { label: "Completed", tone: "completed", hint: `Completed on ${formatDate(deal.completed_at)}.` };
  }
  if (deal.status === "cancelled") {
    const byOther = deal.cancelled_by === (selling ? deal.buyer_id : deal.seller_id);
    const who = deal.cancelled_by === null ? "" : ` by ${byOther ? other : "you"}`;
    return { label: "Cancelled", tone: "cancelled", hint: `Cancelled${who} on ${formatDate(deal.cancelled_at)}.` };
  }
  if (deal.problem_reported_at) {
    return {
      label: "Problem reported",
      tone: "problem",
      hint: selling
        ? `${other} says the book never arrived. Hand it over, or cancel the deal.`
        : `You told ${other} the book never arrived. Confirm here if you get it.`,
    };
  }
  if (deal.handed_over_at) {
    const due = new Date(deal.handed_over_at);
    due.setDate(due.getDate() + deal.auto_complete_days);
    return {
      label: selling ? "Waiting for buyer" : "Did you get it?",
      tone: "in_progress",
      hint: selling
        ? `Waiting for ${other} to confirm. Completes by itself on ${formatDate(due)}.`
        : `${other} says you have the book. Without a reply, the deal completes on ${formatDate(due)}.`,
    };
  }
  return {
    label: "Ready to hand over",
    tone: "in_progress",
    hint: selling ? `Meet ${other} and hand over the book.` : `Meet ${other} to collect the book.`,
  };
}

export default function Transactions() {
  const [deals, setDeals] = useState([]);
  const [tab, setTab] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  async function load() {
    const data = await api("/transactions");
    setDeals(data.deals);
  }

  useEffect(() => {
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  async function perform(deal, name) {
    if (!window.confirm(ACTIONS[name].confirm(deal))) return;
    setBusyId(deal.transaction_id);
    setError(null);
    setNotice(null);
    try {
      await api(`/transactions/${deal.transaction_id}/${name}`, { method: "PATCH" });
      setNotice(ACTIONS[name].done);
    } catch (e) {
      setError(e.message);
    }
    // Reload either way: after an error the other person has probably changed the deal.
    await load().catch((e) => setError(e.message));
    setBusyId(null);
  }

  const visible = tab === "all" ? deals : deals.filter((d) => d.status === tab);

  return (
    <>
      <h1 className="page-title">My transactions</h1>
      <p className="muted">Every deal you've made, as a buyer or a seller.</p>

      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.key} className={`tab ${tab === t.key ? "active" : ""}`} onClick={() => setTab(t.key)}>
            {t.label} ({t.key === "all" ? deals.length : deals.filter((d) => d.status === t.key).length})
          </button>
        ))}
      </div>

      {error && <div className="alert">{error}</div>}
      {notice && <div className="notice">{notice}</div>}

      {loading ? (
        <p className="muted">Loading transactions…</p>
      ) : visible.length === 0 ? (
        <div className="empty">
          <h2>{deals.length ? "Nothing here" : "No deals yet"}</h2>
          <p className="muted">
            {deals.length ? "No deals with this status." : "A deal starts when a seller accepts an offer."}
          </p>
        </div>
      ) : (
        <div className="offer-list">
          {visible.map((deal) => {
            const state = describe(deal);
            const selling = deal.role === "seller";
            return (
              <article className="offer-row" key={deal.transaction_id}>
                <div className="deal-main">
                  <Link to={`/listings/${deal.listing_id}`} className="wish-media">
                    {deal.photo_url ? (
                      <img src={photoUrl(deal.photo_url)} alt={deal.listing_title} />
                    ) : (
                      <div className="card-media-empty">No photo</div>
                    )}
                  </Link>
                  <div>
                    <Link className="card-title" to={`/listings/${deal.listing_id}`}>{deal.listing_title}</Link>
                    <p className="muted small">
                      {selling ? `Selling to ${deal.buyer_name}` : `Buying from ${deal.seller_name}`} ·{" "}
                      {formatDate(deal.created_at)}
                    </p>
                    <p>
                      {deal.deal_type === "purchase" ? (
                        <span className="price">৳{Number(deal.amount).toLocaleString()}</span>
                      ) : (
                        `Swap for: ${deal.swap_item_description}`
                      )}
                    </p>
                    <p className="muted small">{state.hint}</p>
                  </div>
                </div>
                <div className="offer-side">
                  <span className={`offer-status deal-status offer-status-${state.tone}`}>{state.label}</span>
                  {deal.actions.length > 0 && (
                    <div className="card-actions">
                      {deal.actions.map((name) => (
                        <button
                          key={name}
                          className={`btn ${ACTIONS[name].style}`}
                          disabled={busyId !== null}
                          onClick={() => perform(deal, name)}
                        >
                          {ACTIONS[name].label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

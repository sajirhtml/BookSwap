import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, photoUrl } from "../api";

const TABS = [
  { key: "all", label: "All" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

const money = (amount) => `৳${Number(amount).toLocaleString()}`;

const isPaid = (deal) => ["held", "review"].includes(deal.payment_status);

// Shown when the buyer comes back from the payment page.
const PAYMENT_RESULT = {
  success: { notice: "Payment received. BookSwap holds the money until you confirm you have the book." },
  pending: { notice: "Your payment isn't confirmed yet. If you did pay, refresh this page in a minute." },
  review: { notice: "SSLCommerz marked your payment for review. Don't collect the book until this is sorted out." },
  refunded: { notice: "This deal didn't need your payment any more, so the money is being sent back to you." },
  failed: { error: "The payment didn't go through. You can try again." },
  cancelled: { error: "You left the payment page before paying. You can try again." },
};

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
    confirm: (d) => {
      const refund = d.role === "buyer" ? "You get" : `${d.buyer_name} gets`;
      return (
        `Cancel the deal for "${d.listing_title}"? The book goes back on sale.` +
        (isPaid(d) ? ` ${refund} ${money(d.amount)} back.` : "")
      );
    },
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
    const whose = selling ? `${other}'s` : "Your";
    const refund = {
      refund_pending: ` ${whose} refund of ${money(deal.amount)} is on its way.`,
      refunded: ` ${whose} ${money(deal.amount)} was refunded.`,
    }[deal.payment_status];
    return {
      label: { refund_pending: "Refund pending", refunded: "Refunded" }[deal.payment_status] || "Cancelled",
      tone: deal.payment_status === "refund_pending" ? "in_progress" : "cancelled",
      hint: `Cancelled${who} on ${formatDate(deal.cancelled_at)}.${refund || ""}`,
    };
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
  if (deal.payment_status === "review") {
    return {
      label: "Payment under review",
      tone: "problem",
      hint: "SSLCommerz marked this payment as risky. Don't exchange the book. Cancelling refunds the buyer.",
    };
  }
  if (deal.payment_status === "held") {
    return {
      label: "Paid, ready to hand over",
      tone: "completed",
      hint: selling
        ? `Meet ${other} and hand over the book. You get the money once they confirm.`
        : `Meet ${other} to collect the book. BookSwap holds your money until you confirm.`,
    };
  }
  // The API only offers hand-over on a purchase once it's paid, or if payments are off.
  if (deal.deal_type === "purchase" && (deal.actions.includes("pay") || (selling && !deal.actions.includes("handover")))) {
    return {
      label: "Waiting for payment",
      tone: "in_progress",
      hint: selling
        ? `Waiting for ${other} to pay. Keep the book until then.`
        : "Pay here to go ahead. Your money is held until you have the book.",
    };
  }
  return {
    label: "Ready to hand over",
    tone: "in_progress",
    hint: selling ? `Meet ${other} and hand over the book.` : `Meet ${other} to collect the book.`,
  };
}

function PayForm({ deal, busy, onPay, onClose }) {
  const [phone, setPhone] = useState("");
  return (
    <form
      className="pay-form"
      onSubmit={(e) => {
        e.preventDefault();
        onPay(deal, phone);
      }}
    >
      <div className="field">
        <label htmlFor={`phone-${deal.transaction_id}`}>Mobile number</label>
        <input
          id={`phone-${deal.transaction_id}`}
          type="tel"
          autoComplete="tel"
          placeholder="01712345678"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          autoFocus
        />
      </div>
      <p className="muted small">SSLCommerz asks for this. BookSwap doesn't save it.</p>
      <div className="card-actions">
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Opening…" : "Go to payment"}
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
          Not now
        </button>
      </div>
    </form>
  );
}

export default function Transactions() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [result] = useState(() => PAYMENT_RESULT[searchParams.get("payment")] || {});
  const [account, setAccount] = useState(null);
  const [payingId, setPayingId] = useState(null);
  const deals = account?.deals || [];
  const [tab, setTab] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(result.error || null);
  const [notice, setNotice] = useState(result.notice || null);

  async function load() {
    setAccount(await api("/transactions"));
  }

  // Take the result out of the address, so a refresh doesn't show it again.
  useEffect(() => {
    if (searchParams.has("payment")) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    load()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  // Pressing Back on the payment page can bring this page back exactly as it was
  // left, still "Opening…". Wake it up and get the latest.
  useEffect(() => {
    function onShow(event) {
      if (!event.persisted) return;
      setBusyId(null);
      load().catch((e) => setError(e.message));
    }
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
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

  async function pay(deal, phone) {
    setBusyId(deal.transaction_id);
    setError(null);
    setNotice(null);
    try {
      const { url } = await api("/payments/start", {
        method: "POST",
        body: { transaction_id: deal.transaction_id, phone },
      });
      window.location.assign(url);
    } catch (e) {
      setError(e.message);
      setBusyId(null);
      // 409: the deal changed, or was already paid from another tab.
      if (e.status === 409) {
        setPayingId(null);
        load().catch(() => {});
      }
    }
  }

  const visible = tab === "all" ? deals : deals.filter((d) => d.status === tab);

  return (
    <>
      <h1 className="page-title">My transactions</h1>
      <p className="muted">Every deal you've made, as a buyer or a seller.</p>

      {account?.payments.enabled && (
        <div className="balance">
          <div>
            <span className="muted small">On hold for your sales</span>
            <strong>{money(account.balance.on_hold)}</strong>
          </div>
          <div>
            <span className="muted small">Earned from sales</span>
            <strong>{money(account.balance.earned)}</strong>
          </div>
          {account.payments.test_mode && <span className="test-mode">Test mode, no real money</span>}
        </div>
      )}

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
                        <span className="price">{money(deal.amount)}</span>
                      ) : (
                        `Swap for: ${deal.swap_item_description}`
                      )}
                    </p>
                    <p className="muted small">{state.hint}</p>
                  </div>
                </div>
                <div className="offer-side">
                  <span className={`offer-status deal-status offer-status-${state.tone}`}>{state.label}</span>
                  {payingId === deal.transaction_id && deal.actions.includes("pay") ? (
                    <PayForm deal={deal} busy={busyId !== null} onPay={pay} onClose={() => setPayingId(null)} />
                  ) : deal.actions.length > 0 && (
                    <div className="card-actions">
                      {deal.actions.includes("pay") && (
                        <button
                          className="btn btn-primary"
                          disabled={busyId !== null}
                          onClick={() => setPayingId(deal.transaction_id)}
                        >
                          Pay {money(deal.amount)}
                        </button>
                      )}
                      {deal.actions.filter((name) => name !== "pay").map((name) => (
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

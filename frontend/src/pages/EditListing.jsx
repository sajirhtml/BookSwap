import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import ListingForm from "../components/ListingForm.jsx";

export default function EditListing() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [listing, setListing] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api(`/listings/${id}`)
      .then(setListing)
      .catch((e) => setLoadError(e.message));
  }, [id]);

  async function handleSubmit(formData) {
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      await api(`/listings/${id}`, { method: "PUT", formData });
      navigate("/dashboard");
    } catch (e) {
      setError(e.message);
      setFieldErrors(e.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  }

  if (loadError) return <div className="alert">{loadError}</div>;
  if (!listing) return <p className="muted">Loading…</p>;
  if (!listing.is_owner) return <div className="alert">You can only edit your own listings.</div>;

  return (
    <>
      <h1 className="page-title">Edit listing</h1>
      <ListingForm
        key={listing.listing_id}
        initial={{
          title: listing.title || "",
          author: listing.author || "",
          course_code: listing.course_code || "",
          condition: listing.condition || "",
          price: listing.price === null ? "" : String(listing.price),
          exchange_preference: listing.exchange_preference || "",
          status: listing.status,
        }}
        existingPhotos={listing.photos || []}
        showStatus
        statusLocked={listing.has_deal}
        onSubmit={handleSubmit}
        serverError={error}
        serverFieldErrors={fieldErrors}
        submitting={submitting}
        submitLabel="Save changes"
      />
    </>
  );
}

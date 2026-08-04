import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import ListingForm from "../components/ListingForm.jsx";

export default function CreateListing() {
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(formData) {
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const listing = await api("/listings", { method: "POST", formData });
      navigate(`/listings/${listing.listing_id}`);
    } catch (e) {
      setError(e.message);
      setFieldErrors(e.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <h1 className="page-title">List a book</h1>
      <p className="muted">Fields marked <span className="req">*</span> are required before you can publish.</p>
      <ListingForm
        onSubmit={handleSubmit}
        serverError={error}
        serverFieldErrors={fieldErrors}
        submitting={submitting}
        submitLabel="Publish listing"
      />
    </>
  );
}

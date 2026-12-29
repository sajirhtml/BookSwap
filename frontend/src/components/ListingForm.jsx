import { useEffect, useMemo, useState } from "react";
import { photoUrl } from "../api";
import { CONDITION_LABELS } from "../lib/format";

const EMPTY = {
  title: "",
  author: "",
  course_code: "",
  condition: "",
  price: "",
  exchange_preference: "",
  status: "active",
};

// FR1.2 — client-side validation; the same rules are enforced again on the server.
export function validate(values) {
  const errors = {};
  if (!values.title.trim()) errors.title = "Title is required";
  else if (values.title.trim().length > 200) errors.title = "Keep the title under 200 characters";
  if (values.author.length > 150) errors.author = "Keep the author under 150 characters";
  if (values.course_code.length > 20) errors.course_code = "Keep the course code under 20 characters";
  if (!values.condition) errors.condition = "Pick the book's condition";
  if (values.price !== "") {
    const n = Number(values.price);
    if (Number.isNaN(n) || n < 0) errors.price = "Price must be a positive number";
  }
  if (values.price === "" && !values.exchange_preference.trim()) {
    errors.price = "Enter a price, or describe what you'd swap for";
  }
  return errors;
}

export default function ListingForm({
  initial,
  existingPhotos = [],
  submitLabel = "Publish listing",
  onSubmit,
  serverError,
  serverFieldErrors = {},
  submitting,
  showStatus = false,
  statusLocked = false,
}) {
  // `initial` and `existingPhotos` are only read on mount, so re-renders never overwrite
  // what the user typed. Give the form a `key` to load a different listing into it.
  const [values, setValues] = useState({ ...EMPTY, ...(initial || {}) });
  const [keptPhotos, setKeptPhotos] = useState(existingPhotos);
  const [files, setFiles] = useState([]);
  const [touched, setTouched] = useState({});
  const [attempted, setAttempted] = useState(false);

  const errors = useMemo(() => validate(values), [values]);
  const allErrors = { ...errors, ...serverFieldErrors };
  const isValid = Object.keys(errors).length === 0;

  const previews = useMemo(() => files.map((f) => ({ name: f.name, url: URL.createObjectURL(f) })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  function set(field, value) {
    setValues((v) => ({ ...v, [field]: value }));
  }
  function show(field) {
    return (attempted || touched[field]) && allErrors[field];
  }

  function handleSubmit(e) {
    e.preventDefault();
    setAttempted(true);
    if (!isValid) return;

    const fd = new FormData();
    fd.append("title", values.title.trim());
    fd.append("author", values.author.trim());
    fd.append("course_code", values.course_code.trim());
    fd.append("condition", values.condition);
    fd.append("price", values.price);
    fd.append("exchange_preference", values.exchange_preference.trim());
    if (showStatus) fd.append("status", values.status);
    keptPhotos.forEach((p) => fd.append("existing_photos", p.photo_url));
    files.forEach((f) => fd.append("photos", f));
    onSubmit(fd);
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {serverError && <div className="alert">{serverError}</div>}

      <div className="field">
        <label htmlFor="title">Book title <span className="req">*</span></label>
        <input
          id="title"
          value={values.title}
          onChange={(e) => set("title", e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, title: true }))}
          placeholder="Introduction to Algorithms"
        />
        {show("title") && <p className="error">{allErrors.title}</p>}
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="author">Author</label>
          <input
            id="author"
            value={values.author}
            onChange={(e) => set("author", e.target.value)}
            placeholder="Cormen et al."
          />
          {show("author") && <p className="error">{allErrors.author}</p>}
        </div>
        <div className="field">
          <label htmlFor="course">Course code</label>
          <input
            id="course"
            value={values.course_code}
            onChange={(e) => set("course_code", e.target.value.toUpperCase())}
            placeholder="CSE220"
          />
          {show("course_code") && <p className="error">{allErrors.course_code}</p>}
        </div>
      </div>

      <div className="field">
        <label htmlFor="condition">Condition <span className="req">*</span></label>
        <select
          id="condition"
          value={values.condition}
          onChange={(e) => set("condition", e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, condition: true }))}
        >
          <option value="">Select condition…</option>
          {Object.entries(CONDITION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        {show("condition") && <p className="error">{allErrors.condition}</p>}
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="price">Price (৳)</label>
          <input
            id="price"
            type="number"
            min="0"
            step="0.01"
            value={values.price}
            onChange={(e) => set("price", e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, price: true }))}
            placeholder="800"
          />
          {show("price") && <p className="error">{allErrors.price}</p>}
        </div>
        <div className="field">
          <label htmlFor="exchange">Or swap for</label>
          <input
            id="exchange"
            value={values.exchange_preference}
            onChange={(e) => set("exchange_preference", e.target.value)}
            placeholder="Any MAT120 textbook"
          />
          {show("exchange_preference") && <p className="error">{allErrors.exchange_preference}</p>}
        </div>
      </div>

      {showStatus && (
        <div className="field">
          <label htmlFor="status">Status</label>
          <select
            id="status"
            value={values.status}
            disabled={statusLocked}
            onChange={(e) => set("status", e.target.value)}
          >
            <option value="active">Active — visible on browse</option>
            <option value="reserved">Reserved</option>
            <option value="sold">Sold</option>
            <option value="withdrawn">Withdrawn — hidden from buyers</option>
          </select>
          {statusLocked && <p className="muted small">Set by this book's deal. See the Transactions page.</p>}
        </div>
      )}

      <div className="field">
        <label htmlFor="photos">Photos</label>
        <input
          id="photos"
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 6))}
        />
        <p className="muted small">Up to 6 images, 5 MB each (JPG, PNG, WEBP, GIF).</p>

        {(keptPhotos.length > 0 || previews.length > 0) && (
          <div className="thumbs">
            {keptPhotos.map((p) => (
              <div className="thumb" key={p.photo_url}>
                <img src={photoUrl(p.photo_url)} alt="Listing" />
                <button
                  type="button"
                  onClick={() => setKeptPhotos((list) => list.filter((x) => x.photo_url !== p.photo_url))}
                >
                  ✕
                </button>
              </div>
            ))}
            {previews.map((p) => (
              <div className="thumb" key={p.url}>
                <img src={p.url} alt={p.name} />
                <span className="thumb-new">new</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="form-actions">
        <button className="btn btn-primary" type="submit" disabled={submitting}>
          {submitting ? "Saving…" : submitLabel}
        </button>
        {attempted && !isValid && <span className="error">Fix the highlighted fields to continue.</span>}
      </div>
    </form>
  );
}

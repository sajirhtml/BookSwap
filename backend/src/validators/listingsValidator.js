const CONDITIONS = ["new", "like_new", "good", "fair", "poor"];
const STATUSES = ["active", "reserved", "sold", "withdrawn"];

function validateListing(body) {
  const errors = {};
  const title = (body.title || "").trim();
  const author = (body.author || "").trim();
  const courseCode = (body.course_code || "").trim();
  const condition = (body.condition || "").trim();
  const exchangePreference = (body.exchange_preference || "").trim();
  const rawPrice = body.price;

  if (!title) errors.title = "Title is required";
  else if (title.length > 200) errors.title = "Title must be under 200 characters";
  if (author.length > 150) errors.author = "Author must be under 150 characters";
  if (courseCode.length > 20) errors.course_code = "Course code must be under 20 characters";
  if (!condition) errors.condition = "Condition is required";
  else if (!CONDITIONS.includes(condition)) errors.condition = "Invalid condition";
  if (exchangePreference.length > 255) errors.exchange_preference = "Exchange preference must be under 255 characters";

  let price = null;
  const hasPrice = rawPrice !== undefined && rawPrice !== null && String(rawPrice).trim() !== "";
  if (hasPrice) {
    price = Number(rawPrice);
    if (Number.isNaN(price) || price < 0) errors.price = "Price must be a positive number";
    else if (price > 99999999) errors.price = "Price is too large";
  }
  if (!hasPrice && !exchangePreference) {
    errors.price = "Enter a price or describe what you'd swap for";
  }

  let status;
  if (body.status !== undefined) {
    status = String(body.status);
    if (!STATUSES.includes(status)) errors.status = "Invalid status";
  }

  return {
    errors,
    values: {
      title,
      author: author || null,
      course_code: courseCode || null,
      condition,
      price: hasPrice ? price : null,
      exchange_preference: exchangePreference || null,
      status,
    },
  };
}

function parsePhotoUrls(body) {
  const raw = body.existing_photos;
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.map(String).filter(Boolean);
}

module.exports = {
  CONDITIONS,
  STATUSES,
  validateListing,
  parsePhotoUrls,
};
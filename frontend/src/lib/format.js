export const CONDITION_LABELS = {
  new: "New",
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
};

export const STATUS_LABELS = {
  active: "Active",
  reserved: "Reserved",
  sold: "Sold",
  withdrawn: "Withdrawn",
};

export function formatPrice(listing) {
  if (listing.price !== null && listing.price !== undefined && listing.price !== "") {
    return `৳${Number(listing.price).toLocaleString()}`;
  }
  return "Swap only";
}

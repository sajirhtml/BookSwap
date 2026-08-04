**What I implemented**
- **Backend**: API and modules for Listings, Wishlist, and Auth.
  - **See**: [backend/src/server.js](backend/src/server.js#L1), [backend/src/routes/listings.js](backend/src/routes/listings.js#L1), [backend/src/routes/wishlist.js](backend/src/routes/wishlist.js#L1).
- **Models & Schema**: I added `users`, `listings`, `listing_photos`, and `wishlists` tables and seed data.
  - **See**: [backend/db/bookswap_schema.sql](backend/db/bookswap_schema.sql#L1).
- **Frontend**: I implemented pages and components for browsing, creating listings, viewing listing details, and a wishlist.
  - **See**: [frontend/src/pages/Browse.jsx](frontend/src/pages/Browse.jsx#L1), [frontend/src/pages/CreateListing.jsx](frontend/src/pages/CreateListing.jsx#L1), [frontend/src/components/ListingCard.jsx](frontend/src/components/ListingCard.jsx#L1).
- **Uploads**: I implemented server-side image upload handling and static serving.
  - **See**: [backend/src/upload.js](backend/src/upload.js#L1).

**How to run (quick)**
- Import the DB schema:

  ```bash
  mysql -u root -p < backend/db/bookswap_schema.sql
  ```

- Start the backend:

  ```bash
  cd backend
  npm install
  npm run dev
  ```

- Start the frontend (separate terminal):

  ```bash
  cd frontend
  npm install
  npm run dev
  ```

Environment notes:
- The backend reads DB config from `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`. It listens on `PORT` (defaults to 4000). See [backend/src/db.js](backend/src/db.js#L1) and [backend/src/server.js](backend/src/server.js#L1).
- The frontend uses `VITE_API_URL` (defaults to `http://localhost:4000`). See [frontend/src/api.js](frontend/src/api.js#L1).

**SRS mapping — what I covered**
- **FR1 — Create listing**: implemented (listing form, upload, save, display).
- **FR2 — Manage listings**: implemented (edit, delete/withdraw, dashboard views).
- **FR3 — Browse/search**: implemented (browse page; check filtering behavior).
- **FR4 — Wishlist**: implemented (add/remove wishlist, wishlist page).

**Verification & notes I found while working**
- Uploads are saved in `uploads/` and served at `/uploads` — ensure the folder is writable.
- CORS is controlled by `CLIENT_ORIGIN` — set it if frontend runs on a different origin.
- API responses follow `{ success, data, error }` — keep this contract for new endpoints so the frontend works without changes.

**Testing checklist I used / recommend**
- Create a listing with photos and confirm the images are accessible.
- Edit and delete a listing.
- Add/remove items from the wishlist.
- Call `GET /api/health` and confirm DB connection.

**Where to look**
- Backend entry: [backend/src/server.js](backend/src/server.js#L1)
- DB schema: [backend/db/bookswap_schema.sql](backend/db/bookswap_schema.sql#L1)
- Frontend entry: [frontend/src/main.jsx](frontend/src/main.jsx#L1)
- Frontend pages: [frontend/src/pages](frontend/src/pages)
- Backend routes: [backend/src/routes](backend/src/routes)

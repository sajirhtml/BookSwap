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


---

**Sprint 2 — Arafat**

**What I implemented**

* **Browse/Search (FR3)**: Added pagination, minimum/maximum price filtering, and updated keyword search so it also searches by course code.

  * **See**: [backend/src/models/listingsModel.js](backend/src/models/listingsModel.js), [backend/src/controllers/listingsController.js](backend/src/controllers/listingsController.js), [frontend/src/pages/Browse.jsx](frontend/src/pages/Browse.jsx).
* **Buyer Offers (FR5)**: Buyers can make purchase or swap offers, view their submitted offers, and cancel an offer while it is still pending.

  * **See**: [backend/src/models/offersModel.js](backend/src/models/offersModel.js), [backend/src/controllers/offersController.js](backend/src/controllers/offersController.js), [frontend/src/pages/ListingDetail.jsx](frontend/src/pages/ListingDetail.jsx), [frontend/src/pages/MyOffers.jsx](frontend/src/pages/MyOffers.jsx).
* **Seller Response (FR6)**: Sellers can view incoming offers for their listings and accept or decline them from the dashboard.

  * **See**: [backend/src/routes/offers.js](backend/src/routes/offers.js), [frontend/src/pages/Dashboard.jsx](frontend/src/pages/Dashboard.jsx).
* When an offer is accepted, the listing becomes `reserved` and a transaction record is created automatically.
* Other pending offers on the same listing are automatically declined.
* Added protection so listings with an accepted offer or transaction cannot be deleted.
* Added a unique constraint on `transactions.offer_id` so the same offer cannot create more than one transaction.

**SRS mapping — what I covered**

* **FR3** — Pagination, title/author/course-code search, existing condition filtering, and price range filtering.
* **FR5** — Purchase/swap offer creation and cancellation of pending offers.
* **FR6** — Seller incoming offers, accept/decline, listing reservation, and transaction creation on acceptance.

**Important notes for Sprint 3**

* The main handoff to Afifa is the transaction record created when an offer is accepted. This can be used for **FR7 transaction history** and later review functionality.
* Transactions are created directly with `completed` status based on the current database schema.
* Accepting one offer automatically declines the other pending offers for that listing. This should be considered when implementing **FR10 notifications**.
* The updated database schema includes the unique constraint on `transactions.offer_id`.

**Known remaining item**

* Category filtering from FR3 is not included because the current Listings table and listing form do not have a `category` field. It requires a change to the Listings module/schema first.

**Testing checklist**

* Check keyword search using a course code and test minimum/maximum price filtering.
* Create a purchase or swap offer and cancel a pending offer.
* Accept and decline offers from the seller dashboard.
* After acceptance, confirm the listing becomes `reserved` and a transaction record is created.
* Confirm a listing with an accepted offer/transaction cannot be deleted.

**Where to look**

* Offers model: [backend/src/models/offersModel.js](backend/src/models/offersModel.js)
* Offers controller: [backend/src/controllers/offersController.js](backend/src/controllers/offersController.js)
* Offers routes: [backend/src/routes/offers.js](backend/src/routes/offers.js)
* Browse/Search: [frontend/src/pages/Browse.jsx](frontend/src/pages/Browse.jsx)
* Buyer offers: [frontend/src/pages/ListingDetail.jsx](frontend/src/pages/ListingDetail.jsx), [frontend/src/pages/MyOffers.jsx](frontend/src/pages/MyOffers.jsx)
* Seller incoming offers: [frontend/src/pages/Dashboard.jsx](frontend/src/pages/Dashboard.jsx)

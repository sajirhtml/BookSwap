<div align="center">

# 📚 BookSwap

**Textbooks, traded between students.**

A campus marketplace to sell or swap course books, from listing to accepted offer.

![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?logo=mysql&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-DD2C00?logo=firebase&logoColor=white)

<img src="docs/browse.jpg" alt="BookSwap browse page with search filters and a grid of textbooks for sale" width="100%">

</div>

## Features

| | |
|---|---|
| 🔐 **Accounts** | Log in with Google, or with email and password. Emails are verified before anyone can sell or make offers |
| 📖 **Listings** | Create, edit, withdraw and delete, with up to six photos each |
| 🔎 **Search** | By title, author or course code, filtered by condition and price, with pagination |
| ❤️ **Wishlist** | Save books and see whether they're still available |
| 🤝 **Offers** | Buyers offer to buy or swap; sellers accept or decline |
| 🛡️ **Consistent state** | Accepting an offer reserves the book, declines the other offers and starts a deal |
| 📦 **Transactions** | Follow each deal from hand-over to received, report a problem, or cancel and put the book back on sale |
| 💳 **Payments** | Pay through SSLCommerz. The money is held until the buyer has the book, and refunded if the deal is cancelled |

<img src="docs/detail.jpg" alt="A book's page showing its condition, course, seller and a form to make an offer" width="100%">

## Architecture

```mermaid
flowchart LR
    A[React + Vite] -->|REST / JSON| B[Express routes]
    B --> C[Controllers]
    C --> D[Models]
    D --> E[(MySQL)]
    B --> F[Photo uploads]
    C -->|start, confirm, refund| G[SSLCommerz]
    A -->|log in| H[Firebase]
    B -->|check login| H
```

- The backend is split into routes, controllers and models.
- Every endpoint answers in the same `{ success, data, error }` shape.
- The [database schema](backend/db/bookswap_schema.sql) covers users, listings, photos, wishlists, offers, transactions and payments.
- A payment only counts once SSLCommerz itself confirms the order, amount and currency. What the browser says is never trusted.
- Passwords are kept by Firebase, not here. The API checks the login on every request, and takes the name and role from its own database.

## API at a glance

| Method | Endpoint | What it does |
|---|---|---|
| `POST` | `/api/auth/session` | After logging in with Firebase, open or create the BookSwap account |
| `GET` | `/api/listings` | Browse and search |
| `POST` | `/api/listings` | Create a listing with photos |
| `PUT` / `DELETE` | `/api/listings/:id` | Edit or delete a listing |
| `PATCH` | `/api/listings/:id/status` | Withdraw or relist |
| `GET` / `POST` | `/api/wishlist` | View saved books, save one |
| `DELETE` | `/api/wishlist/:listingId` | Remove a saved book |
| `POST` | `/api/offers` | Make a purchase or swap offer |
| `PATCH` | `/api/offers/:id/accept`, `/decline`, `/cancel` | Respond to or withdraw an offer |
| `GET` | `/api/transactions` | Your deals, as buyer or seller |
| `PATCH` | `/api/transactions/:id/handover`, `/receive`, `/problem`, `/cancel` | Move a deal forward or call it off |
| `POST` | `/api/payments/start` | Open a payment page for your deal |
| `POST` | `/api/payments/ipn` | Payment notice from SSLCommerz |

## Run it locally

You need Node.js 22 or newer, and MySQL.

```bash
mysql -u root -p < backend/db/bookswap_schema.sql

cd backend
cp .env.example .env      # fill in your database login
npm install
npm run dev               # API on http://localhost:4000
```

In a second terminal:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev               # website on http://localhost:5173
```

Already have a BookSwap database from an earlier version? Update it without losing data by running `npm run migrate` in `backend`.

### Login

Without Firebase settings you can browse, but nobody can log in. Choose one:

- **Practice login, no account needed:** run `npm run practice-login` in `backend` and leave it open, then copy the settings it prints into the two `.env` files and restart both. Any email works, even a made-up one, and the links it would email are printed there instead. It uses its own database, which starts empty every time. Remove those lines from both files before switching to a real project.
- **Your own Firebase project (free):**
  1. Create a project at [console.firebase.google.com](https://console.firebase.google.com).
  2. Under Authentication, turn on **Email/Password** and **Google**, and check that `localhost` is listed in Settings > Authorized domains.
  3. Under Project settings, add a web app. Copy its settings into `frontend/.env`, and its project ID into `backend/.env`.

The people in the sample data only own the sample books. Nobody can log in as them.

### Payments

Without SSLCommerz settings, payments are off and purchases skip that step. To turn them on, choose one:

- **Fake gateway, no account needed:** run `npm run fake-gateway` in `backend`, then copy the three settings it prints into `backend/.env` and restart the API. It forgets its payments when it stops, so refunds for earlier ones stay pending.
- **SSLCommerz sandbox:** [register a free sandbox store](https://developer.sslcommerz.com/register), then put its ID and password in `backend/.env`.

SSLCommerz can't send payment notices to `localhost`. Payments are still confirmed when the buyer returns, or when either person next opens their deals.

## Tests

With MySQL running:

```bash
cd backend
npm test
```

The tests create their own temporary databases and never touch `bookswap`. Payments are tested against the fake gateway, and login with a stand-in for Firebase, so no accounts are needed.

## Team

| Contributor | Built |
|---|---|
| [@sajirhtml](https://github.com/sajirhtml) | Accounts, listings, photo uploads, wishlist, database schema, transactions |
| [@VoiD-STX](https://github.com/VoiD-STX) (Arafat Khan) | Search and filters, buyer offers, seller responses |
| Afifa Tayeaba | Next phase: reviews, reports and notifications (not in this repo yet) |

## Project documents

- [Requirements (SRS)](Documents/BookSwap%20SRS%20.docx.pdf)
- [Project plan](Documents/BookSwap_Project_Plan.docx.pdf)
- [Sprint handoff notes](HANDOFF.md)

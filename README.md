<div align="center">

# 📚 BookSwap

**Textbooks, traded between students.**

A campus marketplace to sell or swap course books, from listing to accepted offer.

![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?logo=mysql&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-000000?logo=jsonwebtokens&logoColor=white)

<img src="docs/browse.jpg" alt="BookSwap browse page with search filters and a grid of textbooks for sale" width="100%">

</div>

## Features

| | |
|---|---|
| 🔐 **Accounts** | Register and log in with hashed passwords and JWT sessions |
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
```

- The backend is split into routes, controllers and models.
- Every endpoint answers in the same `{ success, data, error }` shape.
- The [database schema](backend/db/bookswap_schema.sql) covers users, listings, photos, wishlists, offers, transactions and payments.
- A payment only counts once SSLCommerz itself confirms the order, amount and currency. What the browser says is never trusted.

## API at a glance

| Method | Endpoint | What it does |
|---|---|---|
| `POST` | `/api/auth/register`, `/api/auth/login` | Create an account, log in |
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

You need Node.js and MySQL.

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

The tests create their own temporary databases and never touch `bookswap`. Payments are tested against the fake gateway.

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

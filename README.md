<div align="center">

# BookSwap

**A campus marketplace where students sell or swap textbooks.**

![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?logo=mysql&logoColor=white)

</div>

## Features

- **Accounts:** register and log in (JWT, hashed passwords)
- **Listings:** create, edit, withdraw and delete, with up to six photos each
- **Search:** by title, author or course code, filtered by condition and price, with pagination
- **Wishlist:** save books and see whether they're still available
- **Offers:** buyers offer to buy or swap; sellers accept or decline
- **Safe state changes:** accepting an offer reserves the book, declines the other offers and records the transaction

## How it's built

| Layer | Tech |
|---|---|
| Frontend | React, React Router, Vite |
| Backend | Node.js, Express, Multer for uploads |
| Database | MySQL ([schema](backend/db/bookswap_schema.sql)) |

The backend is split into routes, controllers and models, and every endpoint answers in the same `{ success, data, error }` shape.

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

## Team

| Contributor | Built |
|---|---|
| [@sajirhtml](https://github.com/sajirhtml) | Accounts, listings, photo uploads, wishlist, database schema |
| [@VoiD-STX](https://github.com/VoiD-STX) | Search and filters, buyer offers, seller responses |

## Project documents

- [Requirements (SRS)](Documents/BookSwap%20SRS%20.docx.pdf)
- [Project plan](Documents/BookSwap_Project_Plan.docx.pdf)
- [Sprint handoff notes](HANDOFF.md)

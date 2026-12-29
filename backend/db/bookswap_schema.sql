-- ============================================================
-- BookSwap Database Schema
-- ============================================================

CREATE DATABASE IF NOT EXISTS bookswap
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE bookswap;

-- ------------------------------------------------------------
-- USERS  (registration/login, FR3)
-- ------------------------------------------------------------
CREATE TABLE users (
  user_id        INT AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(100)     NOT NULL,
  email          VARCHAR(150)     NOT NULL UNIQUE,
  firebase_uid   VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'who this is in Firebase',
  password_hash  VARCHAR(255)     NULL COMMENT 'from before Firebase, no longer used',
  role           ENUM('student','admin') NOT NULL DEFAULT 'student',
  avg_rating     DECIMAL(2,1)     NOT NULL DEFAULT 0.0,
  created_at     TIMESTAMP        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_user_firebase (firebase_uid)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- LISTINGS  (FR1, FR2)
-- ------------------------------------------------------------
CREATE TABLE listings (
  listing_id           INT AUTO_INCREMENT PRIMARY KEY,
  seller_id            INT NOT NULL,
  title                VARCHAR(200) NOT NULL,
  author               VARCHAR(150),
  course_code          VARCHAR(20),
  `condition`          ENUM('new','like_new','good','fair','poor') NOT NULL,
  price                DECIMAL(10,2) NULL,
  exchange_preference  VARCHAR(255) NULL,
  status               ENUM('active','reserved','sold','withdrawn') NOT NULL DEFAULT 'active',
  created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (seller_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_listing_status (status),
  INDEX idx_listing_course (course_code)
) ENGINE=InnoDB;

CREATE TABLE listing_photos (
  photo_id    INT AUTO_INCREMENT PRIMARY KEY,
  listing_id  INT NOT NULL,
  photo_url   VARCHAR(255) NOT NULL,
  FOREIGN KEY (listing_id) REFERENCES listings(listing_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- WISHLIST  (FR4)
-- ------------------------------------------------------------
CREATE TABLE wishlists (
  wishlist_id  INT AUTO_INCREMENT PRIMARY KEY,
  buyer_id     INT NOT NULL,
  listing_id   INT NOT NULL,
  added_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (buyer_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (listing_id) REFERENCES listings(listing_id) ON DELETE CASCADE,
  UNIQUE KEY uniq_wishlist (buyer_id, listing_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- OFFERS  (FR5, FR6)
-- ------------------------------------------------------------
CREATE TABLE offers (
  offer_id               INT AUTO_INCREMENT PRIMARY KEY,
  listing_id              INT NOT NULL,
  buyer_id                 INT NOT NULL,
  offer_type               ENUM('purchase','swap') NOT NULL,
  offer_amount              DECIMAL(10,2) NULL,
  swap_item_description     VARCHAR(255) NULL,
  status                    ENUM('pending','accepted','declined','cancelled') NOT NULL DEFAULT 'pending',
  created_at                TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  responded_at              TIMESTAMP NULL,
  FOREIGN KEY (listing_id) REFERENCES listings(listing_id) ON DELETE CASCADE,
  FOREIGN KEY (buyer_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_offer_status (status)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- TRANSACTIONS  (FR7) -- created when an offer is accepted (FR6)
-- ------------------------------------------------------------
CREATE TABLE transactions (
  transaction_id  INT AUTO_INCREMENT PRIMARY KEY,
  listing_id      INT NOT NULL,
  offer_id        INT NOT NULL,
  buyer_id        INT NOT NULL,
  seller_id       INT NOT NULL,
  deal_type       ENUM('purchase','swap') NOT NULL,
  amount          DECIMAL(10,2) NULL COMMENT 'agreed price, NULL for swaps',
  status          ENUM('in_progress','completed','cancelled') NOT NULL DEFAULT 'in_progress',
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  handed_over_at       TIMESTAMP NULL DEFAULT NULL,
  problem_reported_at  TIMESTAMP NULL DEFAULT NULL,
  completed_at         TIMESTAMP NULL DEFAULT NULL,
  cancelled_at         TIMESTAMP NULL DEFAULT NULL,
  cancelled_by         INT NULL,
  FOREIGN KEY (listing_id) REFERENCES listings(listing_id) ON DELETE CASCADE,
  FOREIGN KEY (offer_id) REFERENCES offers(offer_id) ON DELETE CASCADE,
  FOREIGN KEY (buyer_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (seller_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_transaction_cancelled_by FOREIGN KEY (cancelled_by) REFERENCES users(user_id) ON DELETE SET NULL,
  UNIQUE KEY uniq_transaction_offer (offer_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- PAYMENTS  -- one row per attempt to pay for a purchase
-- ------------------------------------------------------------
CREATE TABLE payments (
  payment_id       INT AUTO_INCREMENT PRIMARY KEY,
  transaction_id   INT NOT NULL,
  tran_id          VARCHAR(30) NOT NULL COMMENT 'our order ID at SSLCommerz',
  amount           DECIMAL(10,2) NOT NULL,
  status           ENUM('pending','held','review','released','failed','cancelled','refund_pending','refunded')
                     NOT NULL DEFAULT 'pending',
  val_id           VARCHAR(100) NULL,
  bank_tran_id     VARCHAR(100) NULL,
  card_type        VARCHAR(100) NULL,
  refund_trans_id  VARCHAR(30) NULL,
  refund_ref_id    VARCHAR(100) NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  checked_at       TIMESTAMP NULL DEFAULT NULL COMMENT 'last time we asked SSLCommerz about it',
  paid_at          TIMESTAMP NULL DEFAULT NULL,
  released_at      TIMESTAMP NULL DEFAULT NULL,
  refunded_at      TIMESTAMP NULL DEFAULT NULL,
  FOREIGN KEY (transaction_id) REFERENCES transactions(transaction_id) ON DELETE CASCADE,
  UNIQUE KEY uniq_payment_tran (tran_id),
  UNIQUE KEY uniq_payment_refund (refund_trans_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- REVIEWS  (FR8)
-- ------------------------------------------------------------
CREATE TABLE reviews (
  review_id       INT AUTO_INCREMENT PRIMARY KEY,
  transaction_id  INT NOT NULL,
  reviewer_id     INT NOT NULL,
  reviewee_id     INT NOT NULL,
  rating          TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment         TEXT NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (transaction_id) REFERENCES transactions(transaction_id) ON DELETE CASCADE,
  FOREIGN KEY (reviewer_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (reviewee_id) REFERENCES users(user_id) ON DELETE CASCADE,
  UNIQUE KEY uniq_review (transaction_id, reviewer_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- REPORTS  (FR9)
-- ------------------------------------------------------------
CREATE TABLE reports (
  report_id     INT AUTO_INCREMENT PRIMARY KEY,
  reporter_id   INT NOT NULL,
  target_type   ENUM('listing','user') NOT NULL,
  target_id     INT NOT NULL,
  reason        TEXT NOT NULL,
  status        ENUM('pending','reviewed','removed','restored') NOT NULL DEFAULT 'pending',
  reviewed_by   INT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (reporter_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- NOTIFICATIONS  (FR10)
-- ------------------------------------------------------------
CREATE TABLE notifications (
  notification_id  INT AUTO_INCREMENT PRIMARY KEY,
  user_id          INT NOT NULL,
  type             ENUM('new_offer','offer_accepted','offer_declined','offer_cancelled') NOT NULL,
  reference_id     INT NULL COMMENT 'offer_id or transaction_id depending on type',
  message          VARCHAR(255) NOT NULL,
  is_read          BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_notif_user_unread (user_id, is_read)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- DATABASE UPDATES  -- which steps of db/migrate.js are already included above
-- ------------------------------------------------------------
CREATE TABLE schema_migrations (
  id          INT PRIMARY KEY,
  applied_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO schema_migrations (id) VALUES (1), (2), (3);

-- ------------------------------------------------------------
-- Seed data
-- ------------------------------------------------------------
-- Sample accounts own the sample books. Nobody can log in as them.
INSERT INTO users (name, email, role) VALUES
  ('Afifa Tayeaba', 'afifa@example.com', 'student'),
  ('Sajir Hamid', 'sajir@example.com', 'student'),
  ('Arafat Khan', 'arafat@example.com', 'student'),
  ('Admin User', 'admin@example.com', 'admin');

INSERT INTO listings (seller_id, title, author, course_code, `condition`, price, status) VALUES
  (1, 'Introduction to Algorithms', 'Cormen et al.', 'CSE220', 'good', 800.00, 'active'),
  (2, 'Calculus Early Transcendentals', 'James Stewart', 'MAT120', 'like_new', 600.00, 'active'),
  (1, 'Digital Logic Design', 'Morris Mano', 'CSE260', 'fair', 350.00, 'active');

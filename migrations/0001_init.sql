-- Money is stored in paise, the unit Razorpay uses. Every table is scoped to a shop.
CREATE TABLE shops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('demo', 'razorpay')),
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE orders (
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  payment_id TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  details TEXT NOT NULL,                        -- JSON: the rest of the Order
  unavailable TEXT NOT NULL DEFAULT '[]',       -- JSON: proofs the courier cannot do
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'shipped')),
  delivery TEXT NOT NULL,                       -- JSON: Delivery
  buyer_token TEXT UNIQUE,
  courier_token TEXT UNIQUE,
  door_code TEXT,
  code_tries INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (shop_id, id)
);
CREATE INDEX orders_by_payment ON orders (shop_id, payment_id);

CREATE TABLE proofs (
  shop_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  proof TEXT NOT NULL CHECK (proof IN ('confirm', 'video', 'otp', 'openbox')),
  detail TEXT,                                  -- NULL until it is collected
  collected_at TEXT,
  PRIMARY KEY (shop_id, order_id, proof),
  FOREIGN KEY (shop_id, order_id) REFERENCES orders (shop_id, id) ON DELETE CASCADE
);

CREATE TABLE messages (
  shop_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  id TEXT NOT NULL,
  at TEXT NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (shop_id, order_id, id),
  FOREIGN KEY (shop_id, order_id) REFERENCES orders (shop_id, id) ON DELETE CASCADE
);

CREATE TABLE disputes (
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  payment_id TEXT NOT NULL,
  order_id TEXT,                                -- NULL when no order matches the payment
  reason TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  respond_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'drafted', 'sending', 'sent', 'refunded', 'accepted', 'won', 'lost', 'closed')),
  built TEXT,                                   -- JSON: Case
  approved_by TEXT,
  reminded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (shop_id, id)
);
CREATE INDEX disputes_by_deadline ON disputes (status, respond_by);

-- One row per Razorpay event id. The primary key is what makes a redelivered webhook harmless.
CREATE TABLE events (
  shop_id TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  type TEXT NOT NULL,
  body TEXT NOT NULL,
  received_at TEXT NOT NULL,
  processed_at TEXT,
  error TEXT,
  PRIMARY KEY (shop_id, id)
);

CREATE TABLE IF NOT EXISTS demo_accounts (
  save_id TEXT PRIMARY KEY REFERENCES guest_saves(id),
  username TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS demo_account_sessions (
  token_hash TEXT PRIMARY KEY,
  save_id TEXT NOT NULL REFERENCES demo_accounts(save_id),
  expires_at INTEGER NOT NULL
);

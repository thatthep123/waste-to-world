CREATE TABLE IF NOT EXISTS guest_saves (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (json_valid(state))
);
CREATE TABLE IF NOT EXISTS command_receipts (
  guest_id TEXT NOT NULL REFERENCES guest_saves(id),
  request_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  result TEXT NOT NULL CHECK (json_valid(result)),
  PRIMARY KEY (guest_id, request_id)
);

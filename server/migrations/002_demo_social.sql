CREATE TABLE IF NOT EXISTS demo_profiles (
  owner TEXT PRIMARY KEY REFERENCES guest_saves(id),
  world_id TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  avatar INTEGER NOT NULL CHECK (avatar BETWEEN 0 AND 5),
  visibility TEXT NOT NULL CHECK (visibility IN ('private','friends','public')),
  ranked INTEGER NOT NULL CHECK (ranked IN (0,1)),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS demo_friendships (
  low TEXT NOT NULL REFERENCES demo_profiles(owner),
  high TEXT NOT NULL REFERENCES demo_profiles(owner),
  sender TEXT NOT NULL REFERENCES demo_profiles(owner),
  accepted INTEGER NOT NULL DEFAULT 0 CHECK (accepted IN (0,1)),
  PRIMARY KEY (low,high),
  CHECK (low < high AND sender IN (low,high))
);
CREATE INDEX IF NOT EXISTS demo_friendships_high ON demo_friendships(high,accepted);
CREATE TABLE IF NOT EXISTS demo_blocks (
  owner TEXT NOT NULL REFERENCES demo_profiles(owner),
  target TEXT NOT NULL REFERENCES demo_profiles(owner),
  PRIMARY KEY (owner,target),
  CHECK (owner <> target)
);
CREATE TABLE IF NOT EXISTS demo_likes (
  owner TEXT NOT NULL REFERENCES demo_profiles(owner),
  target TEXT NOT NULL REFERENCES demo_profiles(owner),
  PRIMARY KEY (owner,target),
  CHECK (owner <> target)
);
CREATE INDEX IF NOT EXISTS demo_likes_target ON demo_likes(target);
CREATE TABLE IF NOT EXISTS demo_reports (
  owner TEXT NOT NULL REFERENCES demo_profiles(owner),
  target TEXT NOT NULL REFERENCES demo_profiles(owner),
  reason TEXT NOT NULL CHECK (reason IN ('inappropriate','spam')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner,target),
  CHECK (owner <> target)
);

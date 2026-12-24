CREATE TABLE recipes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  servings TEXT NOT NULL DEFAULT '',
  prep_minutes INTEGER,
  cook_minutes INTEGER,
  total_minutes INTEGER,
  ingredients TEXT NOT NULL,            -- JSON array of strings
  steps TEXT NOT NULL,                  -- JSON array of {title, text}
  created_at INTEGER NOT NULL,          -- all times are Unix seconds
  last_used_at INTEGER,
  use_count INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX recipes_source ON recipes (source_url) WHERE source_url <> '';

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,                  -- SHA-256 of the cookie, so a database leak can't be used to sign in
  device TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

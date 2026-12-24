-- Photos you've added yourself. A recipe or step shows one with the address /photo/<id>. `data` is
-- base64, because D1 hands binary back as a list of numbers, which is slow to read.
CREATE TABLE uploads (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

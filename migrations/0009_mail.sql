-- The latest forwarded emails, so that any the site couldn't use can still be read.
CREATE TABLE mail (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  received_at INTEGER NOT NULL,
  subject TEXT NOT NULL,
  text TEXT NOT NULL,
  -- '' if it isn't about a changed ingredient, 'waiting' if its recipe isn't saved yet, or the recipe's ID.
  result TEXT NOT NULL DEFAULT ''
);

-- Earlier versions of a recipe, kept when a new one is pasted over it. `data` is the recipe's fields as JSON.
CREATE TABLE versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id TEXT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  replaced_at INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX versions_recipe ON versions (recipe_id);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

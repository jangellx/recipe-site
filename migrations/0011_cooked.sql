-- Each time a recipe was cooked. `cycle` is the Blue Apron delivery it used up, or '' for none.
CREATE TABLE cooked (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id TEXT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  cooked_at INTEGER NOT NULL,
  cycle TEXT NOT NULL DEFAULT ''
);
CREATE INDEX cooked_recipe ON cooked (recipe_id);

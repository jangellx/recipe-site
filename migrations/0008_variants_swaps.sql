-- The ways a Blue Apron recipe can be ordered: [{id, name, ingredients, steps}], empty when there's one.
-- `variant` is the one the recipe's own ingredients and steps are for: the one you ordered.
ALTER TABLE recipes ADD COLUMN variants TEXT NOT NULL DEFAULT '[]';
ALTER TABLE recipes ADD COLUMN variant TEXT NOT NULL DEFAULT '';
ALTER TABLE shopping ADD COLUMN variant TEXT NOT NULL DEFAULT '';

-- Ingredients Blue Apron replaced, from its emails. `date` is the delivery it was for, if known, so
-- ordering the recipe again later brings the original back.
CREATE TABLE swaps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id TEXT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  original TEXT NOT NULL,
  replacement TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (recipe_id, original, date)
);

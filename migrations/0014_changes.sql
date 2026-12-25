-- Your own changes to single ingredients. They're shown beside what the recipe says, which stays as it was.
CREATE TABLE changes (
  recipe_id TEXT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  variant TEXT NOT NULL DEFAULT '',
  line INTEGER NOT NULL,                -- where the ingredient is in the recipe, from 0
  original TEXT NOT NULL,               -- the line as saved, at the recipe's own size
  replacement TEXT NOT NULL,
  list INTEGER NOT NULL DEFAULT 0,      -- 1 if it's only for the shopping list
  created_at INTEGER NOT NULL,
  PRIMARY KEY (recipe_id, variant, line, list)
);

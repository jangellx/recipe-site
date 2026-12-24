-- Which Blue Apron deliveries a recipe came in. `cycle` is Blue Apron's ID for the week, which stays
-- the same when the order in it, or its delivery date, changes.
CREATE TABLE deliveries (
  cycle TEXT NOT NULL,
  recipe_id TEXT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  date TEXT NOT NULL,                   -- YYYY-MM-DD
  PRIMARY KEY (cycle, recipe_id)
);
CREATE INDEX deliveries_recipe ON deliveries (recipe_id);

-- 1 while a recipe is only here because an order brought it in, so it can go if it leaves the order.
-- Adding it any other way, or editing it, makes it yours to keep.
ALTER TABLE recipes ADD COLUMN from_order INTEGER NOT NULL DEFAULT 0;

ALTER TABLE recipes ADD COLUMN notes TEXT NOT NULL DEFAULT '';

-- The recipes being shopped for. `size` is a key of SIZES in src/scale.ts.
CREATE TABLE shopping (
  recipe_id TEXT PRIMARY KEY REFERENCES recipes (id) ON DELETE CASCADE,
  size TEXT NOT NULL DEFAULT ''
);

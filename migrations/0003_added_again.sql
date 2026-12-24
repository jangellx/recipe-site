-- created_at is when the recipe was last added; add_count is how many times.
ALTER TABLE recipes ADD COLUMN add_count INTEGER NOT NULL DEFAULT 1;

-- Blue Apron serves a recipe under any category, so addresses are kept in one form (see cleanSourceUrl).
UPDATE OR IGNORE recipes
SET source_url = 'https://www.blueapron.com/recipes/standard-meal-kit/'
  || substr(substr(source_url, 35), instr(substr(source_url, 35), '/') + 1)
WHERE source_url LIKE 'https://www.blueapron.com/recipes/%/%';

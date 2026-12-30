-- The butter you're using, 'salted' or 'unsalted', if it isn't what the recipe calls for. src/butter.ts adjusts the salt
-- as the recipe is shown.
ALTER TABLE recipes ADD COLUMN butter TEXT NOT NULL DEFAULT '';

-- `nutrition` is what's in one serving, as JSON: {"calories": 520, "protein": 41, …}. Calories, then grams,
-- with cholesterol, sodium and potassium in milligrams. `loseit` is a link you chose to open in Lose It!.
ALTER TABLE recipes ADD COLUMN nutrition TEXT NOT NULL DEFAULT '{}';
ALTER TABLE recipes ADD COLUMN loseit TEXT NOT NULL DEFAULT '';

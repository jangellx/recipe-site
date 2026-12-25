-- Whether this device shows recipes as a list, rather than a grid of cards, on each page that has them.
ALTER TABLE sessions ADD COLUMN library_list INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN shopping_list INTEGER NOT NULL DEFAULT 0;

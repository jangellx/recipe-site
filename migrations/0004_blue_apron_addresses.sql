-- 0003 missed the ?product_id=… that Blue Apron adds to links from an order.
UPDATE OR IGNORE recipes
SET source_url = substr(source_url, 1, instr(source_url, '?') - 1)
WHERE source_url LIKE 'https://www.blueapron.com/recipes/%?%';

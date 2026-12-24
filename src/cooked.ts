// How many times each recipe was cooked, and which Blue Apron deliveries are used up.
const HALF_DAY = 43_200;
const day = (today: string, days: number) => new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Counts a recipe as cooked, once in twelve hours. It uses up the latest delivery from the last 30
 * days that isn't cooked yet; one a day away may have come early. `seen` means HomeView opened it,
 * which can't be cooking if its only deliveries are still to come. `today` is YYYY-MM-DD.
 */
export const markCooked = (db: D1Database, id: string, now: number, today: string, seen: boolean) =>
  db.prepare(`INSERT INTO cooked (recipe_id, cooked_at, cycle)
    SELECT id, ?2, COALESCE((SELECT cycle FROM deliveries AS d WHERE recipe_id = r.id AND date BETWEEN ?3 AND ?4
        AND NOT EXISTS (SELECT 1 FROM cooked WHERE recipe_id = r.id AND cycle = d.cycle) ORDER BY date > ?5, date DESC LIMIT 1), '')
    FROM recipes AS r WHERE id = ?1
      AND NOT EXISTS (SELECT 1 FROM cooked WHERE recipe_id = r.id AND cooked_at > ?2 - ${HALF_DAY})
      AND NOT (?6 AND COALESCE((SELECT MIN(date) FROM deliveries WHERE recipe_id = r.id), '') > ?4)`)
    .bind(id, now, day(today, -30), day(today, 1), today, seen ? 1 : 0);

/** Counts one delivery of a recipe as cooked, from its place in a week. An empty cycle is a recipe saved without one. */
export const markDelivery = (db: D1Database, id: string, now: number, cycle: string) =>
  db.prepare(`INSERT INTO cooked (recipe_id, cooked_at, cycle) SELECT id, ?2, ?3 FROM recipes WHERE id = ?1
    AND NOT EXISTS (SELECT 1 FROM cooked WHERE recipe_id = ?1 AND cycle = ?3)
    AND (?3 = '' OR EXISTS (SELECT 1 FROM deliveries WHERE recipe_id = ?1 AND cycle = ?3))`).bind(id, now, cycle);

/** Takes back the last time, or the last time for one delivery. */
export const unmark = (db: D1Database, id: string, cycle: string) =>
  db.prepare("DELETE FROM cooked WHERE id = (SELECT id FROM cooked WHERE recipe_id = ?1 AND (?2 = '' OR cycle = ?2) ORDER BY id DESC LIMIT 1)").bind(id, cycle);

export const justCooked = (last: number | null, now: number) => last !== null && last > now - HALF_DAY;

// What the Settings page turns on and off, for every device. Each is kept in the settings table only once it's been changed.
export const SETTINGS = {
  lose_it: { label: "Lose It! button", about: "Copies a recipe’s name and opens Lose It!, on each recipe.", usual: true },
  cook_tip: { label: "Tip about cooking from HomeView", about: "The note under Start Cooking.", usual: true },
  convection: { label: "Convection oven", about: "Lowers oven temperatures by 25°F, in recipes that use the oven. Each of those has a button for it too.", usual: false },
} as const;
export type Settings = Record<keyof typeof SETTINGS, boolean>;
const NAMES = Object.keys(SETTINGS) as (keyof Settings)[];

export const settingsQuery = (db: D1Database) => db.prepare("SELECT key, value FROM settings WHERE key IN (SELECT value FROM json_each(?))").bind(JSON.stringify(NAMES));
export const readSettings = (rows: { key: string; value: string }[]) =>
  Object.fromEntries(NAMES.map((name) => [name, (rows.find((r) => r.key === name)?.value ?? (SETTINGS[name].usual ? "1" : "0")) === "1"])) as Settings;
const save = (db: D1Database, key: string, value: string) =>
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT DO UPDATE SET value = excluded.value").bind(key, value);
export const saveSetting = (db: D1Database, name: keyof Settings, on: boolean) => save(db, name, on ? "1" : "0");
/** The size last picked for the shopping list, which the next recipe starts with. */
export const lastSizeQuery = (db: D1Database) => db.prepare("SELECT value FROM settings WHERE key = 'shopping_size'");
export const saveLastSize = (db: D1Database, size: string) => save(db, "shopping_size", size);
/** Every setting as the form sent it. A box that isn't ticked isn't sent. */
export const saveSettings = (db: D1Database, form: FormData) => NAMES.map((name) => saveSetting(db, name, form.has(name)));

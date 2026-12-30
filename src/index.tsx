import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import PostalMime from "postal-mime";
import { currentSession, endSession, isOwner, now, safeNext, startSession } from "./auth";
import { VERSION, findGone, findVariantChanges, loadSaved, readOrder, saveOrder } from "./deliveries";
import { fetchPage } from "./fetch-page";
import { TYPES, cleanSourceUrl, httpsUrl, importRecipe, ldJsonFromHtml, textToSteps, toLines, type Recipe } from "./recipe";
import { withButter } from "./butter";
import { loseItLink } from "./loseit";
import { readNutrition } from "./nutrition";
import { recipeFromText } from "./paste";
import { SIZES, scaleRecipe } from "./scale";
import { justCooked, markCooked, markDelivery, unmark } from "./cooked";
import { findMissing, saveMissing, withoutExtras, withPhotos } from "./photos";
import { findPictures, readPhotos } from "./read-photo";
import { changesFor, withChanges, type SavedChange } from "./changes";
import { lastSizeQuery, readSettings, saveLastSize, saveSetting, saveSettings, settingsQuery } from "./settings";
import { shoppingList } from "./shopping";
import { fromBase64, imageType, ownPhotosFirst, saveUploads, tidyUploads, withUploads } from "./uploads";
import { activeSwaps, applySwaps, currentDelivery, onlyNew, readChanges, recipeNamed, sameText, type Swap } from "./swaps";
import { chooseVariant, withVariants, type Offered } from "./variants";
import { localDate } from "./weeks";
import { AddPage, isAddTab, ConfirmPage, CookPage, DevicesPage, EditPage, LibraryPage, MessagePage, PickPage, RecipePage, SettingsPage, ShoppingPage, SORTS, type Mail, type PhotoRead, type Same, type Saved, type Session, type ToCook } from "./pages";

type Env = {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  OWNER_EMAIL?: string;
  DEV_LOGIN?: string;
  AI?: Ai; // Reads recipes from photos
};
export type App = { Bindings: Env; Variables: { session: string } };

const app = new Hono<App>();

app.use(async (c, next) => {
  await next();
  c.header("Content-Security-Policy",
    "default-src 'none'; img-src 'self' https: data:; media-src blob:; style-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  c.header("Strict-Transport-Security", "max-age=31536000");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Robots-Tag", "noindex, nofollow");
  // Only photos you've added say otherwise: one never changes, as a new photo has a new address.
  if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "private, no-store");
});

app.use(bodyLimit({ maxSize: 5_000_000 })); // An order for several weeks, with every variant

app.get("/login", async (c) => {
  if (!(await isOwner(c))) {
    return c.html(<MessagePage title="Can’t sign in" text="Cloudflare Access hasn’t confirmed who you are. If the site is new, sign-in may not be set up yet." />, 403);
  }
  await startSession(c);
  return c.redirect(safeNext(c.req.query("next"), new URL(c.req.url).origin));
});

// Everything below needs a session.
app.use(async (c, next) => {
  const url = new URL(c.req.url);
  const isRead = c.req.method === "GET" || c.req.method === "HEAD";
  // Forms are only accepted from this site's own pages.
  if (!isRead && c.req.header("Origin") !== url.origin) return c.text("Forbidden", 403);
  const session = await currentSession(c);
  if (!session) return isRead ? c.redirect(`/login?next=${encodeURIComponent(url.pathname + url.search)}`) : c.text("Signed out", 401);
  c.set("session", session);
  await next();
});

// ---------- Recipes ----------

const timeZone = (c: Context<App>) => (c.req.raw.cf?.timezone as string | undefined) ?? "America/New_York";

type Row = Omit<Saved, "ingredients" | "steps" | "variants" | "nutrition"> & { ingredients: string; steps: string; variants: string; nutrition: string };
const fromRow = (r: Row): Saved => ({ ...r, ingredients: JSON.parse(r.ingredients), steps: JSON.parse(r.steps), variants: JSON.parse(r.variants), nutrition: JSON.parse(r.nutrition) });

async function getRecipe(c: Context<App>): Promise<Saved | null> {
  const row = await c.env.DB.prepare("SELECT * FROM recipes WHERE id = ?").bind(c.req.param("id")).first<Row>();
  return row && fromRow(row);
}

const FIELDS = ["title", "description", "image", "source_url", "type", "servings", "prep_minutes", "cook_minutes", "total_minutes", "ingredients", "steps", "nutrition"] as const;
const values = (r: Recipe) => FIELDS.map((f) => (f === "ingredients" || f === "steps" ? JSON.stringify(r[f]) : f === "nutrition" ? JSON.stringify(r[f] ?? {}) : r[f]));

/**
 * Saves a recipe. One already imported from the same address isn't saved twice: it's counted, and
 * its date moves to now so it sits with whatever it was added with. Your changes to it are kept.
 */
async function addRecipe(c: Context<App>, r: Recipe & Partial<Offered>): Promise<{ id: string; again: boolean }> {
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  const row = await c.env.DB.prepare(
    `INSERT INTO recipes (id, created_at, ${FIELDS.join(", ")}, variants, variant) VALUES (?, ?, ${FIELDS.map(() => "?").join(", ")}, ?, ?)
     ON CONFLICT (source_url) WHERE source_url <> '' DO UPDATE SET add_count = add_count + 1, created_at = excluded.created_at, from_order = 0,
       variants = CASE WHEN excluded.variants = '[]' THEN variants ELSE excluded.variants END,
       variant = CASE WHEN variant = '' THEN excluded.variant ELSE variant END
     RETURNING id`,
  ).bind(id, now(), ...values(r), JSON.stringify(r.variants ?? []), r.variant ?? "").first<{ id: string }>();
  return { id: row!.id, again: row!.id !== id };
}

async function addAndShow(c: Context<App>, r: Recipe & Partial<Offered>) {
  const { id, again } = await addRecipe(c, r);
  return c.redirect(`/r/${id}?from=${again ? "again" : "added"}`, 303);
}

const FROM_BLUE_APRON = "source_url LIKE 'https://www.blueapron.com/%'";

// Most Blue Apron recipes are cooked once, so outside their tab only favorites are listed. A search or "30 min or less" finds them all.
const LISTED = `(favorite = 1 OR NOT ${FROM_BLUE_APRON})`;

/** What a card shows. */
const CARDS = "SELECT id, title, source_url, image, type, total_minutes, nutrition->>'calories' AS calories, created_at, favorite, add_count, (SELECT COUNT(*) FROM cooked WHERE recipe_id = recipes.id) AS cooked FROM recipes";
/** Whether this device shows a page's recipes as a list. */
const listView = (c: Context<App>) => c.env.DB.prepare("SELECT library_list, shopping_list FROM sessions WHERE id = ?").bind(c.get("session"));
app.post("/view", async (c) => {
  const form = await c.req.formData();
  const page = String(form.get("page"));
  if (page !== "library" && page !== "shopping") return c.notFound();
  await c.env.DB.prepare(`UPDATE sessions SET ${page}_list = ? WHERE id = ?`).bind(form.get("list") === "1" ? 1 : 0, c.get("session")).run();
  return c.redirect(safeNext(c.req.header("Referer"), new URL(c.req.url).origin), 303);
});

app.get("/", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  const type = c.req.query("type") ?? "";
  const sort = c.req.query("sort") ?? "";
  const favorites = c.req.query("favorites") === "1";
  const blueApron = c.req.query("source") === "blueapron";
  const quick = c.req.query("quick") === "1";
  const filtered = Boolean(q || type || sort || favorites || quick || blueApron);
  const weekly = !q.includes(",") && (sort === "week" || (blueApron && !sort));
  // "chicken, lemon" looks for either and puts the recipes with the most of them first.
  const terms = [...new Set(q.toLowerCase().split(",").map((t) => t.trim().replace(/(?<=o)es$|(?<!s)s$/, "")).filter(Boolean))].slice(0, 10);
  const score = terms.map((_, i) => `(instr(lower(title), ?${i + 3}) > 0 OR instr(lower(ingredients), ?${i + 3}) > 0 OR instr(lower(notes), ?${i + 3}) > 0)`).join(" + ") || "1";
  const order = weekly ? "date, title COLLATE NOCASE" : (Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.added).sql;
  const db = c.env.DB;
  const [recent, used, types, anyBlueApron, all, mail, view] = await db.batch<any>([
    db.prepare(`${CARDS} WHERE last_used_at IS NOT NULL ORDER BY last_used_at DESC LIMIT 6`),
    db.prepare(`${CARDS} WHERE use_count > 0 ORDER BY use_count DESC, last_used_at DESC LIMIT 6`),
    db.prepare(`SELECT type, SUM(${LISTED}) AS count FROM recipes GROUP BY type`),
    db.prepare(`SELECT 1 FROM recipes WHERE ${FROM_BLUE_APRON} LIMIT 1`),
    // By week, a recipe is listed once for each of its deliveries.
    db.prepare(`${CARDS.replace(" FROM recipes", `, ${score} AS score${weekly ? `, date AS delivery, deliveries.cycle, CASE WHEN ${FROM_BLUE_APRON} THEN EXISTS (SELECT 1 FROM cooked WHERE recipe_id = recipes.id AND (deliveries.cycle IS NULL OR cooked.cycle = deliveries.cycle)) END AS done` : ""} FROM recipes${weekly ? " LEFT JOIN deliveries ON deliveries.recipe_id = recipes.id" : ""}`)}
      WHERE (?1 = '' OR type = ?1) AND favorite >= ?2 AND ${score} > 0
      ${blueApron ? `AND ${FROM_BLUE_APRON}` : q || quick ? "" : `AND ${LISTED}`}
      ${quick ? "AND COALESCE(total_minutes, prep_minutes + cook_minutes) BETWEEN 1 AND 30" : ""}
      ORDER BY ${terms.length > 1 ? "score DESC, " : ""}${order}`).bind(type, favorites ? 1 : 0, ...terms),
    // An email about a recipe that's since been deleted has nothing left to say.
    db.prepare("SELECT mail.*, title FROM mail LEFT JOIN recipes ON recipes.id = result WHERE seen = 0 AND (title IS NOT NULL OR result IN ('', 'waiting')) ORDER BY mail.id DESC"),
    listView(c),
  ]);
  const count = (name: string) => Math.max(0, parseInt(c.req.query(name) ?? "", 10) || 0);
  const [added, again, placed, removed] = ["added", "again", "placed", "removed"].map(count);
  const notice = [
    added && `${added} recipe${added === 1 ? "" : "s"} added.`,
    again && `${again} you already had ${again === 1 ? "was" : "were"} added again.`,
    placed && `${placed} you already had ${placed === 1 ? "is" : "are"} now listed by delivery.`,
    removed && `${removed} no longer ordered ${removed === 1 ? "was" : "were"} removed.`,
  ].filter(Boolean).join(" ");
  const news = mail.results.map((m: Mail & { title: string | null }) => ({ ...m, changes: readChanges(m.text) }));
  return c.html(
    <LibraryPage notice={notice} news={news} q={q} type={type} sort={sort} favorites={favorites} quick={quick} terms={terms.length} blueApron={blueApron} hasBlueApron={anyBlueApron.results.length > 0} show={c.req.query("show") ?? ""} zone={timeZone(c)} types={types.results} list={view.results[0]?.library_list === 1} recipes={all.results}
      recent={filtered ? [] : recent.results} used={filtered ? [] : used.results} />,
  );
});

app.get("/r/:id", (c) => showRecipe(c, false));
app.get("/r/:id/cook", (c) => showRecipe(c, true));

// What else to cook: the shopping list's recipes first, then the newest.
app.get("/cook", async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT id, title, image, type, total_minutes, size, shopping.variant AS chosen
    FROM recipes LEFT JOIN shopping ON recipe_id = id ORDER BY recipe_id IS NULL, created_at DESC`).all<ToCook>();
  return c.html(<PickPage recipes={results} />);
});

async function showRecipe(c: Context<App>, cook: boolean) {
  const recipe = await getRecipe(c);
  if (!recipe) return c.notFound();
  const from = c.req.query("from");
  // These are in the address so that handing the page to HomeView keeps them.
  const asked = c.req.query("size") ?? "";
  const size = Object.hasOwn(SIZES, asked) ? asked : "";
  const units = c.req.query("units") === "weight" ? "weight" : "";
  // Opening a recipe is what counts as using it. Opening it again within six hours, as handing it
  // to HomeView does, is the same use; looking at it straight after saving isn't one.
  if (!from && !c.req.header("Sec-Purpose")?.includes("prefetch")) {
    await c.env.DB.prepare(
      "UPDATE recipes SET use_count = use_count + (last_used_at IS NULL OR last_used_at < ?1 - 21600), last_used_at = ?1 WHERE id = ?2",
    ).bind(now(), recipe.id).run();
  }
  const [dates, list, old, setting, swaps, cooked, own] = await c.env.DB.batch<any>([
    c.env.DB.prepare("SELECT date FROM deliveries WHERE recipe_id = ? ORDER BY date").bind(recipe.id),
    c.env.DB.prepare("SELECT 1 FROM shopping WHERE recipe_id = ?").bind(recipe.id),
    c.env.DB.prepare("SELECT CAST(id AS TEXT) AS id, replaced_at FROM versions WHERE recipe_id = ? ORDER BY versions.id").bind(recipe.id),
    settingsQuery(c.env.DB),
    c.env.DB.prepare("SELECT * FROM swaps WHERE recipe_id = ? ORDER BY id").bind(recipe.id),
    c.env.DB.prepare("SELECT COUNT(*) AS times, MAX(cooked_at) AS last FROM cooked WHERE recipe_id = ?").bind(recipe.id),
    c.env.DB.prepare("SELECT * FROM changes WHERE recipe_id = ? AND list = 0 ORDER BY line").bind(recipe.id),
  ]);
  const days = dates.results.map((d: { date: string }) => d.date);
  const version = old.results.some((v: { id: string }) => v.id === c.req.query("version")) ? c.req.query("version")! : "";
  const shown = version ? { ...recipe, nutrition: {}, ...(await getVersion(c, recipe.id, version)), variants: [], butter: "" } : chooseVariant(recipe, c.req.query("variant") ?? "");
  const active = activeSwaps(swaps.results as Swap[], days, localDate(now(), timeZone(c)));
  const changes = version ? [] : changesFor(own.results, shown.variant);
  const settings = readSettings(setting.results);
  if (cook) return c.html(<CookPage recipe={shown} changes={changes} swaps={active} convection={settings.convection} size={size} units={units} back={`/r/${recipe.id}${new URL(c.req.url).search}`} cooked={justCooked(cooked.results[0].last, now())} />);
  return c.html(<RecipePage recipe={shown} usual={recipe.variant} changes={changes} swaps={active} versions={[...old.results, { id: "", replaced_at: null }]} version={version} settings={settings}
    size={size} units={units} origin={new URL(c.req.url).origin} cooked={{ ...cooked.results[0], just: justCooked(cooked.results[0].last, now()) }} onList={list.results.length > 0} deliveries={days} from={from} zone={timeZone(c)} />);
}

function recipeFromForm(form: FormData): Recipe | string {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const minutes = (name: string) => {
    const n = Math.round(Number(text(name)));
    return n > 0 && n < 100_000 ? n : null;
  };
  const recipe: Recipe = {
    title: text("title"),
    description: text("description"),
    image: httpsUrl(text("image")),
    source_url: cleanSourceUrl(text("source_url")),
    type: (TYPES as readonly string[]).includes(text("type")) ? text("type") : "Other",
    servings: text("servings"),
    prep_minutes: minutes("prep_minutes"),
    cook_minutes: minutes("cook_minutes"),
    total_minutes: minutes("total_minutes"),
    ingredients: text("ingredients").split(/\r?\n/).map((l) => l.trim()).filter(Boolean),
    steps: textToSteps(text("steps")),
    nutrition: readNutrition({ calories: text("calories") }),
  };
  return recipe.title && recipe.ingredients.length && recipe.steps.length
    ? recipe
    : "A recipe needs a title, at least one ingredient and at least one step.";
}

const NO_LINK = "The Lose It! link has to start with https:// or loseit://. Go back and check it, or empty that box.";
const setLink = (c: Context<App>, id: string, link: string) => c.env.DB.prepare("UPDATE recipes SET loseit = ? WHERE id = ?").bind(link, id);

app.get("/new", (c) => c.html(<EditPage />));
app.post("/new", async (c) => {
  const form = await c.req.formData();
  const recipe = recipeFromForm(form);
  const read = typeof recipe === "string" ? recipe : await withUploads(recipe, form);
  if (typeof read === "string") return c.html(<MessagePage title="Not saved" text={read} />, 400);
  const link = loseItLink(String(form.get("loseit") ?? ""));
  if (link === null) return c.html(<MessagePage title="Not saved" text={NO_LINK} />, 400);
  if (read.uploads.length) await c.env.DB.batch(saveUploads(c.env.DB, read.uploads, now()));
  const { id, again } = await addRecipe(c, read.recipe);
  if (link) await setLink(c, id, link).run();
  // One already here keeps its own photo.
  if (read.uploads.length) await tidyUploads(c.env.DB).run();
  return c.redirect(`/r/${id}?from=${again ? "again" : "added"}`, 303);
});

app.get("/photo/:id", async (c) => {
  const photo = await c.env.DB.prepare("SELECT type, data FROM uploads WHERE id = ?").bind(c.req.param("id")).first<{ type: string; data: string }>();
  if (!photo) return c.notFound();
  return c.body(fromBase64(photo.data), 200, { "Content-Type": photo.type, "Cache-Control": "private, max-age=31536000, immutable" });
});

/** What a photo was cropped from, or the photo itself if it wasn't, for public/pictures.js to crop again. */
app.get("/photo/:id/whole", async (c) => {
  const photo = await c.env.DB.prepare("SELECT type, coalesce(whole, data) AS data, crop FROM uploads WHERE id = ?").bind(c.req.param("id")).first<{ type: string; data: string; crop: string | null }>();
  if (!photo) return c.notFound();
  const bytes = fromBase64(photo.data);
  return c.body(bytes, 200, { "Content-Type": imageType(bytes) || photo.type, "X-Crop": photo.crop ?? "", "Cache-Control": "private, max-age=31536000, immutable" });
});

const overwrite = (c: Context<App>, id: string, r: Recipe) =>
  c.env.DB.prepare(`UPDATE recipes SET ${FIELDS.map((f) => `${f} = ?`).join(", ")}, from_order = 0 WHERE id = ?`).bind(...values(r), id);

/** Files a copy of the recipe as it is now. Notes, the favorite and its dates belong to every version. */
const keepVersion = (c: Context<App>, id: string) =>
  c.env.DB.prepare(`INSERT INTO versions (recipe_id, replaced_at, data) SELECT id, ?1, ${VERSION} FROM recipes WHERE id = ?2`)
    .bind(now(), id);

const getVersion = async (c: Context<App>, id: string, version: string) => {
  const row = await c.env.DB.prepare("SELECT data FROM versions WHERE id = ? AND recipe_id = ?").bind(version, id).first<{ data: string }>();
  return row && (JSON.parse(row.data) as Recipe);
};

/** The pages a recipe was read from, which public/pictures.js sends along when it becomes a new version. */
function pagesFrom(form: FormData): PhotoRead {
  const pages = form.getAll("page").map(String).filter((p) => /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(p));
  try {
    const found = JSON.parse(String(form.get("found") ?? "[]"));
    return { pages, found: Array.isArray(found) ? found : [] };
  } catch {
    return { pages };
  }
}

app.post("/r/:id/version", async (c) => {
  const recipe = await getRecipe(c);
  if (!recipe) return c.notFound();
  const form = await c.req.formData();
  const text = String(form.get("text") ?? "");
  const draft = recipeFromText(text);
  // What a pasted recipe doesn't mention carries over.
  return c.html(<EditPage recipe={recipe} text={text} photo={form.has("photo") ? pagesFrom(form) : undefined} draft={{ ...draft, title: draft.title || recipe.title, image: draft.image || recipe.image, source_url: recipe.source_url, type: recipe.type, description: draft.description || recipe.description }} />);
});
app.post("/r/:id/restore", async (c) => {
  const id = c.req.param("id");
  const version = String((await c.req.formData()).get("version"));
  const old = await getVersion(c, id, version);
  if (!old) return c.notFound();
  await c.env.DB.batch([keepVersion(c, id), overwrite(c, id, old), c.env.DB.prepare("DELETE FROM versions WHERE id = ?").bind(version)]);
  return c.redirect(`/r/${id}?from=restored`, 303);
});

/**
 * A saved recipe as its website has it now, or null if that's no different. The type is yours, the
 * variant stays the one you ordered, and anything the site leaves out carries over.
 */
function newer(saved: Saved, site: Recipe & Partial<Offered>): Recipe | null {
  const { ingredients, steps, nutrition } = site.variants ? chooseVariant(site as Offered, saved.variant) : site;
  const recipe = ownPhotosFirst({
    ...site, ingredients, steps: withPhotos(steps, saved.steps), type: saved.type, source_url: saved.source_url,
    image: site.image || saved.image, description: site.description || saved.description,
    nutrition: Object.keys(nutrition ?? {}).length ? nutrition : saved.nutrition,
  }, saved);
  // Photo addresses can differ on every visit, and wording around the recipe isn't worth a version.
  const what = (r: Recipe) => withoutExtras([r.title, r.servings, r.prep_minutes, r.cook_minutes, r.total_minutes, r.ingredients, r.steps]);
  return what(recipe) === what(saved) ? null : recipe;
}
const bySource = async (c: Context<App>, source: string) => {
  const row = await c.env.DB.prepare("SELECT * FROM recipes WHERE source_url = ? AND source_url <> ''").bind(source).first<Row>();
  return row && fromRow(row);
};
const update = (c: Context<App>, id: string, r: Recipe) => c.env.DB.batch([keepVersion(c, id), overwrite(c, id, r)]);

app.post("/r/:id/refresh", async (c) => {
  const saved = await getRecipe(c);
  if (!saved?.source_url) return c.notFound();
  const sorry = (text: string) => c.html(<MessagePage title="Not updated" text={`${text} Your recipe hasn’t changed.`} />, 422);
  const page = await fetchPage(saved.source_url, new URL(c.req.url).hostname);
  if ("error" in page) {
    return sorry(page.blocked ? `${new URL(saved.source_url).hostname} only shows its pages in a browser. Open the recipe there and use the Save Recipe bookmark, which offers to update it.` : page.error);
  }
  const site = importRecipe(ldJsonFromHtml(page.html), page.url);
  if (!site) return sorry("That page no longer has recipe data to read.");
  const recipe = newer(saved, site);
  if (recipe) await update(c, saved.id, recipe);
  const photos = recipe ? [] : findMissing([{ ...site, variants: [], variant: "" }], await loadSaved(c.env.DB));
  await saveMissing(c.env.DB, photos);
  return c.redirect(`/r/${saved.id}?from=${recipe ? "refreshed" : photos.length ? "photos" : "current"}`, 303);
});

app.get("/r/:id/edit", async (c) => {
  const recipe = await getRecipe(c);
  return recipe ? c.html(<EditPage recipe={recipe} />) : c.notFound();
});
app.post("/r/:id/edit", async (c) => {
  const id = c.req.param("id");
  const form = await c.req.formData();
  const recipe = recipeFromForm(form);
  if (typeof recipe === "string") return c.html(<MessagePage title="Not saved" text={recipe} />, 400);
  const clash = recipe.source_url &&
    (await c.env.DB.prepare("SELECT 1 FROM recipes WHERE source_url = ? AND id <> ?").bind(recipe.source_url, id).first());
  if (clash) return c.html(<MessagePage title="Not saved" text="Another recipe already has that source address." />, 400);
  const keep = form.has("keep");
  const saved = await getRecipe(c);
  if (!saved) return c.notFound();
  const link = loseItLink(String(form.get("loseit") ?? ""));
  if (link === null) return c.html(<MessagePage title="Not saved" text={NO_LINK} />, 400);
  // The form has only the calories. The rest still holds, unless this is a new version.
  if (!keep) {
    const { calories, ...rest } = saved.nutrition ?? {};
    recipe.nutrition = { ...recipe.nutrition, ...rest };
  }
  // The form has only the steps' text, so their photos come from the saved recipe.
  const read = await withUploads(recipe, form, saved);
  if (typeof read === "string") return c.html(<MessagePage title="Not saved" text={read} />, 400);
  await c.env.DB.batch([...saveUploads(c.env.DB, read.uploads, now()), ...(keep ? [keepVersion(c, id)] : []), overwrite(c, id, read.recipe), setLink(c, id, link), tidyUploads(c.env.DB)]);
  return c.redirect(`/r/${id}?from=${keep ? "versioned" : "saved"}`, 303);
});
app.post("/r/:id/favorite", async (c) => {
  const on = (await c.req.formData()).get("on") === "1" ? 1 : 0;
  await c.env.DB.prepare("UPDATE recipes SET favorite = ? WHERE id = ?").bind(on, c.req.param("id")).run();
  return c.redirect(safeNext(c.req.header("Referer"), new URL(c.req.url).origin), 303);
});
/** Only the photo, from tapping the drawing that stands in for one. */
app.post("/r/:id/photo", async (c) => {
  const recipe = await getRecipe(c);
  if (!recipe) return c.notFound();
  const read = await withUploads(recipe, await c.req.formData(), recipe);
  if (typeof read === "string") return c.html(<MessagePage title="Not saved" text={read} />, 400);
  if (!read.uploads.length) return c.redirect(`/r/${recipe.id}`, 303);
  await c.env.DB.batch([...saveUploads(c.env.DB, read.uploads, now()), c.env.DB.prepare("UPDATE recipes SET image = ? WHERE id = ?").bind(read.recipe.image, recipe.id), tidyUploads(c.env.DB)]);
  return c.redirect(`/r/${recipe.id}?from=photo`, 303);
});
/** Back to the recipe at the size it was showing, with a message. */
function backTo(c: Context<App>, form: FormData, id: string, from: string) {
  const url = new URL(safeNext(String(form.get("back") ?? ""), new URL(c.req.url).origin), c.req.url);
  if (url.pathname === `/r/${id}/cook`) return c.redirect(url.pathname + url.search, 303);
  if (url.pathname !== `/r/${id}`) return c.redirect(`/r/${encodeURIComponent(id)}?from=${from}`, 303);
  url.searchParams.set("from", from);
  return c.redirect(url.pathname + url.search, 303);
}

// `seen` comes from public/app.js on HomeView, `cycle` from a recipe's place in a week, and neither from its own page.
app.post("/r/:id/cooked", async (c) => {
  const id = c.req.param("id");
  const form = await c.req.formData();
  const cycle = form.get("cycle");
  const undo = form.has("undo");
  await (undo ? unmark(c.env.DB, id, String(cycle ?? ""))
    : cycle !== null ? markDelivery(c.env.DB, id, now(), String(cycle))
    : markCooked(c.env.DB, id, now(), localDate(now(), timeZone(c)), form.has("seen"))).run();
  if (form.has("seen")) return c.body(null, 204);
  if (cycle !== null) return c.redirect(safeNext(c.req.header("Referer"), new URL(c.req.url).origin), 303);
  return backTo(c, form, id, undo ? "uncooked" : "cooked");
});

app.get("/settings", async (c) => c.html(<SettingsPage settings={readSettings((await settingsQuery(c.env.DB).all<{ key: string; value: string }>()).results)} saved={c.req.query("from") === "saved"} />));
app.post("/settings", async (c) => {
  await c.env.DB.batch(saveSettings(c.env.DB, await c.req.formData()));
  return c.redirect("/settings?from=saved", 303);
});

// Remembered for every recipe and device, HomeView included.
app.post("/convection", async (c) => {
  const form = await c.req.formData();
  await saveSetting(c.env.DB, "convection", form.get("on") === "1").run();
  return backTo(c, form, String(form.get("id")), "oven");
});

/** Which butter you're using, from tapping it. None is what the recipe calls for. */
app.post("/r/:id/butter", async (c) => {
  const id = c.req.param("id");
  const form = await c.req.formData();
  const using = String(form.get("using") ?? "");
  await c.env.DB.prepare("UPDATE recipes SET butter = ? WHERE id = ?").bind(using === "salted" || using === "unsalted" ? using : "", id).run();
  const back = safeNext(String(form.get("back") ?? ""), new URL(c.req.url).origin);
  return c.redirect([`/r/${id}`, `/r/${id}/cook`].includes(back.split("?")[0]) ? back : `/r/${encodeURIComponent(id)}`, 303);
});

app.post("/r/:id/notes", async (c) => {
  const id = c.req.param("id");
  const form = await c.req.formData();
  const notes = String(form.get("notes") ?? "").trim().slice(0, 4000);
  // A recipe you've written about is one to keep, even if it leaves its order.
  await c.env.DB.prepare("UPDATE recipes SET notes = ?1, from_order = CASE WHEN ?1 = '' THEN from_order ELSE 0 END WHERE id = ?2").bind(notes, id).run();
  return backTo(c, form, id, "noted");
});
app.post("/r/:id/delete", async (c) => {
  await c.env.DB.batch([c.env.DB.prepare("DELETE FROM recipes WHERE id = ?").bind(c.req.param("id")), tidyUploads(c.env.DB)]);
  return c.redirect("/", 303);
});

/** Changes one ingredient: beside what the recipe says, only on the shopping list, or in the recipe itself. */
app.post("/r/:id/change", async (c) => {
  const recipe = await getRecipe(c);
  if (!recipe) return c.notFound();
  const form = await c.req.formData();
  const text = (name: string) => String(form.get(name) ?? "").replace(/[\u0000-\u001f\s]+/g, " ").trim().slice(0, 1000);
  const [was, next, variant, how] = [String(form.get("was") ?? ""), text("now"), text("variant"), text("how")];
  const list = form.has("list") ? 1 : 0;
  const { ingredients } = chooseVariant(recipe, variant);
  const at = Number(form.get("line"));
  // The recipe may have been edited since the page was opened.
  const line = ingredients[at] === was ? at : ingredients.indexOf(was);
  const done = (from: string) => (list ? c.redirect("/shopping", 303) : backTo(c, form, recipe.id, from));
  if (line < 0) return c.html(<MessagePage title="Not changed" text="That ingredient isn’t in the recipe anymore. Go back and reload the page." />, 409);
  const db = c.env.DB;
  if (how === "undo" || (next === was && !list)) {
    await db.prepare("DELETE FROM changes WHERE recipe_id = ? AND variant = ? AND original = ? AND line = ? AND list = ?").bind(recipe.id, variant, was, at, list).run();
    return done("change-undone");
  }
  if (!next) return c.html(<MessagePage title="Not changed" text="Write the ingredient to use instead." />, 400);
  const change = { line, original: was, replacement: next };
  if (how === "save" && variant === recipe.variant) {
    const clear = db.prepare("DELETE FROM changes WHERE recipe_id = ? AND variant = ? AND original = ? AND line = ?").bind(recipe.id, variant, was, at);
    await db.batch(next === was ? [clear] : [keepVersion(c, recipe.id), overwrite(c, recipe.id, withChanges(recipe, [change]).recipe), clear]);
    return done("change-saved");
  }
  await db.prepare(
    `INSERT INTO changes (recipe_id, variant, line, original, replacement, list, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT DO UPDATE SET original = excluded.original, replacement = excluded.replacement`,
  ).bind(recipe.id, variant, line, was, next, list, now()).run();
  return done("changed");
});

app.post("/r/:id/unswap", async (c) => {
  const form = await c.req.formData();
  await c.env.DB.prepare("DELETE FROM swaps WHERE id = ? AND recipe_id = ?").bind(String(form.get("swap")), c.req.param("id")).run();
  return backTo(c, form, c.req.param("id"), "unswapped");
});

/** Saves the ingredient changes an email from Blue Apron describes. Gives null when it isn't one of those. */
async function saveChanges(db: D1Database, email: string, today: string): Promise<{ id: string } | "unknown recipe" | null> {
  const changes = readChanges(email);
  if (!changes.length) return null;
  const { results } = await db.prepare(`SELECT id, title FROM recipes WHERE ${FROM_BLUE_APRON}`).all<{ id: string; title: string }>();
  const recipe = recipeNamed(email, results);
  if (!recipe) return "unknown recipe";
  const dates = (await db.prepare("SELECT date FROM deliveries WHERE recipe_id = ? ORDER BY date").bind(recipe.id).all<{ date: string }>()).results.map((d) => d.date);
  await db.batch(changes.map((s) => db.prepare(
    `INSERT INTO swaps (recipe_id, original, replacement, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT DO UPDATE SET replacement = excluded.replacement, note = excluded.note`,
  ).bind(recipe.id, s.original, s.replacement, s.note, currentDelivery(dates, today), now())));
  return { id: recipe.id };
}

// ---------- Forwarded emails ----------

async function receive(message: ForwardableEmailMessage, env: Env): Promise<void> {
  const address = await env.DB.prepare("SELECT value FROM settings WHERE key = 'mail_address'").first<string>("value");
  if (!address || message.to.toLowerCase() !== address.toLowerCase()) return message.setReject("No such address");
  if (message.rawSize > 2_000_000) return message.setReject("Too large");
  const mail = await PostalMime.parse(message.raw);
  // The plain part can be a stub, so the other one is tried too.
  const texts = [mail.text ?? "", toLines(mail.html).join("\n")].filter((t) => t.trim());
  const text = texts.find((t) => readChanges(t).length) ?? texts[0] ?? "";
  const saved = await saveChanges(env.DB, text, localDate(now(), "America/New_York"));
  await env.DB.batch([
    env.DB.prepare("INSERT INTO mail (received_at, subject, text, result) VALUES (?, ?, ?, ?)")
      .bind(now(), (mail.subject ?? "").slice(0, 200), text.slice(0, 5000), saved === null ? "" : saved === "unknown recipe" ? "waiting" : saved.id),
    env.DB.prepare("DELETE FROM mail WHERE id NOT IN (SELECT id FROM mail ORDER BY id DESC LIMIT 20)"),
  ]);
}

/** Tries emails again whose recipe wasn't saved when they came. */
async function retryMail(db: D1Database, today: string): Promise<void> {
  const { results } = await db.prepare("SELECT id, text FROM mail WHERE result = 'waiting' ORDER BY id DESC LIMIT 4").all<{ id: number; text: string }>();
  for (const m of results) {
    const saved = await saveChanges(db, m.text, today);
    if (saved && saved !== "unknown recipe") await db.prepare("UPDATE mail SET result = ?, seen = 0 WHERE id = ?").bind(saved.id, m.id).run();
  }
}

app.post("/mail/seen", async (c) => {
  const form = await c.req.formData();
  // "All" is up to the newest one shown, so an email that has come in since still gets its message.
  await c.env.DB.prepare(`UPDATE mail SET seen = 1 WHERE id ${form.has("all") ? "<=" : "="} ?`).bind(Number(form.get("id")) || 0).run();
  return c.redirect("/", 303);
});

// ---------- Shopping list ----------

/** Changes made only for the list go when their recipe leaves it. */
const dropListChanges = (db: D1Database) => db.prepare("DELETE FROM changes WHERE list = 1 AND recipe_id NOT IN (SELECT recipe_id FROM shopping)");

app.get("/shopping", async (c) => {
  const by = c.req.query("by");
  const [chosen, all, swaps, dates, own, view, last] = await c.env.DB.batch<any>([
    c.env.DB.prepare("SELECT recipes.*, size, shopping.variant AS chosen FROM shopping JOIN recipes ON id = recipe_id ORDER BY title COLLATE NOCASE"),
    c.env.DB.prepare(`${CARDS.replace(" FROM recipes", `, ${FROM_BLUE_APRON} AS blueApron, COALESCE(total_minutes, prep_minutes + cook_minutes) BETWEEN 1 AND 30 AS quick FROM recipes`)} ORDER BY title COLLATE NOCASE`),
    c.env.DB.prepare("SELECT * FROM swaps WHERE recipe_id IN (SELECT recipe_id FROM shopping) ORDER BY id"),
    c.env.DB.prepare("SELECT * FROM deliveries WHERE recipe_id IN (SELECT recipe_id FROM shopping) ORDER BY date"),
    c.env.DB.prepare("SELECT * FROM changes WHERE recipe_id IN (SELECT recipe_id FROM shopping) ORDER BY line"),
    listView(c),
    lastSizeQuery(c.env.DB),
  ]);
  const today = localDate(now(), timeZone(c));
  const recipes = chosen.results.map((r: Row & { size: string; chosen: string }) => {
    const of = <T,>(list: any[]) => list.filter((x) => x.recipe_id === r.id) as T[];
    const saved = chooseVariant(fromRow(r), r.chosen);
    const changes = changesFor(of<SavedChange>(own.results), saved.variant, true);
    const made = withChanges(saved, changes);
    const before = scaleRecipe(saved, r.size).ingredients;
    const lines = made.lines.map((l) => ({ ...l, id: r.id, variant: saved.variant, own: saved.variant === r.variant, changed: changes.some((ch) => ch.list && ch.original === l.was && ch.replacement === l.now), sized: r.size !== "" }));
    const recipe = applySwaps(scaleRecipe(withButter(made.recipe, saved.butter).recipe, r.size), activeSwaps(of<Swap>(swaps.results), of<{ date: string }>(dates.results).map((d) => d.date), today));
    return { ...recipe, ingredients: recipe.ingredients.map(onlyNew), lines, instead: lines.map((l, n) => (l.now === l.was ? "" : before[n])), size: r.size, chosen: r.chosen };
  });
  return c.html(<ShoppingPage chosen={recipes} items={shoppingList(recipes)} all={all.results} list={view.results[0]?.shopping_list === 1} lastSize={last.results[0]?.value ?? ""} zone={timeZone(c)} choosing={by === "choose" || (by !== "list" && !recipes.length)} />);
});
app.post("/shopping/add", async (c) => {
  const form = await c.req.formData();
  const [id, asked] = [String(form.get("id")), String(form.get("size") ?? "")];
  const size = Object.hasOwn(SIZES, asked) ? asked : "";
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO shopping (recipe_id, size, variant) SELECT id, ?2, ?3 FROM recipes WHERE id = ?1 ON CONFLICT DO UPDATE SET size = excluded.size, variant = excluded.variant")
      .bind(id, size, String(form.get("variant") ?? "").slice(0, 64)),
    ...(form.has("remember") ? [saveLastSize(c.env.DB, size)] : []),
  ]);
  return form.has("back") ? backTo(c, form, id, "listed") : c.redirect("/shopping", 303);
});
app.post("/shopping/remove", async (c) => {
  await c.env.DB.batch([c.env.DB.prepare("DELETE FROM shopping WHERE recipe_id = ?").bind(String((await c.req.formData()).get("id"))), dropListChanges(c.env.DB)]);
  return c.redirect("/shopping", 303);
});
app.post("/shopping/choose", async (c) => {
  const form = await c.req.formData();
  const picks = JSON.stringify(form.getAll("pick").map((id) => {
    const size = String(form.get(`size_${id}`) ?? "");
    return { id: String(id), size: Object.hasOwn(SIZES, size) ? size : "" };
  }));
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM shopping WHERE recipe_id NOT IN (SELECT value->>'id' FROM json_each(?))").bind(picks),
    c.env.DB.prepare("INSERT INTO shopping (recipe_id, size) SELECT recipes.id, value->>'size' FROM json_each(?) JOIN recipes ON recipes.id = value->>'id' WHERE true ON CONFLICT DO UPDATE SET size = excluded.size").bind(picks),
    dropListChanges(c.env.DB),
  ]);
  return c.redirect("/shopping", 303);
});

// ---------- Import ----------

const addTab = (by?: string) => (isAddTab(by) ? by : "");
app.get("/add", (c) => c.html(<AddPage origin={new URL(c.req.url).origin} by={addTab({ orders: "bookmark", nothing: "manual" }[c.req.query("from") ?? ""] ?? c.req.query("by"))}
  error={{ nothing: "There was no recipe to add on that page.", orders: "No upcoming orders were found on that page. If it was still loading, try again in a moment." }[c.req.query("from") ?? ""]} />));

app.post("/add", async (c) => {
  const { origin, hostname } = new URL(c.req.url);
  const address = String((await c.req.formData()).get("url") ?? "").trim();
  const page = await fetchPage(address, hostname);
  if ("error" in page) return c.html(<AddPage origin={origin} address={address} error={page.error} />, 422);
  const blocks = ldJsonFromHtml(page.html);
  const recipe = importRecipe(blocks, page.url);
  if (!recipe) return c.html(<AddPage origin={origin} address={address} error="That page has no recipe data to import. You can add it manually instead." />, 422);
  const existing = await bySource(c, recipe.source_url);
  if (existing) return c.html(<ConfirmPage groups={[{ found: [{ pick: "0-0", recipe, existing }] }]} newer={Boolean(newer(existing, recipe))} photos={findMissing([{ ...recipe, variants: [], variant: "" }], await loadSaved(c.env.DB)).length} gone={[]} changes={[]} missing={[]} page={JSON.stringify({ url: page.url, blocks })} zone={timeZone(c)} />);
  return addAndShow(c, recipe);
});

// Pasted text is only read here. The form it opens is what saves it.
app.post("/add/text", async (c) => {
  const text = String((await c.req.formData()).get("text") ?? "");
  // An email from Blue Apron about a changed ingredient belongs to a recipe that's already here.
  const changed = await saveChanges(c.env.DB, text, localDate(now(), timeZone(c)));
  if (changed === "unknown recipe") return c.html(<MessagePage title="Recipe not found" text="That email is about a Blue Apron recipe that isn’t saved here. Add the recipe, then paste the email again." />, 422);
  if (changed) return c.redirect(`/r/${changed.id}?from=swapped`, 303);
  return showDraft(c, text);
});

async function showDraft(c: Context<App>, text: string, photo?: PhotoRead) {
  const draft = recipeFromText(text);
  const { results } = await c.env.DB.prepare("SELECT id, title, source_url, created_at FROM recipes ORDER BY created_at DESC").all<Same & { source_url: string }>();
  const same = results.filter((r) => (sameText(r.title) && sameText(r.title) === sameText(draft.title)) || (draft.source_url && r.source_url === draft.source_url)).slice(0, 5);
  return c.html(<EditPage draft={draft} same={same} text={text} photo={photo} zone={timeZone(c)} />);
}

app.post("/add/photo", async (c) => {
  const files = (await c.req.formData()).getAll("pages").filter((f): f is File => typeof f !== "string" && (f as File).size > 0);
  const read = await readPhotos(c.env.AI, files);
  if ("error" in read) return c.html(<AddPage origin={new URL(c.req.url).origin} by="photo" error={read.error} />, 422);
  return showDraft(c, read.text, { ...read, found: await findPictures(c.env.AI, read.pages, recipeFromText(read.text).steps) });
});

// What the Save Recipe bookmark read from pages open in your own browser (src/bookmark.ts).
// First it's shown for you to confirm, then the same data is sent again to be saved.
function readBookmark(data: string) {
  const recipes: Offered[] = [];
  let sent: any = {};
  try {
    sent = JSON.parse(data);
    for (const page of (sent.pages ?? [sent]).slice(0, 60)) { // The first bookmarks sent one bare page.
      const recipe = importRecipe([page.blocks].flat().map(String), String(page.url), String(page.servings ?? ""));
      if (recipe?.source_url && !recipes.some((r) => r.source_url === recipe.source_url)) recipes.push(withVariants({ ...recipe, nutrition: { ...recipe.nutrition, ...readNutrition(page.nutrition) } }, page.variants, page.variant));
    }
  } catch {}
  return { recipes, order: readOrder(sent, cleanSourceUrl), missing: [sent?.missing ?? []].flat().map(String) };
}

app.post("/add/:step{preview|page}", async (c) => {
  const form = await c.req.formData();
  const page = String(form.get("page"));
  const { recipes, order, missing } = readBookmark(page);
  if (!recipes.length) return c.html(<AddPage origin={new URL(c.req.url).origin} by="manual" error="That page has no recipe data to import. You can add it manually instead." />, 422);

  const zone = timeZone(c);
  const saved = await loadSaved(c.env.DB);
  const gone = order ? findGone(order, saved, localDate(now(), zone)) : [];
  const changes = order ? findVariantChanges(recipes, saved) : [];
  // Without an order, everything is one group with no delivery.
  const groups = (order?.deliveries ?? [{ cycle: "", date: undefined, items: recipes.map((r) => r.source_url) }]).map((d, g) => ({
    ...d,
    found: recipes.flatMap((recipe, i) => {
      if (!d.items.includes(recipe.source_url)) return [];
      const rows = saved.filter((s) => s.source_url === recipe.source_url);
      return [{ pick: `${g}-${i}`, cycle: d.cycle, recipe, existing: rows[0], done: Boolean(d.cycle) && rows.some((s) => s.cycle === d.cycle) }];
    }),
  }));
  const existing = !order && recipes.length === 1 ? await bySource(c, recipes[0].source_url) : null;
  const latest = existing && newer(existing, recipes[0]);
  if (c.req.param("step") === "preview") return c.html(<ConfirmPage groups={groups} newer={Boolean(latest)} photos={findMissing(recipes, saved).length} gone={gone} changes={changes} missing={missing} page={page} zone={zone} />);

  const picks = form.getAll("pick");
  const picked = groups.flatMap((g) => g.found).filter((f) => picks.includes(f.pick));
  if (order) {
    const drops = form.getAll("drop");
    const r = await saveOrder(c.env.DB, order, picked, gone.filter((g) => drops.includes(g.key)), saved, now(), changes);
    await saveMissing(c.env.DB, findMissing(recipes, await loadSaved(c.env.DB)));
    await retryMail(c.env.DB, localDate(now(), zone));
    // Orders are mostly for the weeks ahead, so show those too.
    return c.redirect(`/?source=blueapron&show=upcoming&added=${r.added}&placed=${r.moved}&removed=${r.removed}`, 303);
  }
  await saveMissing(c.env.DB, findMissing(recipes, saved));
  if (existing && form.has("photos")) return c.redirect(`/r/${existing.id}?from=photos`, 303);
  if (!picked.length) return c.html(<MessagePage title="Nothing added" text="No recipes were ticked." />);
  if (latest && form.has("update")) {
    const { id } = await addRecipe(c, recipes[0]);
    await update(c, id, latest);
    return c.redirect(`/r/${id}?from=refreshed`, 303);
  }
  if (recipes.length === 1) return addAndShow(c, picked[0].recipe);
  let again = 0;
  for (const f of picked) if ((await addRecipe(c, f.recipe)).again) again++;
  return c.redirect(`/?source=blueapron&added=${picked.length - again}&again=${again}`, 303);
});

// ---------- Devices ----------

app.get("/devices", async (c) => {
  const [sessions, address, mail] = await c.env.DB.batch<any>([
    c.env.DB.prepare("SELECT * FROM sessions ORDER BY last_seen_at DESC"),
    c.env.DB.prepare("SELECT value FROM settings WHERE key = 'mail_address'"),
    c.env.DB.prepare("SELECT * FROM mail ORDER BY id DESC"),
  ]);
  const [by, mailTo] = [c.req.query("by") ?? "", address.results[0]?.value ?? ""];
  return c.html(<DevicesPage by={["backup", "timers"].includes(by) || (by === "mail" && mailTo) ? by : ""} sessions={sessions.results as Session[]} address={mailTo} mail={mail.results as Mail[]} current={c.get("session")} zone={timeZone(c)} />);
});
app.post("/devices/sign-out", async (c) => {
  const id = String((await c.req.formData()).get("id"));
  await endSession(c, id);
  return id === c.get("session")
    ? c.html(<MessagePage title="Signed out" text="This device is signed out." />)
    : c.redirect("/devices", 303);
});

app.get("/backup", async (c) => {
  const [recipes, deliveries, versions, swaps, cooked, changes] = await c.env.DB.batch<any>([
    c.env.DB.prepare("SELECT * FROM recipes ORDER BY created_at"),
    c.env.DB.prepare("SELECT * FROM deliveries ORDER BY date"),
    c.env.DB.prepare("SELECT * FROM versions ORDER BY id"),
    c.env.DB.prepare("SELECT * FROM swaps ORDER BY id"),
    c.env.DB.prepare("SELECT * FROM changes ORDER BY recipe_id, line"),
    c.env.DB.prepare("SELECT * FROM cooked ORDER BY id"),
  ]);
  c.header("Content-Disposition", `attachment; filename="recipes-${localDate(now(), timeZone(c))}.json"`);
  return c.body(JSON.stringify({ recipes: recipes.results.map(fromRow), deliveries: deliveries.results, swaps: swaps.results, changes: changes.results, cooked: cooked.results, versions: versions.results.map((v: { data: string }) => ({ ...v, data: JSON.parse(v.data) })) }, null, 2), 200, { "Content-Type": "application/json" });
});

app.notFound((c) => c.html(<MessagePage title="Not found" text="There’s nothing at this address." />, 404));
app.onError((e, c) => {
  console.error(e);
  return c.html(<MessagePage title="Something went wrong" text="Try again. If it keeps happening, the Worker’s logs have the details." />, 500);
});

export default { fetch: app.fetch, email: receive } satisfies ExportedHandler<Env>;

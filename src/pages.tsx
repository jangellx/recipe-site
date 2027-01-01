import { LOSE_IT } from "./loseit.ts";
import { butterIn, butterPieces, markButter, markButterStep, withButter } from "./butter.ts";
import { blocks, inline, withoutMarkdown } from "./markdown.ts";
import { nutritionList } from "./nutrition.ts";
import { MOST_PAGES, type Picture } from "./read-photo.ts";
import { isUpload } from "./uploads.ts";
import { amountPieces, namePieces, plainAmounts, withAmounts } from "./amounts.ts";
import type { Child } from "hono/jsx";
import { raw } from "hono/html";
import { bookmark } from "./bookmark";
import { scaleRecipe, SIZES } from "./scale";
import { given, markIngredient, withoutOthers } from "./convert";
import { chooseUnits, UNITS, unitsMatter } from "./units";
import type { Gone, VariantChange } from "./deliveries";
import { withChanges, type LineChange } from "./changes.ts";
import { applySwaps, mark, onlyNew, pieces, spokenIngredient, type Swap } from "./swaps";
import type { Offered } from "./variants";
import type { Item, ListLine } from "./shopping";
import { byAisle } from "./aisles";
import { MealPicture } from "./meal-picture";
import { SETTINGS, type Settings } from "./settings.ts";
import { forOven, ovenPieces, usesOven } from "./convection";
import { countTimes, timerNames } from "./timer-names.ts";
import { timePieces } from "./times.ts";
import { byWeek } from "./weeks";
import { splitList, type SplitPiece } from "./split";
import { TYPES, jobs, stepsToText, toJsonLd, toSlides, type Recipe, type Step } from "./recipe";

export type Saved = Offered & { id: string; created_at: number; last_used_at: number | null; use_count: number; favorite: number; add_count: number; notes: string; loseit: string; butter: string };
export type Card = Pick<Saved, "id" | "title" | "source_url" | "image" | "type" | "total_minutes" | "created_at" | "favorite" | "add_count"> & { calories?: number | null; cooked: number; delivery?: string | null; cycle?: string | null; done?: number | null; score?: number };
export type Session = { id: string; device: string; created_at: number; last_seen_at: number };

export const SORTS: Record<string, { label: string; sql: string }> = {
  added: { label: "Newest first", sql: "created_at DESC, title COLLATE NOCASE" },
  type: { label: "By type", sql: "created_at DESC, title COLLATE NOCASE" },
  week: { label: "By week", sql: "created_at DESC, title COLLATE NOCASE" },
  oldest: { label: "Oldest first", sql: "created_at" },
  recent: { label: "Recently used", sql: "last_used_at IS NULL, last_used_at DESC, created_at DESC" },
  used: { label: "Most used", sql: "use_count DESC, title COLLATE NOCASE" },
  title: { label: "A to Z", sql: "title COLLATE NOCASE" },
};

const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ""}`);
const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** `cooking` leaves out the site's header, to give a small screen to the steps. */
function Layout({ title, head, cooking, children }: { title: string; head?: Child; cooking?: boolean; children?: Child }) {
  return (
    <>
      {raw("<!doctype html>")}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta name="color-scheme" content="light dark" />
          <title>{title}</title>
          <link rel="icon" href="/icon.svg" type="image/svg+xml" />
          <link rel="stylesheet" href="/style.css" />
          <script src="/app.js" defer></script>
          {head}
        </head>
        <body class={cooking ? "cooking" : undefined}>
          {!cooking && <header>
            <a class="brand" href="/">Recipes</a>
            <nav>
              <a href="/shopping">Shopping</a><a href="/settings">Settings</a>
              <a class="button" href="/add">Add recipe</a>
            </nav>
          </header>}
          <main>{children}</main>
        </body>
      </html>
    </>
  );
}

export const MessagePage = ({ title, text }: { title: string; text: string }) => (
  <Layout title={title}>
    <h1>{title}</h1>
    <p>{text}</p>
    <p><a href="/">Go to your recipes</a></p>
  </Layout>
);

/** The date in your time zone: Workers themselves run on UTC, which would show evenings as tomorrow. */
const Day = ({ time, zone }: { time: number; zone: string }) => {
  const date = new Date(time * 1000);
  return <time datetime={date.toISOString()}>{date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: zone })}</time>;
};

const Added = ({ recipe: r, zone }: { recipe: Pick<Card, "created_at" | "add_count" | "delivery">; zone: string }) => (
  <>{r.delivery ? `Delivery ${deliveryDay(r.delivery)}` : <>Added <Day time={r.created_at} zone={zone} /></>}{r.add_count > 1 && ` (${r.add_count} times)`}</>
);

/** Copies the name, for pasting into other apps. Blue Apron's recipes say so, to tell them from others with the same name. */
const copiedName = (r: Pick<Saved, "title" | "source_url">) => `${r.source_url.startsWith("https://www.blueapron.com/") ? "Blue Apron " : ""}${r.title}`;
const CopyName = ({ recipe: r }: { recipe: Pick<Saved, "title" | "source_url"> }) => (
  <button type="button" class="copy-name" data-copy={copiedName(r)} aria-label={`Copy the name ${r.title}`} title="Copy name">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path class="sheets" d="M9 8.5h9.5a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1zM4.5 15.5V4a1 1 0 0 1 1-1H15" /><path class="tick" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
  </button>
);

// public/app.js sends this without leaving the page.
const Favorite = ({ recipe: r }: { recipe: Pick<Saved, "id" | "title" | "favorite"> }) => (
  <form method="post" action={`/r/${r.id}/favorite`} class="favorite">
    <input type="hidden" name="on" value={r.favorite ? "0" : "1"} />
    <button aria-pressed={r.favorite ? "true" : "false"} aria-label={`Favorite ${r.title}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5S3.5 15.4 3.5 9.2A4.7 4.7 0 0 1 12 6.5a4.7 4.7 0 0 1 8.5 2.7c0 6.2-8.5 11.3-8.5 11.3z" /></svg>
    </button>
  </form>
);

const times = (n: number) => `Cooked ${n === 1 ? "once" : `${n} times`}`;

/** What a card or a row of a list says about a recipe. */
const About = ({ recipe: r, zone }: { recipe: Card; zone: string }) => (
  <>
    {r.image ? <img src={r.image} alt="" loading="lazy" /> : <span class="no-photo"><MealPicture type={r.type} /></span>}
    <span class="about">
      <strong>{r.title}</strong>
      <small>{[r.type, r.total_minutes && duration(r.total_minutes), r.calories && `${r.calories} cal`].filter(Boolean).join(", ")}</small>
      <small><Added recipe={r} zone={zone} /></small>
      {r.cooked > 0 && <small>{times(r.cooked)}</small>}
    </span>
  </>
);

/** The stylesheet makes these rows or cards, going by the nearest `data-view`. */
const Cards = ({ recipes, zone, row }: { recipes: Card[]; zone: string; row?: boolean }) => (
  <ul class={row ? "cards row-of-cards" : "cards"}>
    {recipes.map((r) => (
      <li>
        <a href={`/r/${r.id}`}><About recipe={r} zone={zone} /></a>
        <CopyName recipe={r} />
        <Favorite recipe={r} />
        {r.done != null && (
          <form method="post" action={`/r/${r.id}/cooked`} class="cook">
            <input type="hidden" name="cycle" value={r.cycle ?? ""} />
            {r.done ? <button class="plain" name="undo" value="1" aria-label={`${r.title} isn’t cooked`}>Not cooked</button> : <button class="plain" aria-label={`Mark ${r.title} cooked`}>Mark cooked</button>}
          </form>
        )}
      </li>
    ))}
  </ul>
);

export type ViewPage = "library" | "shopping";
/** Switches a page between cards and a list. public/app.js does it without leaving the page. */
const ViewSwitch = ({ page, list }: { page: ViewPage; list: boolean }) => (
  <form method="post" action="/view" class="view" role="group" aria-label="Show recipes as">
    <input type="hidden" name="page" value={page} />
    <button name="list" value="0" aria-pressed={list ? "false" : "true"} aria-label="Grid" title="Grid"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z" /></svg></button>
    <button name="list" value="1" aria-pressed={list ? "true" : "false"} aria-label="List" title="List"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h.01M4 12h.01M4 18h.01M8.5 6H20M8.5 12H20M8.5 18H20" /></svg></button>
  </form>
);

/** One page's tabs. Each is a page of its own, so they work without JavaScript. */
const Tabs = ({ label, path, tabs, by }: { label: string; path: string; tabs: Record<string, string>; by: string }) => (
  <nav class="tabs" aria-label={label}>
    {Object.entries(tabs).map(([key, name]) => <a href={key ? `${path}?by=${key}` : path} aria-current={key === by ? "page" : undefined}>{name}</a>)}
  </nav>
);

/** A week's recipes, with the Blue Apron ones you've cooked put away below. `open` shows those too. */
const Week = ({ recipes, zone, open }: { recipes: Card[]; zone: string; open: boolean }) => {
  const [left, done] = [recipes.filter((r) => !r.done), recipes.filter((r) => r.done)];
  return (
    <>
      {left.length > 0 ? <Cards recipes={left} zone={zone} row /> : <p>You cooked everything.</p>}
      {done.length > 0 && <details class="cooked" open={open}><summary>Cooked ({done.length})</summary><Cards recipes={done} zone={zone} row /></details>}
    </>
  );
};

/** An email that came in and hasn't been dismissed. `title` is its recipe's. */
export type News = Mail & { title: string | null; changes: { original: string; replacement: string }[] };

const MailNews = ({ mail: m }: { mail: News }) => (
  <div class="notice news" role="status">
    <p>
      {m.title ? <>Blue Apron changed <a href={`/r/${m.result}`}>{m.title}</a>{m.changes.length > 0 && `: ${m.changes.map((s) => `${s.replacement} in place of ${s.original}`).join(", ")}`}.</>
        : m.result === "waiting" ? <>Blue Apron changed an ingredient in a recipe you haven’t saved: <a href="/devices?by=mail">{m.subject || "No subject"}</a>. The change is made when you add the recipe.</>
        : <>An email came in, but no ingredient change was found in it: <a href="/devices?by=mail">{m.subject || "No subject"}</a>.</>}
    </p>
    <form method="post" action="/mail/seen"><input type="hidden" name="id" value={m.id} /><button class="plain">Dismiss</button></form>
  </div>
);

export function LibraryPage(p: {
  q: string; type: string; sort: string; favorites: boolean; quick: boolean; terms: number; blueApron: boolean; hasBlueApron: boolean; show: string; zone: string; notice?: string; news: News[]; types: { type: string; count: number }[]; list: boolean; recipes: Card[]; recent: Card[]; used: Card[];
}) {
  const now = { q: p.q, type: p.type, source: p.blueApron ? "blueapron" : "", favorites: p.favorites ? "1" : "", quick: p.quick ? "1" : "", sort: p.sort, show: "" };
  const link = (change: Partial<typeof now>) => {
    const params = new URLSearchParams(Object.entries({ ...now, ...change }).filter(([, v]) => v));
    return params.size ? `/?${params}` : "/";
  };
  if (!p.types.length) {
    return (
      <Layout title="Recipes">
        <h1>No recipes yet</h1>
        <p>Paste a link to one you like, or type in your own.</p>
        <p><a class="button" href="/add">Add your first recipe</a></p>
      </Layout>
    );
  }
  const sort = p.sort || (p.blueApron ? "week" : p.type ? "added" : "type");
  const weeks = sort === "week" ? byWeek(p.recipes, p.zone, Date.now() / 1000) : [];
  // The Blue Apron tab opens on this week. A search or the favorites filter looks through every week.
  const focused = sort === "week" && p.blueApron && !p.q && !p.favorites && !p.quick && weeks.length > 0;
  const visible = focused ? weeks.filter((w) => w.when === "now" || w.when === p.show) : weeks;
  const shown = TYPES.filter((t) => p.types.some((x) => x.type === t && x.count > 0));
  return (
    <Layout title="Recipes">
      {p.notice && <p class="notice" role="status">{p.notice}</p>}
      {p.news.map((m) => <MailNews mail={m} />)}
      {p.news.length > 1 && <form method="post" action="/mail/seen" class="dismiss-all"><input type="hidden" name="id" value={p.news[0].id} /><button class="plain" name="all" value="1">Dismiss all</button></form>}
      <div class="finder">
      <form class="search" action="/" role="search">
        <input type="search" name="q" value={p.q} placeholder="Name, or ingredients: chicken, lemon" aria-label="Search recipes" />
        {p.type && <input type="hidden" name="type" value={p.type} />}
        {p.blueApron && <input type="hidden" name="source" value="blueapron" />}
        {p.favorites && <input type="hidden" name="favorites" value="1" />}
        {p.quick && <input type="hidden" name="quick" value="1" />}
        <select name="sort" aria-label="Sort by" data-submit>
          {Object.entries(SORTS).map(([key, s]) => <option value={key} selected={key === sort}>{s.label}</option>)}
        </select>
        <button>Search</button>
      </form>
      {/* Tapping a filter that's on turns it off. */}
      <div class="bar">
      <nav class="types filters scroller" aria-label="Filters">
        <a href={link({ type: "", source: "", favorites: "", quick: "" })} aria-current={p.type || p.blueApron || p.favorites || p.quick ? undefined : "true"}>All</a>
        <span>
          <a href={link({ favorites: p.favorites ? "" : "1" })} aria-current={p.favorites ? "true" : undefined}>♥ Favorites</a>
          {p.hasBlueApron && <a href={link({ type: "", source: p.blueApron ? "" : "blueapron" })} aria-current={p.blueApron ? "true" : undefined}>Blue Apron</a>}
        </span>
        <span><a href={link({ quick: p.quick ? "" : "1" })} aria-current={p.quick ? "true" : undefined}>30 min or less</a></span>
        <span>{shown.map((t) => <a href={link({ type: p.type === t ? "" : t, source: "" })} aria-current={p.type === t ? "true" : undefined}>{t}</a>)}</span>
      </nav>
      <ViewSwitch page="library" list={p.list} />
      </div>
      </div>
      <div data-view={p.list ? "list" : "grid"}>
      {p.recent.length > 0 && <section class="strip"><h2>Recent</h2><Cards recipes={p.recent} zone={p.zone} /></section>}
      {p.used.length > 0 && <section class="strip"><h2>Most used</h2><Cards recipes={p.used} zone={p.zone} /></section>}
      <section>
        <h2>{[p.favorites && "Favorites", p.quick && "30 min or less", p.blueApron && "Blue Apron", p.type].filter(Boolean).join(": ") || (p.q ? "Results" : "All recipes")}</h2>
        {focused && !weeks.some((w) => w.when === "now") && <p>No Blue Apron recipes this week.</p>}
        {p.recipes.length && p.terms > 1
          ? Array.from({ length: p.terms }, (_, i) => p.terms - i).map((n) => ({ n, items: p.recipes.filter((r) => r.score === n) })).filter((g) => g.items.length)
            .map((g) => <><h3 class="week">{g.n === p.terms ? `Has all ${p.terms}` : `Has ${g.n} of ${p.terms}`}</h3><Cards recipes={g.items} zone={p.zone} /></>)
          : p.recipes.length && sort === "week"
          ? visible.map((w) => <><h3 class="week">{w.label}</h3><Week recipes={w.items} zone={p.zone} open={!focused} /></>)
          : p.recipes.length && sort === "type" && !p.type
          ? TYPES.map((t) => ({ t, items: p.recipes.filter((r) => r.type === t) })).filter((g) => g.items.length)
            .map((g) => <><h3 class="week">{g.t}</h3><Cards recipes={g.items} zone={p.zone} /></>)
          : p.recipes.length ? <Cards recipes={p.recipes} zone={p.zone} /> : <p>{p.favorites && !p.q ? "No favorites here yet. Tap the heart on a recipe to keep it." : p.q || p.type || p.quick || p.blueApron ? "No recipes match." : "Blue Apron recipes are in their own tab. Tap the heart on one to list it here too."} {(p.q || p.type || p.quick || p.favorites || p.blueApron) && <a href="/">Show all</a>}</p>}
        {focused && (
          <p class="actions">
            {([["upcoming", "upcoming weeks"], ["older", "older recipes"]] as const).filter(([key]) => weeks.some((w) => w.when === key)).map(([key, label]) => (
              <a class="button plain" href={link({ show: p.show === key ? "" : key })}>{p.show === key ? `Hide ${label}` : label[0].toUpperCase() + label.slice(1)}</a>
            ))}
          </p>
        )}
      </section>
      </div>
    </Layout>
  );
}

const NOTICES: Record<string, string> = {
  photo: "Photo added. To crop it, choose Edit.",
  changed: "Changed. The recipe itself is as it was.",
  "change-saved": "Saved to the recipe. The old one is kept as an earlier version.",
  "change-undone": "Back to what the recipe says.",
  added: "Recipe added. Check the type and steps, and edit anything that’s off.",
  again: "You already had this recipe, so it wasn’t added twice. Its date is now today, and any changes you’ve made are kept.",
  saved: "Changes saved.",
  noted: "Note saved.",
  versioned: "New version saved. The earlier one is kept, and you can flip back to it above.",
  restored: "This is the current version again. The one it replaced is kept as an earlier version.",
  refreshed: "Updated from the website. The one you had is kept, and you can flip back to it above.",
  photos: "Added what was missing. Nothing else changed.",
  current: "Nothing to update: the website has the same recipe.",
  listed: "Added to your shopping list.",
  swapped: "Ingredient change saved. The original is crossed out.",
  cooked: "Counted as cooked.",
  uncooked: "Not counted any more.",
  unswapped: "The original ingredient is back.",
};

const changeText = (s: Swap) => `${s.replacement[0].toUpperCase()}${s.replacement.slice(1)} in place of ${s.original}.`;

/** An earlier version of a recipe: `id` is empty for the current one. Oldest first. */
export type Version = { id: string; replaced_at: number | null };

/** What Blue Apron replaced is crossed out, with the new one after it. Added amounts stand out. */
const Swapped = ({ text, timers }: { text: string; timers?: boolean }) => (
  <>{pieces(text).map((p) => (typeof p === "string" ? <Measured text={p} timers={timers} /> : <><del>{plainAmounts(p.original)}</del> <ins><Measured text={p.now} /></ins></>))}</>
);
/** Amounts that can be tapped to measure the other way, which public/app.js does. */
const Measured = ({ text, timers }: { text: string; timers?: boolean }) => (
  <>{amountPieces(text).map((a) => {
    if (typeof a === "string") return <Buttered text={a} timers={timers} />;
    const said = a.other ? <span data-other={a.other}>{a.amount}</span> : a.amount;
    return a.added ? <b class="amount">{said}</b> : said;
  })}</>
);
/** Butter that can be tapped to switch between salted and unsalted. The button sends SwitchButter's form. */
const Buttered = ({ text, timers }: { text: string; timers?: boolean }) => (
  <>{butterPieces(text).map((p) => (typeof p !== "string" ? <button form="butter" class="switch" title="Salted or unsalted">{p.butter}</button> : <Heated text={p} timers={timers} />))}</>
);
/** Oven temperatures that can be tapped to switch between a regular and a convection oven. The button sends the form with the ID oven. */
const Heated = ({ text, timers }: { text: string; timers?: boolean }) => (
  <>{ovenPieces(text).map((p) => (typeof p !== "string" ? <button form="oven" class="switch" title="Regular or convection oven">{p.heat}</button> : timers ? <Timed text={p} /> : p))}</>
);
/** `now` is the butter that's showing, if it can be switched, and `other` is what to save to switch it. */
type Butter = { now: string; other: string; note: string };
const SwitchButter = ({ id, butter, back }: { id: string; butter: Butter; back: string }) => (butter.now ? (
  <form id="butter" method="post" action={`/r/${id}/butter`} data-switch>
    <input type="hidden" name="using" value={butter.other} /><input type="hidden" name="back" value={back} />
    {butter.note && <p class="tip" role="status">{butter.note}</p>}
  </form>
) : null);
/** Times as buttons that start a timer, which public/cook.js does. */
const Timed = ({ text }: { text: string }) => (
  <>{timePieces(text).map((t) => (typeof t === "string" ? t : <button type="button" class="time" data-seconds={String(t.seconds)} aria-label={`Start a timer: ${t.text}`}>{t.text}</button>))}</>
);
/** The same, with a step's ingredients in bold. */
const Changed = ({ text, timers }: { text: string; timers?: boolean }) => (
  <>{namePieces(text).map((p) => (typeof p === "string" ? <Swapped text={p} timers={timers} /> : <b class="ingredient"><Swapped text={p.name} /></b>))}</>
);

/** The recipe in the size and units asked for, with your own changes, the butter you're using and what Blue Apron replaced. */
function asShown(saved: Saved, changes: LineChange[], swaps: Swap[], convection: boolean, size: string, units: string) {
  const { recipe: changed, lines } = withChanges(saved, changes);
  const { recipe, now: using, salt, note } = withButter(changed, saved.butter, size);
  const calls = butterIn(changed.ingredients)?.calls;
  const butter = { now: using ?? "", other: using !== calls ? "" : using === "salted" ? "unsalted" : "salted", note };
  const before = scaleRecipe(saved, size).ingredients.map((i) => chooseUnits(i, units));
  const scaled = scaleRecipe(recipe, size);
  const amounts = withAmounts(recipe, size, units, applySwaps(recipe, swaps).ingredients.map(onlyNew));
  const r = applySwaps({ ...scaled, ingredients: scaled.ingredients.map((i) => chooseUnits(i, units)), steps: forOven(amounts, convection) }, swaps);
  const ingredients = r.ingredients.map((i, n) => {
    const now = markIngredient(i, n < scaled.ingredients.length ? given(scaled.ingredients[n], units) : "");
    const shown = n === salt || (lines[n] && lines[n].now !== lines[n].was) ? mark(before[n], onlyNew(now)) : now;
    return using ? markButter(shown) : shown;
  });
  const steps = using ? r.steps.map((s) => ({ ...s, text: markButterStep(s.text, note && using ? using : "") })) : r.steps;
  return { scaled, lines, butter, r: { ...r, ingredients, steps } };
}

const Check = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
const Pencil = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 20 1-4.5L16.5 4a1.8 1.8 0 0 1 2.6 0l.9.9a1.8 1.8 0 0 1 0 2.6L8.5 19Z M14.5 6 18 9.5" /></svg>;

/** Changes one ingredient where it stands. The shopping list gives one for each recipe the item is in, and `list` keeps it there. */
const Change = ({ lines, list, back }: { lines: ListLine[]; list?: boolean; back?: string }) => (
  <details class="change">
    <summary aria-label={`Change ${lines[0].now}`} title="Change"><Pencil /></summary>
    {lines.map((l) => (
      <form method="post" action={`/r/${l.id}/change`}>
        <input type="hidden" name="line" value={String(l.line)} /><input type="hidden" name="was" value={l.was} /><input type="hidden" name="variant" value={l.variant} />
        {list ? <input type="hidden" name="list" value="1" /> : <input type="hidden" name="back" value={back} />}
        {lines.length > 1 && <small>{l.title}</small>}
        {/* The check comes first of the buttons, so that Return uses it. */}
        <p class="now">
          <input name="now" value={l.now} aria-label={l.title && lines.length > 1 ? `Ingredient in ${l.title}` : "Ingredient"} maxlength={300} required autocomplete="off" />
          <button name="how" value="mark" aria-label={list ? "Change on this list" : "Change"} title={list ? "Change on this list" : "Change"}><Check /></button>
        </p>
        {l.sized && <p class="tip">Write the amount for the recipe’s original size.</p>}
        {(l.own || l.changed) && <p class="actions">
          {l.own && <button class="plain" name="how" value="save">Update Recipe</button>}
          {l.changed && <button class="undo" name="how" value="undo" formnovalidate>Undo</button>}
        </p>}
      </form>
    ))}
    <p class="tip">{list ? "The checkmark changes it only on this list." : "The checkmark shows the new one next to the old."}{lines.some((l) => l.own) && " Update Recipe replaces it in the recipe, and keeps the old one as an earlier version."}</p>
  </details>
);

/** Two circles checked and one still to do, like a list in Reminders. */
const ListIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle class="full" cx="4.6" cy="4.4" r="3.6" /><path class="tick" d="m3 4.6 1.2 1.2 2-2.5" /><path d="M12 4.4h10" />
    <circle class="full" cx="4.6" cy="12" r="3.6" /><path class="tick" d="m3 12.2 1.2 1.2 2-2.5" /><path d="M12 12h10" />
    <circle cx="4.6" cy="19.6" r="2.9" /><path d="M12 19.6h10" />
  </svg>
);

const PotIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4.5 11h15v5.5a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3ZM2 11h20M9 7.5C8 6.2 10 5.3 9 4M15 7.5c-1-1.3 1-2.2 0-3.5" />
  </svg>
);
/** The step with its photo above it, and beside it. The button shows the one it changes to. */
const PhotoPlace = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path class="to-top" d="M5.5 4h13A1.5 1.5 0 0 1 20 5.5v6a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 11.5v-6A1.5 1.5 0 0 1 5.5 4ZM4 16.8h16M4 20.5h10" />
    <path class="to-side" d="M14.5 6h5A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 14.5 6ZM3 8h6M3 12h6M3 16h4" />
  </svg>
);
/** Text that lists ingredients, in pieces, so that public/app.js can show each on a line of its own when it's tapped. */
const Listed = ({ pieces, timers }: { pieces: SplitPiece[]; timers?: boolean }) => (
  <>{pieces.map((p) => (typeof p === "string" ? <Changed text={p} timers={timers} />
    : "part" in p ? <span class="part"><Changed text={p.part} timers={timers} /></span>
    : <span class="joiner"><Changed text={p.joiner} /></span>))}</>
);
/** A step's text. One that holds several jobs has a bullet for each, so your place is easy to find again. */
const Jobs = ({ text, timers }: { text: string; timers?: boolean }) => {
  const each = jobs(text).map(splitList);
  const splits = (pieces: SplitPiece[]) => (pieces.length > 1 ? "splits" : undefined);
  if (each.length > 1) return <ul class="jobs">{each.map((j) => <li class={splits(j)}><Listed pieces={j} timers={timers} /></li>)}</ul>;
  const whole = splitList(text);
  return <p class={splits(whole)}><Listed pieces={whole} timers={timers} /></p>;
};

const Plus = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
const Cross = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>;

/**
 * One step at a time, on any device. It opens on the photo, as HomeView's own view does. HomeView's own cooking view leaves out photos and bold. It has no JSON-LD, so
 * that view isn't offered here. `back` is the recipe's page. Swiping is scrolling; the rest is public/cook.js.
 */
export function CookPage({ recipe, changes, swaps, convection, size, units, back, cooked }: { recipe: Saved; changes: LineChange[]; swaps: Swap[]; convection: boolean; size: string; units: string; back: string; cooked: boolean }) {
  const here = back.replace(`/r/${recipe.id}`, `/r/${recipe.id}/cook`);
  const { r, butter } = asShown(recipe, changes, swaps, convection, size, units);
  const slides = r.steps.flatMap((s, n) => {
    const name = s.title || `Step ${n + 1}`;
    const names = timerNames(s, r.title);
    return toSlides([{ ...s, title: name }]).map((slide) => ({ ...slide, name, timers: names.splice(0, countTimes(slide.text)) }));
  });
  return (
    <Layout title={r.title} cooking head={<><link rel="stylesheet" href="/cook.css" /><script type="module" src="/cook.js"></script></>}>
      <div class="slides" role="group" aria-label="Steps" data-cook={`/r/${r.id}/cooked`} data-minutes={r.total_minutes ? String(r.total_minutes) : undefined}>
        <section class="slide cover" aria-label={r.title}>
          {r.image ? <img src={r.image} alt="" /> : <MealPicture type={r.type} />}
          <div class="cover-top">
            <a class="button round" href={back} aria-label="Close" title="Close" data-leave><Cross /></a>
            <a class="button" href="/cook" data-another><Plus />Another Recipe</a>
            <button type="button" data-full>Full screen</button>
          </div>
          <div class="cover-text">
            <h1>{r.title}</h1>
            <p>{[r.total_minutes && duration(r.total_minutes), r.servings, size && SIZES[size].label].filter(Boolean).join(" · ")}</p>
            <div class="cover-buttons">
              <button type="button" popovertarget="ingredients"><ListIcon />Ingredients</button>
              <a class="button" href="#first" data-go="1"><PotIcon />Start Cooking</a>
            </div>
          </div>
        </section>
        {slides.map((s, i) => (
          <section class={withoutOthers(s.text).length > (s.image ? 150 : 250) ? "slide long" : "slide"} id={i ? undefined : "first"} data-name={s.name} data-foods={s.timers.length ? JSON.stringify(s.timers) : undefined}>
            <div class="slide-top">
              <a class="button plain round" href={back} aria-label="Close" title="Close" data-leave><Cross /></a>
              <h2>{s.title}<small>{i + 1} of {slides.length}</small></h2>
              <button type="button" class="round" popovertarget="ingredients" aria-label="Ingredients" title="Ingredients"><ListIcon /></button>
            </div>
            {s.image ? <div class="with-photo"><Jobs text={s.text} timers />
              <div class="step-photo">
                <a href={s.image} data-enlarge aria-label="Enlarge the photo"><img src={s.image} alt="" /></a>
                <button type="button" class="round" data-move aria-label="Photo above the step" title="Move the photo" aria-pressed="false"><PhotoPlace /></button>
              </div>
            </div> : <Jobs text={s.text} timers />}
            {/* The button counts it as cooked. The link only leaves, once it's counted. public/app.js uses that on HomeView, where opening the recipe counted. */}
            {i === slides.length - 1 && (
              <div class="finish">
                {!cooked && <form method="post" action={`/r/${r.id}/cooked`} data-finish><input type="hidden" name="back" value={back} /><button>Done Cooking</button></form>}
                <a class="button" href={back} data-leave data-done hidden={!cooked}>Done Cooking</a>
              </div>
            )}
          </section>
        ))}
      </div>
      {/* A tab for each recipe, once there's more than one. public/cook.js adds them. */}
      <nav class="dishes" data-tabs aria-label="Recipes you’re cooking">
        <button type="button" class="plain round" data-dismiss aria-label="Close without picking" title="Close without picking"><Cross /></button>
        <a href="/cook" data-another aria-label="Another recipe" title="Another recipe"><Plus /></a>
      </nav>
      <div class="foot">
        <div class="said" data-said aria-live="assertive"></div>
        <div class="timer" data-timer hidden>
          <button type="button" data-step><strong></strong><small></small></button>
          <button type="button" class="plain" data-more>+1 min</button>
          <button type="button" class="plain" data-again hidden>Restart</button>
          <button type="button" data-stop>Stop</button>
        </div>
        <div class="bar">
          <button type="button" class="plain unseen" data-go="-1" aria-label="Previous step">‹</button>
          <div class="chips" data-timers></div>
          {/* Browsers keep a page silent until it's tapped, so one reopened with a timer running needs a tap. */}
          <button type="button" class="plain" data-sound hidden>Turn On Sound</button>
          <button type="button" class="plain unseen" data-go="1" aria-label="Next step">›</button>
          <button type="button" class="plain" data-full>Full screen</button>
        </div>
      </div>
      <a href="/chime.wav" data-chime hidden>The chime</a>
      <div id="viewer" class="viewer" popover="auto">
        <img alt="" />
        <button type="button" class="round" aria-label="Close" title="Close"><Cross /></button>
      </div>
      <div id="ingredients" class="panel" popover="auto">
        <div class="slide-top">
          <button type="button" class="plain round" popovertarget="ingredients" popovertargetaction="hide" aria-label="Close" title="Close"><Cross /></button>
          <h2>{r.title}<small>Ingredients</small></h2>
        </div>
        <ul class="checklist">{r.ingredients.map((i) => <li><label><input type="checkbox" data-check={plainAmounts(onlyNew(i))} /><span><Changed text={i} /></span></label></li>)}</ul>
        <SwitchButter id={r.id} butter={butter} back={here} />
        <form id="oven" method="post" action="/convection" data-switch hidden>
          <input type="hidden" name="on" value={convection ? "0" : "1"} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={here} />
        </form>
        <p><a class="button plain" href="/cook" data-another><Plus />Another Recipe</a></p>
        <button type="button" class="begin" data-go="1" popovertarget="ingredients" popovertargetaction="hide"><PotIcon />Start Cooking</button>
      </div>
      {/* Not a popover: the tabs and timers beside it still work. */}
      <section id="another" class="browse" aria-label="Another recipe" tabindex={-1}>
        <div class="browse-top"><input type="search" placeholder="Find another recipe" aria-label="Search recipes" autocomplete="off" /></div>
        <ul class="pick"></ul>
        <p data-none hidden>No recipes match.</p>
      </section>
    </Layout>
  );
}

export type ToCook = Pick<Saved, "id" | "title" | "image" | "type" | "total_minutes"> & { size: string | null; chosen: string | null };
/** What to cook next. public/cook.js shows the list over the Cook page. The shopping list's recipes keep the size chosen there. */
export const PickPage = ({ recipes }: { recipes: ToCook[] }) => (
  <Layout title="Another Recipe">
    <h1>Another Recipe</h1>
    <ul class="pick">
      {recipes.map((r) => {
        const asked = new URLSearchParams({ ...(r.size && { size: r.size }), ...(r.chosen && { variant: r.chosen }) }).toString();
        return (
          <li><a href={`/r/${r.id}/cook${asked && `?${asked}`}`}>
            {r.image ? <img src={r.image} alt="" loading="lazy" /> : <MealPicture type={r.type} />}
            <span><strong>{r.title}</strong><small>{[r.total_minutes && duration(r.total_minutes), r.size && SIZES[r.size].label, r.size !== null && "On your shopping list"].filter(Boolean).join(" · ")}</small></span>
          </a></li>
        );
      })}
    </ul>
  </Layout>
);

/** `usual` is the variant the recipe is saved as: the one you ordered. */
/** On a narrow screen a long one is cut to two lines, and tapping it shows the rest. */
const Description = ({ text }: { text: string }) => text.length > 140
  ? <details class="description"><summary><div><Markdown text={text} /></div></summary></details>
  : <div class="description"><Markdown text={text} /></div>;

const Marked = ({ text }: { text: string }) => (
  <>{inline(text).map((p) => (typeof p === "string" ? p : "bold" in p ? <strong>{p.bold}</strong> : "italic" in p ? <em>{p.italic}</em> : <a href={p.to} rel="noopener noreferrer">{p.link}</a>))}</>
);
const Markdown = ({ text }: { text: string }) => (
  <>{blocks(text).map((b) => {
    if (b.kind === "heading") return <p><strong><Marked text={b.text} /></strong></p>;
    if (b.kind === "text") return <p>{b.lines.map((l, i) => <>{i > 0 && <br />}<Marked text={l} /></>)}</p>;
    const items = b.items.map((item) => <li><Marked text={item} /></li>);
    return b.kind === "bullets" ? <ul>{items}</ul> : <ol start={b.start}>{items}</ol>;
  })}</>
);

export function RecipePage({ recipe, usual, changes, swaps, versions, version, settings, size, units, origin, cooked, onList, deliveries, from, zone }: { recipe: Saved; usual: string; changes: LineChange[]; swaps: Swap[]; versions: Version[]; version: string; settings: Settings; size: string; units: string; origin: string; cooked: { times: number; last: number | null; just: boolean }; onList: boolean; deliveries: string[]; from?: string; zone: string }) {
  const { convection } = settings;
  const { scaled, lines, butter, r } = asShown(recipe, changes, swaps, convection, size, units);
  const oven = usesOven(recipe.steps);
  const variant = r.variant === usual ? "" : r.variant;
  const at = versions.findIndex((v) => v.id === version);
  const link = (size: string, units: string, v = version, way = variant) => {
    const params = new URLSearchParams(Object.entries({ version: v, variant: v ? "" : way, size, units }).filter(([, v]) => v));
    return `/r/${r.id}${params.size ? `?${params}` : ""}`;
  };
  // HomeView shows the name, so there it says which size it is.
  const whole = (image = "") => (isUpload(image) ? origin + image : image) || undefined;
  const named = {
    ...r,
    image: whole(r.image) ?? "",
    title: [r.title, [variant && r.variants.find((v) => v.id === variant)?.name, size && SIZES[size].label].filter(Boolean).join(", ")].filter(Boolean).join(" (") + (variant || size ? ")" : ""),
    description: [r.notes && `My notes: ${r.notes}`, ...swaps.map((s) => `${changeText(s)} ${s.note}`.trim()), butter.note, withoutMarkdown(r.description)].filter(Boolean).join("\n\n"),
    ingredients: r.ingredients.map((i) => spokenIngredient(plainAmounts(i))),
    steps: r.steps.map((s) => ({ ...s, image: whole(s.image), text: plainAmounts(onlyNew(s.text)) })),
  };
  // Blue Apron gives active and total time, which are the same when nothing cooks unattended.
  const allActive = !r.cook_minutes && r.prep_minutes === r.total_minutes;
  const facts = [
    r.servings,
    r.prep_minutes && !allActive && `${duration(r.prep_minutes)} ${r.source_url.startsWith("https://www.blueapron.com/") ? "active" : "prep"}`,
    r.cook_minutes && `${duration(r.cook_minutes)} cooking`,
    r.total_minutes && `${duration(r.total_minutes)} total`,
    r.nutrition?.calories && `${r.nutrition.calories} cal`,
  ].filter(Boolean);
  const nutrition = nutritionList(r.nutrition);
  return (
    // The JSON-LD is in the page as sent, not added by a script: that's what HomeView is known to read.
    <Layout title={r.title} head={<script type="application/ld+json">{raw(toJsonLd(named))}</script>}>
      {from && NOTICES[from] && <p class="notice" role="status">{NOTICES[from]}</p>}
      {versions.length > 1 && (
        <nav class="versions" aria-label="Versions">
          {at > 0 ? <a href={link(size, units, versions[at - 1].id)}>‹ Older</a> : <span class="soft">‹ Older</span>}
          <strong>Version {at + 1} of {versions.length}{at === versions.length - 1 ? " (current)" : ""}</strong>
          {at < versions.length - 1 ? <a href={link(size, units, versions[at + 1].id)}>Newer ›</a> : <span class="soft">Newer ›</span>}
          {version && (
            <form method="post" action={`/r/${r.id}/restore`}><input type="hidden" name="version" value={version} /><button class="plain">Use this version</button></form>
          )}
        </nav>
      )}
      {/* public/app.js counts it as cooked when this opens on HomeView, but not straight after you've taken that back. */}
      <article data-cook={from === "uncooked" ? undefined : `/r/${r.id}/cooked`}>
        <div class="intro">
          <div>
            {r.image ? <img src={r.image} alt="" /> : version ? <MealPicture type={r.type} /> : (
              // public/app.js sends the photo as soon as it's chosen, and takes the button away.
              <form method="post" action={`/r/${r.id}/photo`} enctype="multipart/form-data" class="photo add-photo">
                <label><img alt="" hidden /><MealPicture type={r.type} /><span>Add a photo</span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required data-photo data-send /></label>
                <button class="plain">Save photo</button>
              </form>
            )}
            {cooked.times > 0 && (
              <form method="post" action={`/r/${r.id}/cooked`} class="cooked-last">
                <input type="hidden" name="back" value={link(size, units)} />
                {times(cooked.times)}, last <Day time={cooked.last!} zone={zone} />{" · "}<button class="undo" name="undo" value="1" aria-label="Undo the last time cooked">Undo</button>
              </form>
            )}
          </div>
          <div>
            <div class="title"><h1>{r.title}</h1><div class="title-buttons"><CopyName recipe={r} /><Favorite recipe={r} /></div></div>
            {r.source_url && <p class="from">From <a href={r.source_url} rel="noreferrer">{host(r.source_url)}</a></p>}
            {facts.length > 0 && <p class="facts scroller">{facts.map((f) => <span>{f}</span>)}</p>}
            {r.description && <Description text={r.description} />}
            <p class="actions">
              <a href={`/?type=${encodeURIComponent(r.type)}`}>{r.type}</a>
              <a href={`/r/${r.id}/edit`}>Edit</a>
              <span class="soft"><Added recipe={r} zone={zone} />{deliveries.length > 0 && `. Delivery: ${deliveries.map((d) => deliveryDay(d)).join("; ")}`}</span>
            </p>
            {r.notes && <p class="note"><strong>My notes:</strong> {r.notes}</p>}
            {swaps.map((s) => (
              <form method="post" action={`/r/${r.id}/unswap`} class="note">
                <strong>Changed by Blue Apron:</strong> {changeText(s)}{s.note && ` ${s.note}`}
                <input type="hidden" name="swap" value={String(s.id)} /><input type="hidden" name="back" value={link(size, units)} />
                {" "}<button class="undo">Undo</button>
              </form>
            ))}
          </div>
        </div>
        {r.variants.length > 0 && (
          <nav class="types scroller" aria-label="Ways to make it">
            {r.variants.map((v) => <a href={link(size, units, "", v.id === usual ? "" : v.id)} aria-current={v.id === r.variant ? "true" : undefined}>{v.name}{v.id === usual && deliveries.length > 0 && " (ordered)"}</a>)}
          </nav>
        )}
        <div class="start">
          <a class="button" data-start href={link(size, units).replace(`/r/${r.id}`, `/r/${r.id}/cook`)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" /></svg>Start Cooking</a>
          {!cooked.just && <form method="post" action={`/r/${r.id}/cooked`}><input type="hidden" name="back" value={link(size, units)} /><button class="plain">Mark as Cooked</button></form>}
          {/* public/app.js copies the name before it opens the app. */}
          {settings.lose_it && (r.loseit
            ? <a class="button plain" href={r.loseit} rel="noreferrer">Open in Lose It!</a>
            : <a class="button plain" href={LOSE_IT} data-lose-it={copiedName(r)}>Copy for Lose It!</a>)}
        </div>
        {settings.cook_tip && (
          <details class="tip cook-tip real-site">
            <summary>To cook from HomeView</summary>
            <p>Open this page on your iPhone and hold it near the display. Opening it there counts it as cooked. Start Cooking works on any device you’re signed in on, such as a propped-up iPad.</p>
          </details>
        )}
        <div class="method">
          <section>
            <div class="sizes">
              <h2>Ingredients</h2>
              <nav class="types" aria-label="Size">
                {Object.entries(SIZES).map(([key, s]) => <a href={link(key, units)} aria-current={key === size ? "true" : undefined}>{s.label}</a>)}
              </nav>
              {unitsMatter(scaled) && (
                <nav class="types" aria-label="Measurements">
                  {Object.entries(UNITS).map(([key, label]) => <a href={link(size, key)} aria-current={key === units ? "true" : undefined}>{label}</a>)}
                </nav>
              )}
            </div>
            {size && <p class="tip">These amounts, the ones in brackets in the steps, and the servings are {SIZES[size].word}. Anything else in the steps, such as water, pan sizes and cooking times, is for the original recipe.</p>}
            <ul class="ingredients">{r.ingredients.map((i, n) => (
              <li>
                <span><Changed text={i} /></span>
                {lines[n] && !version && <Change lines={[{ ...lines[n], id: r.id, variant: r.variant, own: r.variant === usual, changed: lines[n].now !== lines[n].was, sized: size !== "" }]} back={link(size, units)} />}
              </li>
            ))}</ul>
            {!version && <SwitchButter id={r.id} butter={butter} back={link(size, units)} />}
            {onList ? <p class="to-list"><a href="/shopping">On your shopping list</a></p> : (
              <form method="post" action="/shopping/add" class="to-list">
                <input type="hidden" name="id" value={r.id} /><input type="hidden" name="size" value={size} /><input type="hidden" name="variant" value={variant} /><input type="hidden" name="back" value={link(size, units)} />
                <button class="plain">Add to Shopping List</button>
              </form>
            )}
          </section>
          <section>
            <div class="sizes">
              <h2>Steps</h2>
              {oven && (
                <form id="oven" method="post" action="/convection" class="types" data-switch>
                  <input type="hidden" name="on" value={convection ? "0" : "1"} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={link(size, units)} />
                  <button class="pill" aria-pressed={convection ? "true" : "false"}>Convection</button>
                </form>
              )}
            </div>
            {oven && convection && <p class="tip">Oven temperatures are 25°F (about 15°C) lower than the original. Times are the same, so start checking a little early.</p>}
            <ol class="steps">
              {r.steps.map((s) => <li>{s.image ? <div class="step"><div>{s.title && <h3>{s.title}</h3>}<Jobs text={s.text} /></div><img src={s.image} alt="" loading="lazy" /></div> : <>{s.title && <h3>{s.title}</h3>}<Jobs text={s.text} /></>}</li>)}
            </ol>
          </section>
        </div>
        {nutrition.length > 0 && (
          <details>
            <summary>Nutrition per serving</summary>
            {(swaps.length > 0 || lines.some((l) => l.now !== l.was)) && <p class="tip">This is for the original ingredients.</p>}
            <dl class="nutrition">{nutrition.map(([name, amount]) => <div><dt>{name}</dt><dd>{amount}</dd></div>)}</dl>
          </details>
        )}
        <form method="post" action={`/r/${r.id}/notes`} class="edit" id="notes">
          <h2>My notes</h2>
          <input type="hidden" name="back" value={link(size, units)} />
          <textarea name="notes" rows={3} maxlength={4000} aria-label="My notes" placeholder="What you changed, or would change next time">{r.notes}</textarea>
          <p class="actions"><button>Save note</button></p>
        </form>
        <details>
          <summary>Paste a new version</summary>
          <form method="post" action={`/r/${r.id}/version`} class="edit">
            <textarea name="text" rows={7} required aria-label="New version" placeholder="Paste the whole new recipe. This one is kept as an earlier version."></textarea>
            <p class="actions"><button>Read new version</button></p>
          </form>
        </details>
        {/* Blue Apron turns servers away, so there the bookmark is what updates a recipe. */}
        {r.source_url && !version && !/^https:\/\/www\.blueapron\.com\//.test(r.source_url) && (
          <form method="post" action={`/r/${r.id}/refresh`} class="refresh">
            <button class="plain">Update from {host(r.source_url)}</button>
            <p class="tip">Gets the recipe as it is on the website now. This one is kept as an earlier version.</p>
          </form>
        )}
      </article>
    </Layout>
  );
}

/** Chooses a photo to add. public/app.js makes it smaller and shows it, and public/pictures.js crops it. */
const PhotoInput = ({ name, label, image }: { name: string; label: string; image?: string }) => (
  <div class="photo">
    <img src={image || undefined} alt="" hidden={!image} />
    <label>{label}<input type="file" name={name} accept="image/jpeg,image/png,image/webp" data-photo /></label>
    <button type="button" class="plain" data-crop={isUpload(image) ? "saved" : ""} hidden>Crop</button>
    {isUpload(image) && <label class="check"><input type="checkbox" name={`remove_${name}`} /> Remove</label>}
  </div>
);

/** A saved recipe with the same name as a pasted one. */
export type Same = { id: string; title: string; created_at: number };

/** What a draft was read from, if that was photos. `cut` means the recipe was too long to read to the end. */
export type PhotoRead = { pages: string[]; cut?: boolean; found?: Picture[] };

const stepLabel = (s: Step, n: number) => `${n + 1}. ${s.title || (s.text.length > 60 ? `${s.text.slice(0, 57).trim()}…` : s.text)}`;

/** Edits a saved recipe, or starts a new one, from a draft if there is one. `text` is what the draft was read from. */
export function EditPage({ recipe, draft, same = [], text, photo, zone = "UTC" }: { recipe?: Saved; draft?: Recipe; same?: Same[]; text?: string; photo?: PhotoRead; zone?: string }) {
  // With both, the draft is a new version of the recipe.
  const r = draft ?? recipe;
  const missing = draft && [!draft.title && "a title", !draft.ingredients.length && "ingredients", !draft.steps.length && "steps"].filter(Boolean);
  const Field = (p: { name: keyof Recipe; label: string; type?: string; required?: boolean }) => (
    <label>{p.label}<input name={p.name} type={p.type ?? "text"} min={p.type === "number" ? "0" : undefined} required={p.required} value={r ? String(r[p.name] ?? "") : ""} /></label>
  );
  return (
    <Layout title={recipe ? `${draft ? "New version of" : "Edit"} ${recipe.title}` : "New recipe"} head={<script type="module" src="/pictures.js"></script>}>
      <h1>{recipe ? (draft ? `New version of ${recipe.title}` : "Edit recipe") : "New recipe"}</h1>
      {missing && (missing.length > 0 || !photo) && (
        <p class="notice" role="status">
          {missing.length ? `Couldn’t find ${missing.join(" or ")} in that ${photo ? "photo" : "text"}. Fill in what’s missing, then save.` : "Not saved yet. Check that everything landed in the right place, then save."}
        </p>
      )}
      {photo && (
        <section class="check-photo">
          <p class="notice error" role="alert">
            <strong>This was read from a photo, so check it before you save it.</strong> Compare every amount, time and temperature with the photo. Fractions such as ⅓ and ½ are the easiest to misread, and a mistake looks just like the rest.
            {/\[unclear\]/i.test(text ?? "") && " Look for [unclear], which marks what couldn’t be read."}
            {photo.cut && " The recipe was too long to read to the end, so the last part is missing."}
          </p>
          {photo.pages.map((page, i) => <img src={page} alt={photo.pages.length > 1 ? `Your photo, page ${i + 1}` : "Your photo"} />)}
          {photo.pages.length > 0 && <p class="tip">{photo.pages.length > 1 ? "These pages are only shown here for checking. They aren’t saved." : "This page is only shown here for checking. It isn’t saved."}</p>}
        </section>
      )}
      {same.length > 0 && (
        <section class="same">
          <p><strong>You already have {same.length === 1 ? "this recipe" : "recipes with this name"}.</strong> Make this a new version to keep both together, or save it below as a separate recipe.</p>
          {same.map((s) => (
            <form method="post" action={`/r/${s.id}/version`} enctype="multipart/form-data" data-carry>
              <input type="hidden" name="text" value={text} />{photo && <input type="hidden" name="photo" value="1" />}
              <a href={`/r/${s.id}`}>{s.title}</a> <span class="soft">Added <Day time={s.created_at} zone={zone} /></span>
              <button class="plain">Make it a new version</button>
            </form>
          ))}
        </section>
      )}
      <form method="post" action={recipe ? `/r/${recipe.id}/edit` : "/new"} class="edit" enctype="multipart/form-data">
        {recipe && draft && <input type="hidden" name="keep" value="1" />}
        <Field name="title" label="Title" required />
        <div class="row">
          <label>Type<select name="type">{TYPES.map((t) => <option selected={t === (r?.type ?? "Main")}>{t}</option>)}</select></label>
          <Field name="servings" label="Servings" />
        </div>
        <div class="row">
          <Field name="prep_minutes" label="Prep (minutes)" type="number" />
          <Field name="cook_minutes" label="Cooking (minutes)" type="number" />
          <Field name="total_minutes" label="Total (minutes)" type="number" />
        </div>
        <label>Ingredients<small>One per line</small><textarea name="ingredients" rows={10} required>{r?.ingredients.join("\n")}</textarea></label>
        <label>
          Steps
          <small>One per line. Start a line with # to give the next step a heading. Write times out, like “simmer for 10 minutes”, and HomeView offers a timer. Long steps are split up for you.{recipe?.steps.some((s) => s.image) && " Photos stay with their steps unless you rewrite them."}</small>
          <textarea name="steps" rows={14} required>{r && stepsToText(r.steps)}</textarea>
        </label>
        <label>Description<small>Markdown works here: start a line with - for a bullet or # for a heading, and put **two asterisks** around bold words.</small><textarea name="description" rows={5}>{r?.description}</textarea></label>
        {draft && photo && photo.pages.length > 0 && <PagePictures steps={draft.steps} found={photo.found} keep={Boolean(r?.image)} />}
        <PhotoInput name="photo" label={r?.image ? "Replace the photo" : "Add a photo"} image={r?.image} />
        <label>Or a photo’s web address<input name="image" type="url" value={isUpload(r?.image) ? "" : r?.image} /></label>
        {recipe && !draft ? (
          <details class="photos">
            <summary>Step photos</summary>
            {recipe.steps.map((s, n) => <PhotoInput name={`step_photo_${n}`} label={stepLabel(s, n)} image={s.image} />)}
          </details>
        ) : <p class="tip">Once it’s saved, you can add photos to its steps too: choose Edit.</p>}
        <Field name="source_url" label="Source address" type="url" />
        <label>Calories per serving<input name="calories" type="number" min="0" value={String(r?.nutrition?.calories ?? "")} /></label>
        <label>
          Lose It! link
          <small>Optional. If Lose It! gives you a link to this recipe, paste it here. Without one, the recipe’s button copies its name to search for.</small>
          <input name="loseit" autocapitalize="off" autocomplete="off" value={recipe?.loseit} />
        </label>
        <p class="actions"><button>Save recipe</button><a href={recipe ? `/r/${recipe.id}?from=edit` : "/"}>Cancel</a></p>
      </form>
      {recipe && !draft && (
        <form method="post" action={`/r/${recipe.id}/delete`} data-confirm={`Delete “${recipe.title}”? This can’t be undone.`}>
          <button class="danger">Delete recipe</button>
        </form>
      )}
      <Cutter />
    </Layout>
  );
}

/**
 * The pictures printed on the pages, each with what to use it for. public/pictures.js cuts them out, so it's hidden without it.
 * `keep` is for a recipe that has a photo already, which only you should replace.
 */
const PagePictures = ({ steps, found = [], keep }: { steps: Step[]; found?: Picture[]; keep: boolean }) => (
  <section class="cuts" data-cuts={JSON.stringify(found)} data-keep={keep ? "" : undefined} aria-labelledby="cuts" hidden>
    <h2 id="cuts">Pictures on the {found.length ? "pages" : "page"}</h2>
    <p class="tip">{found.length ? "Check where each one goes. Adjust any that’s cut too tightly, or not tightly enough." : "None were found, but you can cut one out yourself."}</p>
    <input type="hidden" name="read_steps" value={stepsToText(steps)} />
    <div class="cut-list"></div>
    <template>
      <div class="cut">
        <button type="button" class="cut-picture" data-adjust aria-label="Adjust this picture"><img alt="" /></button>
        <div>
          <label>Use for<select><option value="">Nothing</option><option value="main">The recipe’s photo</option>{steps.map((s, n) => <option value={String(n)}>{stepLabel(s, n)}</option>)}</select></label>
          <button type="button" class="plain" data-adjust>Adjust</button>
        </div>
        <input type="file" data-cut hidden />
        <input type="file" data-whole hidden />
        <input type="hidden" data-edges />
      </div>
    </template>
    <p><button type="button" class="plain" data-cut-more>Cut Out Another Picture</button></p>
  </section>
);

/** Chooses the part of a page, or of a photo, to use. */
const Cutter = () => (
  <dialog class="cutter" data-cutter aria-label="Choose the part to use">
    <div class="cut-page"><div>
      <img alt="The whole photo" draggable="false" />
      <div class="cut-box">
        {["Top left", "Top right", "Bottom left", "Bottom right"].map((name) => <button type="button" data-corner={name.toLowerCase()} aria-label={`${name} corner. Move it with the arrow keys.`}></button>)}
      </div>
    </div></div>
    <div class="cut-buttons">
      <button type="button" class="plain" data-cancel>Cancel</button>
      <span data-pages><button type="button" class="plain round" data-turn="-1" aria-label="Previous page">‹</button><span role="status"></span><button type="button" class="plain round" data-turn="1" aria-label="Next page">›</button></span>
      <button type="button" data-use autofocus>Use This</button>
    </div>
  </dialog>
);

const BENDS = ["Top left corner", "Top right corner", "Bottom right corner", "Bottom left corner", "Middle of the top edge", "Middle of the bottom edge"];
/** Shows where a page is in a photo, for public/pictures.js to flatten it. */
const Straightener = () => (
  <dialog class="cutter" data-straightener aria-label="Straighten the page">
    <p class="tip">Drag the corners to the page’s corners, or line them up with its text. If the page curves, drag the middle dots until the lines follow it.</p>
    <div class="bend-page">
      <img alt="Your photo" draggable="false" />
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><path class="under" /><path /></svg>
      {BENDS.map((name, n) => <button type="button" data-point={n} aria-label={`${name}. Move it with the arrow keys.`}></button>)}
    </div>
    <div class="cut-buttons">
      <button type="button" class="plain" data-cancel>Cancel</button>
      <button type="button" class="plain" data-reset>As Taken</button>
      <button type="button" data-use autofocus>Straighten</button>
    </div>
  </dialog>
);

const ADD_TABS = { "": "Web address", photo: "Photo", bookmark: "Bookmark", manual: "Manually" };
export type AddTab = keyof typeof ADD_TABS;
export const isAddTab = (by = ""): by is AddTab => Object.hasOwn(ADD_TABS, by);

export const AddPage = ({ origin, by = "", address, error }: { origin: string; by?: AddTab; address?: string; error?: string }) => (
  <Layout title="Add recipe" head={by === "photo" ? <script type="module" src="/pictures.js"></script> : undefined}>
    <h1>Add recipe</h1>
    {error && <p class="notice error" role="alert">{error}</p>}
    <form method="post" action="/add/preview" id="from-bookmark" hidden><input type="hidden" name="page" /></form>
    <Tabs label="Ways to add a recipe" path="/add" tabs={ADD_TABS} by={by} />
    {/* The demo turns off what's in a "real-site" section, and says so. */}
    {by === "" && <section class="real-site">
    <h2>From a web address</h2>
    <form method="post" action="/add" class="search">
      <input name="url" inputmode="url" autocapitalize="off" autocomplete="off" required value={address} placeholder="Paste a recipe’s web address" aria-label="Recipe web address" />
      <button>Import</button>
    </form>
    <p class="tip">For Blue Apron and other sites that only show their pages in a browser, use the <a href="/add?by=bookmark">bookmark</a>.</p>
    </section>}
    {by === "manual" && <>
    <h2>Paste a recipe as text</h2>
    <form method="post" action="/add/text" class="edit paste">
      <textarea name="text" rows={7} required aria-label="Recipe text" placeholder="Paste a whole recipe, such as one from ChatGPT or Claude, or an email from Blue Apron about a changed ingredient"></textarea>
      <p class="actions"><button>Import text</button></p>
    </form>
    <h2>Type it in yourself</h2>
    <p><a class="button plain" href="/new">Start with a blank recipe</a></p>
    </>}
    {by === "photo" && <section class="real-site">
    <h2>Read a recipe from a photo</h2>
    <form method="post" action="/add/photo" class="edit paste" enctype="multipart/form-data">
      <label>A cookbook page, a recipe card or a screenshot<small>One recipe at a time, on up to {MOST_PAGES} photos. If it runs over several pages, add them in order, all at once or one by one.</small><input type="file" name="pages" accept="image/jpeg,image/png,image/webp" multiple required data-pages={MOST_PAGES} /></label>
      <ol class="page-list" hidden></ol>
      <p class="actions"><button data-busy="Reading… up to a minute">Read recipe</button></p>
      <p class="tip">Cloudflare’s AI reads it. You check the result against the photos before anything is saved. Pages that were tilted or curved are straightened first. Pictures printed on them can be used for the recipe and its steps.</p>
    </form>
    <Straightener />
    </section>}
    {by === "bookmark" && <div class="bookmark-help">
    <section class="real-site">
    <h2>Adding from Blue Apron and other protected sites</h2>
    <p>Some sites only show their pages in a browser. For those, use this bookmark while you’re looking at the recipe.</p>
    <p>On <a href="https://www.blueapron.com/orders">Blue Apron’s orders page</a>, this can add a whole delivery, or all the upcoming ones. Use it again after you change an order: new recipes are added, and it offers to remove the ones you’re no longer getting. Anywhere else on Blue Apron, it opens the orders page, ready for you to use it again.</p>
    <p class="actions centered">
      <a class="bookmark" href={bookmark(origin)} data-bookmark><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z" /></svg>Save Recipe</a>
      <button type="button" class="plain" data-copy={bookmark(origin)}>Copy bookmark address</button>
    </p>
    <h3>To Install</h3>
    <div class="indent">
    <h4>On a Computer</h4>
    <p>Drag Save Recipe to your browser’s bookmarks or favorites bar.</p>
    <h4>On an iPhone</h4>
    <ol>
      <li>In Settings, open Apps, then Shortcuts, then Advanced, and turn on Allow Running Scripts.</li>
      <li><a href="/save-recipe.shortcut">Download the Save Recipe shortcut</a>, open it from Safari’s downloads or the Files app, and tap Add Shortcut.</li>
      <li>On a recipe’s page in Safari, tap Share, then View More, then Save Recipe.</li>
    </ol>
    <p>For a whole Blue Apron order, use the bookmark instead. If your Mac shares its bookmarks through iCloud, it’s in Safari on your iPhone too.</p>
    </div>
    </section>
    </div>}
  </Layout>
);

const deliveryDay = (date: string, weekday?: "long") =>
  new Date(date).toLocaleDateString("en-US", { weekday, month: "short", day: "numeric", year: weekday ? undefined : "numeric", timeZone: "UTC" });

/** `existing` is a recipe you have; `done` means it's already saved with this delivery. */
export type Found = { pick: string; recipe: Recipe; existing?: { created_at: number }; done?: boolean };

/**
 * Asks before saving what the bookmark sent. `page` is that data, passed along unchanged. `newer`
 * means there's one recipe, you have it, and the website's is different now.
 */
export function ConfirmPage({ groups, newer, photos, gone, changes, missing, page, zone }: {
  groups: { date?: string; found: Found[] }[]; newer: boolean; photos: number; gone: Gone[]; changes: VariantChange[]; missing: string[]; page: string; zone: string;
}) {
  const all = groups.flatMap((g) => g.found);
  const one = all.length === 1 && !gone.length && !changes.length;
  // Bakery items and drinks come with a "recipe" that only says to eat them.
  const premade = (r: Recipe) => !one && r.ingredients.length < 2;
  const fresh = all.filter((f) => !f.done && !premade(f.recipe));
  const orders = Boolean(groups[0].date);
  const nothing = !fresh.length && !gone.length && !changes.length;
  const mine = Boolean(one && all[0].existing && !orders);
  const title = nothing ? (photos ? "Fill in your recipes?" : "These orders are up to date") : one ? (mine ? `You already have ${all[0].recipe.title}` : `Add ${all[0].recipe.title}?`) : gone.length || (changes.length && !fresh.length) ? "Update your recipes?" : `Add ${fresh.length === all.length ? `these ${all.length}` : fresh.length} recipe${fresh.length === 1 ? "" : "s"}?`;
  return (
    <Layout title={title}>
      <h1>{title}</h1>
      {missing.length > 0 && <p class="notice" role="status">Couldn’t read {missing.join(", ")}. Nothing already saved is affected. Try again later, or add {missing.length === 1 ? "it" : "them"} from the recipe’s own page.</p>}
      {photos > 0 && <p>{mine ? "The website has step photos or nutrition facts that yours doesn’t have yet." : `Step photos or nutrition facts will be added to ${photos === 1 ? "a recipe" : `${photos} recipes`} you already have.`} Adding them changes nothing else.</p>}
      <form method="post" action="/add/page">
        <input type="hidden" name="page" value={page} />
        {gone.length > 0 && (
          <section>
            <h2>No longer ordered</h2>
            <ul class="found">
              {gone.map((g) => (
                <li>
                  <label>
                    <input type="checkbox" name="drop" value={g.key} checked={g.ticked} />
                    {g.row.image && <img src={g.row.image} alt="" />}
                    <span>
                      <strong>{g.row.title}</strong>
                      <small>{deliveryDay(g.date, "long")}. {g.deletes ? "Will be removed from your recipes." : "Leaves this delivery, but you keep the recipe."}</small>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}
        {changes.length > 0 && (
          <section>
            <h2>Ways to make it</h2>
            <p>These get buttons for the other ways they can be ordered.</p>
            <ul>
              {changes.map(({ recipe: r, switches, edited }) => (
                <li>{r.title}: {r.variants.find((v) => v.id === r.variant)!.name} is on order{switches && `, so the recipe changes to that${edited ? ". The current one is kept as an earlier version" : ""}`}.</li>
              ))}
            </ul>
          </section>
        )}
        {groups.map((g) => (
          <section>
            {g.date && <h2>{deliveryDay(g.date, "long")}</h2>}
            <ul class="found">
              {g.found.map(({ pick, recipe: r, existing, done }) => {
                return (
                  <li>
                    <label>
                      {done ? <span class="done" aria-hidden="true">✓</span>
                        : <input type={one ? "hidden" : "checkbox"} name="pick" value={pick} checked={one ? undefined : !premade(r)} />}
                      {r.image && <img src={r.image} alt="" />}
                      <span>
                        <strong>{r.title}</strong>
                        <small>{done ? "Already added" : premade(r) ? "Looks ready-made, so it’s left out" : `${r.ingredients.length} ingredients, ${r.steps.length} steps${r.nutrition?.calories ? `, ${r.nutrition.calories} cal` : ""}`}</small>
                        {existing && !done && <small>You have this one, added <Day time={existing.created_at} zone={zone} />. It won’t be saved twice.</small>}
                        {newer && <small>The website’s recipe is different from yours. If you update, yours is kept as an earlier version.</small>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <p class="actions">
          {/* Even with nothing to add, a delivery's date may have moved. */}
          {mine && photos > 0 && <button name="photos" value="1">Add what’s missing</button>}
          <button autofocus={one && !photos} class={mine && photos > 0 ? "plain" : undefined}>{nothing ? (photos ? "Add what’s missing" : "Done") : gone.length || (changes.length && !fresh.length) ? "Update recipes" : one ? (newer ? "Keep mine" : mine ? "Add it again" : "Add recipe") : "Add recipes"}</button>
          {newer && <button name="update" value="1" class="plain">Update from the website</button>}
          <a href={orders ? "https://www.blueapron.com/orders" : all[0].recipe.source_url}>Go back</a>
        </p>
      </form>
    </Layout>
  );
}

export type Mail = { id: number; received_at: number; subject: string; text: string; result: string };

export const SettingsPage = ({ settings, saved }: { settings: Settings; saved: boolean }) => (
  <Layout title="Settings">
    <h1>Settings</h1>
    {saved && <p class="notice" role="status">Saved, for all your devices.</p>}
    <form method="post" action="/settings" class="settings">
      {Object.entries(SETTINGS).map(([name, s]) => (
        <label><input type="checkbox" name={name} checked={settings[name as keyof Settings]} /><span>{s.label}<small>{s.about}</small></span></label>
      ))}
      <p class="actions"><button>Save</button></p>
    </form>
    <h2>Devices and backup</h2>
    <p><a href="/devices">See signed-in devices, forwarded emails and the backup</a></p>
  </Layout>
);

export const DevicesPage = ({ by, sessions, address, mail, current, zone }: { by: string; sessions: Session[]; address: string; mail: Mail[]; current: string; zone: string }) => (
  <Layout title="Devices and backup">
    <h1>Devices and backup</h1>
    <Tabs label="Devices and backup" path="/devices" tabs={{ "": "Devices", ...(address && { mail: "Emails" }), backup: "Backup", timers: "Timers" }} by={by} />
    {by === "" && <>
    <section class="real-site">
    <h2>Signed-in devices</h2>
    <p>A device stays signed in unless it goes unused for about a year.</p>
    <ul class="devices">
      {sessions.map((s) => (
        <li>
          <span><strong>{s.device}{s.id === current && " (this one)"}</strong><small>Signed in <Day time={s.created_at} zone={zone} />, last used <Day time={s.last_seen_at} zone={zone} /></small></span>
          <form method="post" action="/devices/sign-out"><input type="hidden" name="id" value={s.id} /><button class="plain">Sign out</button></form>
        </li>
      ))}
    </ul>
    </section>
    <p class="tip" data-screen hidden></p>
    </>}
    {by === "mail" && (
      <section class="real-site">
        <h2>Emails about changed ingredients</h2>
        <p>Forward Blue Apron’s emails to <strong>{address}</strong> and the recipe is updated. Only the latest 20 are kept.</p>
        {mail.map((m) => (
          <details class="mail">
            <summary>{m.subject || "No subject"}<small><Day time={m.received_at} zone={zone} />, {m.result === "waiting" ? "its recipe isn’t saved yet" : m.result ? "recipe updated" : "no ingredient change found"}</small></summary>
            <p class="text">{m.text}</p>
            {m.result && m.result !== "waiting" && <p><a href={`/r/${m.result}`}>Open the recipe</a></p>}
          </details>
        ))}
      </section>
    )}
    {by === "timers" && <>
    <h2>Try the timer sound</h2>
    <p>If timers finish silently on a device, turn its volume up and tap each of these there. Each plays the chime in a different way. The last waits a minute, as a timer would, then plays it the way timers do and once more the old way.</p>
    <p class="actions"><button type="button" class="plain" data-try="playback">Sound 1</button><button type="button" class="plain" data-try="auto">Sound 2</button><button type="button" class="plain" data-try="file">Sound 3</button><button type="button" class="plain" data-try="later">Both, in a Minute</button></p>
    <a href="/chime.wav" data-chime hidden>The chime</a>
    <p class="tip" role="status" data-heard>What the browser says about each shows here.</p>
    <h2>Try it with the screen locked</h2>
    <p>This plays a minute of silence with the chime at the end. Start it, lock the screen or walk away until it locks, and listen. Then unlock it to see whether the page kept running. Any music playing there will probably stop.</p>
    <p class="actions"><button type="button" class="plain" data-lock-test>Chime in a Minute</button></p>
    <p class="tip" role="status" data-locked>What happened shows here.</p>
    <h2>Try system timers</h2>
    <p>The Cook page has timers of its own, because no web page is known to be able to start the system’s. Try these on HomeView to see whether either opens anything there.</p>
    <p class="actions"><a class="button plain" href="clock-timer:default">Open the Clock app’s timers</a><a class="button plain" href="shortcuts://run-shortcut?name=Recipe%20Timer&input=text&text=1">Run a shortcut</a></p>
    <p class="tip">The second one looks for a shortcut named Recipe Timer. If it says there isn’t one, that’s good news: it means shortcuts work there.</p>
    </>}
    {by === "backup" && <>
    <h2>Download everything</h2>
    <p>Saves every recipe, note and delivery to one file. Photos stay on the sites they came from.</p>
    <p><a class="button" href="/backup" download>Download all recipes</a></p>
    <p class="tip">Photos you added yourself aren’t in the file.</p>
    </>}
  </Layout>
);

export type Shopping = { id: string; title: string; size: string; chosen: string };

/** A recipe that can be put on the list, with what the filters go by. */
export type Choice = Card & { blueApron: number; quick: number };

/** The library's filters, for public/app.js to use here without losing what's checked. */
const ChoiceFilters = ({ all }: { all: Choice[] }) => {
  const Filter = ({ kind, value, children }: { kind: string; value: string; children?: any }) => <button type="button" data-kind={kind} value={value} aria-pressed="false">{children}</button>;
  return (
    <div class="types filters scroller" role="group" aria-label="Filters" data-filters hidden>
      <button type="button" data-kind="all" aria-pressed="true">All</button>
      <span>
        <Filter kind="favorite" value="1">♥ Favorites</Filter>
        {all.some((r) => r.blueApron) && <Filter kind="source" value="1">Blue Apron</Filter>}
      </span>
      <span><Filter kind="quick" value="1">30 min or less</Filter></span>
      <span>{TYPES.filter((t) => all.some((r) => r.type === t)).map((t) => <Filter kind="type" value={t}>{t}</Filter>)}</span>
    </div>
  );
};

const listText = (items: Item[]) => byAisle(items).flatMap((g) => g.items.map((i) => i.label)).join("\n");
/** What's being made, under a copied list. Reminders doesn't get it, as each line there is something to buy. */
const madeText = (chosen: Shopping[]) => `\n\nRecipes:\n${chosen.map((r) => `${r.title}, ${SIZES[r.size].label}`).join("\n")}`;
/** Runs the shortcut that scripts/shortcut.ts makes, by its name. What follows is the list. */
const REMIND = "shortcuts://run-shortcut?name=Send%20to%20Reminders&input=text&text=";

/** `choosing` shows the recipes to pick from, in place of the list. */
export const ShoppingPage = ({ chosen, items, all, choosing, list, lastSize, zone }: { chosen: Shopping[]; items: Item[]; all: Choice[]; lastSize: string; choosing: boolean; list: boolean; zone: string }) => (
  <Layout title="Shopping list">
    <div class="heading">
      <h1>Shopping list</h1>
      <div class="actions">
        {/* public/app.js updates the list as recipes are picked. */}
        {choosing && <noscript><button form="choose">Update List</button></noscript>}
        {(choosing || chosen.length > 0) && <form method="post" action="/shopping/choose" data-confirm="Clear the whole list?" data-clear hidden={!chosen.length}><button class="plain" aria-label="Clear the list">Clear</button></form>}
      </div>
    </div>
    <nav class="tabs" aria-label="Shopping">
      <a href="/shopping?by=choose" aria-current={choosing ? "page" : undefined}>Choose Recipes <span class="count" data-picked>{chosen.length}</span></a>
      <a href="/shopping?by=list" aria-current={choosing ? undefined : "page"} data-to-list>Shopping List <span class="count" data-items>{items.length}</span></a>
    </nav>
    {!choosing && items.length > 0 && (
      <>
        <div class="actions">
          <button type="button" class="plain" data-list data-after={madeText(chosen)} data-copy={listText(items) + madeText(chosen)}>Copy List</button>
          <section class="real-site"><a class="button plain" data-list href={`${REMIND}${encodeURIComponent(listText(items))}`}>Send to Reminders</a></section>
        </div>
        <p class="tip">Check anything you already have, and it’s left out. Similar items next to each other may be the same thing.</p>
        {byAisle(items).map(({ aisle, items }) => (
          <section>
            <h2 class="aisle">{aisle}</h2>
            <ul class="shopping">
              {items.map((i) => (
                <li>
                  <label><input type="checkbox" data-item={i.text} data-label={i.label} /><span>{i.label}{i.instead.length > 0 && <small>In place of {i.instead.join("; ")}</small>}{chosen.length > 1 && <small>{i.from.join(", ")}</small>}</span></label>
                  {i.lines.length > 0 && <Change lines={i.lines} list />}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section class="real-site">
          <details class="setup">
            <summary>Set up Send to Reminders</summary>
            <p class="tip">It needs a shortcut on your iPhone, iPad or Mac, which you add once.</p>
            <ol>
              <li>In Reminders, make a list of the Groceries type, which sorts itself by aisle. Any other list works too.</li>
              <li><a href="/Send%20to%20Reminders.shortcut">Download the Send to Reminders shortcut</a>, open it from Safari’s downloads or the Files app, and add it.</li>
              <li>Edit the shortcut. In the step that adds a reminder, tap the name of the list and choose yours.</li>
              <li>If it’s called “Send to Reminders 2”, take off the 2. The button finds it by name.</li>
            </ol>
          </details>
        </section>
      </>
    )}
    {!choosing && !items.length && <p>Nothing yet. <a href="/shopping?by=choose">Choose what you’re making</a>, and everything you need is added up here.</p>}
    {choosing && <>
      <div class="finder">
      <p class="find" hidden><input type="search" data-find placeholder="Search by name" aria-label="Search recipes by name" autocomplete="off" /></p>
      <div class="bar"><ChoiceFilters all={all} /><ViewSwitch page="shopping" list={list} /></div>
      </div>
      <form method="post" action="/shopping/choose" id="choose" autocomplete="off" data-view={list ? "list" : "grid"}>
        {TYPES.map((t) => ({ t, items: all.filter((r) => r.type === t) })).filter((g) => g.items.length).map((g) => (
          <section data-group>
            <h2 class="week">{g.t}</h2>
            <ul class="cards choices">
              {g.items.map((r) => (
                <li data-type={r.type} data-favorite={r.favorite} data-source={r.blueApron} data-quick={r.quick ?? 0} data-variant={chosen.find((c) => c.id === r.id)?.chosen ?? ""}>
                  <label><input type="checkbox" name="pick" value={r.id} checked={chosen.some((c) => c.id === r.id)} /><About recipe={r} zone={zone} /></label>
                  {/* The stylesheet shows this once the recipe is checked. */}
                  <select name={`size_${r.id}`} aria-label={`Size of ${r.title}`}>{Object.entries(SIZES).map(([key, s]) => <option value={key} selected={key === (chosen.find((c) => c.id === r.id)?.size ?? lastSize)}>{s.label}</option>)}</select>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p class="tip" data-none hidden>No other recipes match.</p>
      </form>
    </>}
  </Layout>
);

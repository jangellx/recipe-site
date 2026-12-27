// Turns whatever a recipe site publishes into one clean shape, and that shape into the
// schema.org JSON-LD that Safari on HomeView builds its cooking view from:
// https://webkit.org/blog/18608/safari-on-apple-homeview/

import { withoutOthers } from "./convert.ts";
import { readNutrition, toSchema, type Nutrition } from "./nutrition.ts";

export const TYPES = ["Main", "Side", "Soup & Salad", "Breakfast", "Appetizer", "Bread", "Dessert", "Drink", "Sauce", "Other"] as const;

export type Step = { title: string; text: string; image?: string };
export type Recipe = {
  title: string;
  description: string;
  image: string;
  source_url: string;
  type: string;
  servings: string;
  prep_minutes: number | null;
  cook_minutes: number | null;
  total_minutes: number | null;
  ingredients: string[];
  steps: Step[];
  /** In one serving. */
  nutrition?: Nutrition;
};

// ---------- Text ----------

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", deg: "°", frac12: "½", frac14: "¼", frac34: "¾",
  ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", eacute: "é", egrave: "è",
  ntilde: "ñ", ccedil: "ç", times: "×", bull: "•",
};

function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, name) => {
    if (name) return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? whole;
    const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/** Plain text, one line per block element. */
export function toLines(value: unknown): string[] {
  if (typeof value !== "string" && typeof value !== "number") return [];
  // Decoded on both sides of the tag removal: some sites publish "&lt;p&gt;", some "&amp;frac12;".
  const text = decodeEntities(
    decodeEntities(String(value))
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
      .replace(/<\/?(p|div|li|ul|ol|br|h[1-6])\b[^>]*>/gi, "\n")
      .replace(/<\/?[a-z][^>]*>/gi, ""),
  );
  // A newline inside HTML is only whitespace; in plain text it separates lines.
  return text.split(/\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const toText = (value: unknown) => toLines(value).join(" ");

/** HomeView offers a timer for each duration it finds in a step, so spell the units out. */
function spellOutTimes(s: string): string {
  const units: Record<string, string> = { min: "minute", hr: "hour", sec: "second" };
  return s.replace(/([\d½¼¾]+)\s*-?\s*(min|hr|sec)s?\b(\.?)/g, (match, n, unit, dot, at) => {
    // The period may also end the sentence.
    const ends = /^(\s*$|\s+[A-Z])/.test(s.slice(at + match.length));
    return `${n} ${units[unit]}${n === "1" ? "" : "s"}${ends ? dot : ""}`;
  });
}

// ---------- Fields ----------

export function parseDuration(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = value.trim().match(/^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!m) return null;
  const minutes = Math.round(+(m[1] ?? 0) * 1440 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0) + +(m[4] ?? 0) / 60);
  return minutes > 0 ? minutes : null;
}

export function httpsUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol === "http:") url.protocol = "https:";
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

/** The page's address without tracking parameters, so the same recipe isn't imported twice. */
export function cleanSourceUrl(value: unknown): string {
  const href = httpsUrl(value);
  if (!href) return "";
  const url = new URL(href);
  url.hash = "";
  // Blue Apron serves the same recipe under any category, with or without one in its own links.
  const blueApron = /(^|\.)blueapron\.com$/.test(url.hostname) && url.pathname.match(/^\/recipes\/[^/]+\/([^/]+)\/?$/);
  if (blueApron) return `https://www.blueapron.com/recipes/standard-meal-kit/${blueApron[1]}`;
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid|gclid|mc_|cycle_date)/i.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

function pickImage(value: any): string {
  if (Array.isArray(value)) return value.map(pickImage).find(Boolean) ?? "";
  return httpsUrl(typeof value === "object" && value ? (value.url ?? value.contentUrl) : value);
}

/** Blue Apron's data has its largest photos. This is the size its own pages show with a step. */
const stepPhoto = (value: unknown) => pickImage(value).replace(/^(https:\/\/ba-image\.wonder\.com\/image\/)origin\//, "$1698x464/");

function pickServings(value: unknown): string {
  // Often ["4", "4 servings"]: the longest says the most.
  const options = (Array.isArray(value) ? value : [value]).map(toText).sort((a, b) => b.length - a.length);
  const best = options[0] ?? "";
  return /^\d+$/.test(best) ? `${best} serving${best === "1" ? "" : "s"}` : best;
}

const TYPE_WORDS: [string, RegExp][] = [
  ["Dessert", /dessert|cookie|brownie|cupcake|cheesecake|ice cream|pudding|\bcakes?\b(?<!(crab|fish|rice|pan) ?cakes?)|(?<!(pot|shepherd.s|cottage|shepherds) )\bpies?\b|candy|fudge|cobbler/i],
  ["Breakfast", /breakfast|brunch|pancake|waffle|omelet|granola|french toast/i],
  ["Drink", /\bdrinks?\b|beverage|cocktail|smoothie|lemonade/i],
  ["Soup & Salad", /soup|salad|stew|chowder|\bchili\b(?! (sauce|oil|crisp))/i],
  ["Main", /\bmains?\b|entr[ée]e|dinner|lunch|main course/i],
  ["Appetizer", /appetizer|snack|starter|\bdips?\b|hors d/i],
  ["Bread", /\bbreads?\b|\brolls?\b|biscuit|focaccia|sourdough/i],
  ["Sauce", /\bsauces?\b|dressing|condiment|marinade|gravy/i],
  ["Side", /side dish|\bsides?\b/i],
];

export function guessType(category: string, title: string): string {
  for (const text of [category, title]) {
    // A title's "with sweet chili sauce" describes the dish, not what kind of dish it is.
    const main = text === title ? text.split(/\b(?:with|in|and)\b|&/i)[0] : text;
    const hit = TYPE_WORDS.find(([, words]) => words.test(main));
    if (hit) return hit[0];
  }
  return "Main";
}

/** Undoes the marks that recipe plugins leave behind. */
export function tidyIngredient(s: string): string {
  return s
    .replace(/^([\d½¼¾⅓⅔ ]+) each (?!\d)/i, "$1 ") // Blue Apron: "1 each Poblano Pepper"
    .replace(/,?\s*\$\d+\.\d\d/g, "") // Budget Bytes: "(minced, $0.12)" and footnotes, "(rinsed**)"
    .replace(/\*+/g, "")
    .replace(/\(\s*,\s*/g, "(") // WP Recipe Maker: "(, any fat %)" and "((stock))"
    .replace(/\(\(([^()]*)\)\)/g, "($1)")
    .replace(/\s*\(\s*\)/g, "")
    .trim();
}

export function readSteps(value: any, section = ""): Step[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    // A section's name heads its first step only.
    return value.flatMap((v, i) => readSteps(v, i === 0 ? section : ""));
  }
  if (typeof value === "string") {
    return toLines(value)
      .map((l) => l.replace(/^(?:step\s*)?\d+\s*[.):]\s+/i, ""))
      .filter((l) => l && !/^step\s*\d+$/i.test(l))
      .map((text, i) => ({ title: i === 0 ? section.replace(/:$/, "") : "", text: spellOutTimes(text) }));
  }
  if ([value["@type"]].flat().includes("HowToTip")) return []; // King Arthur lists its tips after the steps
  if (value.itemListElement) {
    return readSteps(value.itemListElement, toText(value.name) || section);
  }
  const text = spellOutTimes(toText(value.text ?? value.description ?? value.item?.text ?? value.name));
  if (!text) return [];
  let title = toText(value.name);
  // Many sites fill in the name with "Step 1" or with the start of the text.
  const start = title.replace(/(\.\.\.|…|\.)$/, "").toLowerCase();
  if (/^step\s*\d+$/i.test(title) || text.toLowerCase().startsWith(start)) title = "";
  const image = stepPhoto(value.image);
  return [{ title: (title || section).replace(/:$/, ""), text, ...(image && { image }) }];
}

// ---------- Import ----------

export function ldJsonFromHtml(html: string): string[] {
  return [...html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
}

function findRecipe(node: any, depth = 0): any {
  if (!node || typeof node !== "object" || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findRecipe(n, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  const isRecipe = [node["@type"]].flat().some((t) => typeof t === "string" && /(^|\/)Recipe$/.test(t));
  if (isRecipe && (node.recipeIngredient || node.recipeInstructions)) return node;
  return findRecipe(node["@graph"], depth + 1) ?? findRecipe(node.mainEntity, depth + 1);
}

/**
 * The recipe in a page's JSON-LD blocks, or null if there is none.
 * `servings` is used when the data has no yield: Blue Apron only gives it in the page's text.
 */
export function importRecipe(blocks: string[], pageUrl: string, servings = ""): Recipe | null {
  const source_url = cleanSourceUrl(pageUrl);
  let first: Recipe | null = null;
  for (const block of blocks) {
    let data: any;
    try {
      // Raw line breaks inside strings are invalid JSON, but common.
      data = JSON.parse(block.trim().replace(/[\u0000-\u001f]+/g, " "));
    } catch {
      continue;
    }
    const r = findRecipe(data);
    if (!r) continue;

    const title = toText(r.name);
    const ingredients = [r.recipeIngredient ?? r.ingredients ?? []].flat().flatMap(toLines).map(tidyIngredient).filter(Boolean);
    const steps = readSteps(r.recipeInstructions);
    if (!title || !ingredients.length || !steps.length) continue;

    const recipe: Recipe = {
      title,
      description: toText(r.description),
      image: pickImage(r.image),
      source_url,
      type: guessType([r.recipeCategory].flat().map(toText).join(" "), title),
      servings: pickServings(r.recipeYield ?? r.yield) || pickServings(servings),
      prep_minutes: parseDuration(r.prepTime),
      cook_minutes: parseDuration(r.cookTime),
      total_minutes: parseDuration(r.totalTime),
      ingredients,
      steps,
      nutrition: readNutrition(r.nutrition),
    };
    // Sites that change pages without reloading can leave the last recipe's data behind,
    // so one that names this page's address wins.
    if (cleanSourceUrl(r.url) === source_url) return recipe;
    first ??= recipe;
  }
  return first;
}

// ---------- HomeView ----------

const MAX_SLIDE = 240;

function sentences(text: string): string[] {
  const parts = text.split(/(?<=[.!?]["”)]?\*?)\s+(?=["“(*]?[A-Z\d])/);
  const out: string[] = [];
  for (const part of parts) {
    const prev = out.at(-1);
    // "2 tbsp. Butter" and "approx. 5 minutes" are not sentence ends.
    if (prev && /\b(oz|lbs?|tbsp|tsp|approx|pkg|qt|pt|vs|e\.g|i\.e)\.$/i.test(prev)) out[out.length - 1] = `${prev} ${part}`;
    else out.push(part);
  }
  return out;
}

/** HomeView shows one step per slide on a 7-inch screen, so long steps are split between sentences. */
export function toSlides(steps: Step[]): Step[] {
  return steps.flatMap((step, n) => {
    const { title, text } = step;
    const long = (s: string) => withoutOthers(s).length;
    if (long(text) <= MAX_SLIDE) return [step];
    const slides: string[] = [];
    for (const s of sentences(text)) {
      const last = slides.at(-1);
      // A short tail such as "Enjoy!" stays with the sentence before it.
      if (last && (long(last) + long(s) < MAX_SLIDE || long(s) < 30)) slides[slides.length - 1] = `${last} ${s}`;
      else slides.push(s);
    }
    // Named after the step they're part of, so the pieces don't pass for steps of their own.
    return slides.map((t, i) => ({ title: slides.length > 1 ? `${title || `Step ${n + 1}`} (${i + 1} of ${slides.length})` : title, text: t, ...(step.image && { image: step.image }) }));
  });
}

// "Toss to coat." and "Transfer to a bowl." finish the job before them.
const FOLLOWS = /^(?:enjoy\b|(?:let )?[a-z]+(?: (?:and|or) [a-z]+)? (?:to|in|into|until|from|with|off|on|onto|aside|back|well|thoroughly|completely|again)\b)/i;
const LONGEST_FOLLOW = 45;

/** The separate jobs in a step, for bullets: a sentence each, except short ones that only finish the one before. */
export function jobs(text: string): string[] {
  const out: string[] = [];
  for (const s of sentences(text)) {
    const last = out.at(-1);
    const said = withoutOthers(s).replace(/[\u0000-\u001f]/g, "");
    // One with a number is likely a time or a heat, which should be easy to find.
    const follows = said.length <= LONGEST_FOLLOW && !/\d/.test(said) && FOLLOWS.test(said);
    const open = last && last.split("(").length > last.split(")").length;
    if (last && (follows || open)) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  return out;
}

const iso = (minutes: number | null) => (minutes ? `PT${minutes}M` : undefined);

export function toJsonLd(r: Recipe): string {
  const data = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: r.title,
    description: r.description || undefined,
    image: r.image || undefined,
    recipeCategory: r.type,
    recipeYield: r.servings || undefined,
    // Without a cooking time, "prep" may well include it (Blue Apron's is all active time), so only the total is sure.
    prepTime: r.cook_minutes || !r.total_minutes ? iso(r.prep_minutes) : undefined,
    cookTime: iso(r.cook_minutes),
    totalTime: iso(r.total_minutes),
    isBasedOn: r.source_url || undefined,
    recipeIngredient: r.ingredients,
    nutrition: toSchema(r.nutrition),
    recipeInstructions: toSlides(r.steps).map((s) => ({ "@type": "HowToStep", name: s.title || undefined, text: s.text, image: s.image })),
  };
  // "<" is escaped so that recipe text can't close the script tag.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

// ---------- The edit form's text boxes ----------

export const stepsToText = (steps: Step[]) => steps.map((s) => (s.title ? `# ${s.title}\n` : "") + s.text).join("\n\n");

/** Each line is a step; a line starting with # is a heading for the step after it. */
export function textToSteps(text: string): Step[] {
  const steps: Step[] = [];
  let title = "";
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith("#")) title = line.replace(/^#+\s*/, "");
    else {
      steps.push({ title, text: spellOutTimes(line.replace(/^\d+[.)]\s+/, "")) });
      title = "";
    }
  }
  return steps;
}

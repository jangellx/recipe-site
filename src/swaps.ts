// Ingredients Blue Apron replaces after you've ordered. It says so by email:
//   "We'll be sending you greek yogurt in place of the sour cream for your Chipotle Veggie Tostadas recipe."
import type { Recipe } from "./recipe.ts";
import { nameOf } from "./shopping.ts";

export type Swap = { id: number; original: string; replacement: string; note: string; date: string };
export type Change = Pick<Swap, "original" | "replacement" | "note">;

const NAME = "([^.,;:!?]{2,60}?)";
const END = "(?=\\s+(?:for|in|with|on|to|this)\\b|\\s+and\\s+[^.,;:!?]{2,60}?\\s+(?:in place of|instead of)\\b|\\s*[.,;:!?)]|\\s*$)";
const NEW_FIRST = new RegExp(`\\b(?:send(?:ing)?|receiv(?:e|ing)|get(?:ting)?|includ(?:e|ed|ing)|and)\\s+(?:you\\s+)?${NAME}\\s+(?:in place of|instead of|as an? (?:substitute|replacement) for|to replace)\\s+${NAME}${END}`, "gi");
const OLD_FIRST = new RegExp(`\\b(?:replac(?:e|ed|ing)|substitut(?:e|ed|ing)|swapp?(?:ed|ing)?)\\s+${NAME}\\s+with\\s+${NAME}${END}`, "gi");
// What every one of these emails says. Anything else after the change may be new instructions.
const USUAL = /culinary team|unforeseen|constraints|follow the instructions on your card|reaching out|sorry|apologi|inconvenience|high standards/i;
const CLOSING = /we look forward|thank you|thanks|sincerely|warmly|happy cooking|questions\?|contact us|unsubscribe|©|privacy policy/i;

const bare = (s: string) => s.replace(/[\u0000-\u001f]/g, "").replace(/^(?:the|your|our|an?|some)\s+/i, "").trim();
/** Text without case, accents or punctuation, for comparing names. */
export const sameText = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

/** The changes an email describes, or none if it isn't one of these emails. */
export function readChanges(email: string): Change[] {
  const text = email.replace(/^[>\s]+/gm, "").replace(/\*/g, "").replace(/\s+/g, " ").trim();
  if (!/order:?\s*#?\s*[a-z]?\d{5,}|culinary team|blue ?apron/i.test(text) || /\bingredients:?\s+(?:[-•]|\d)/i.test(text)) return [];
  const found: Change[] = [];
  let end = 0;
  const add = (m: RegExpMatchArray, original: string, replacement: string) => {
    const [o, r] = [bare(original), bare(replacement)];
    if (!o || !r || found.some((f) => sameText(f.original) === sameText(o))) return;
    found.push({ original: o, replacement: r, note: "" });
    end = Math.max(end, m.index! + m[0].length);
  };
  for (const m of text.matchAll(NEW_FIRST)) add(m, m[2], m[1]);
  for (const m of text.matchAll(OLD_FIRST)) add(m, m[1], m[2]);
  const after = text.slice(end).replace(/^[^.!?]*[.!?]\s*/, "");
  const kept: string[] = [];
  for (const s of after.split(/(?<=[.!?])\s+/)) {
    if (CLOSING.test(s)) break;
    if (s && !USUAL.test(s)) kept.push(s);
  }
  const note = kept.join(" ").slice(0, 1500);
  return found.map((f, i) => ({ ...f, note: i === found.length - 1 ? note : "" })); // Once, however many changed
}

/** The saved recipe an email names. The longest title wins: "Crispy Harissa Chicken" over "Chicken". */
export function recipeNamed<T extends { title: string }>(email: string, recipes: T[]): T | undefined {
  const text = ` ${sameText(email)} `;
  return recipes.filter((r) => text.includes(` ${sameText(r.title)} `)).sort((a, b) => b.title.length - a.title.length)[0];
}

/** The delivery being cooked from now: the next one, or one from the last ten days. Dates are YYYY-MM-DD, sorted. */
export function currentDelivery(dates: string[], today: string): string {
  const since = new Date(Date.parse(today) - 10 * 86_400_000).toISOString().slice(0, 10);
  return dates.find((d) => d >= since) ?? dates.at(-1) ?? "";
}
export const activeSwaps = (swaps: Swap[], dates: string[], today: string) =>
  swaps.filter((s) => !s.date || s.date === currentDelivery(dates, today));

// A replaced piece of text is marked as original|replacement, between characters no recipe has.
const [OPEN, MIDDLE, CLOSE] = ["\u0001", "\u0002", "\u0003"];
const MARKED = /\u0001([^\u0002]*)\u0002([^\u0003]*)\u0003/g;
// src/amounts.ts has marked the ingredients by now, and a name can start or end inside this one.
export const mark = (original: string, replacement: string) => OPEN + original.replace(/[\u0006\u0007]/g, "") + MIDDLE + replacement + CLOSE;

const capitals = (s: string) => s.replace(/(^|\s)(\p{L})/gu, (_, gap, c) => gap + c.toUpperCase());
export const named = (s: string) => new RegExp(`(?<![\\p{L}])${s.replace(/s$/i, "").split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\u0006\u0007]+")}(?:e?s)?(?![\\p{L}])`, "giu");
export const like = (found: string, replacement: string) => (/^\p{Lu}/u.test(found) ? (/\s\p{Lu}/u.test(found) || !/\s/.test(found) ? capitals(replacement) : replacement[0].toUpperCase() + replacement.slice(1)) : replacement);

/** Marks what's replaced in the ingredients and steps. Do this last: the marks would confuse scaling. */
export function applySwaps<T extends Recipe>(r: T, swaps: Change[]): T {
  let { ingredients, steps } = r;
  for (const { original, replacement } of swaps) {
    let hit = false;
    ingredients = ingredients.map((line) => {
      if (line.startsWith(OPEN)) return line;
      const changed = line.replace(named(original), (found) => ((hit = true), like(found, replacement)));
      return changed === line ? line : mark(line, changed);
    });
    if (!hit) ingredients = [...ingredients, mark(original, `${replacement} (in place of ${original})`)];
    steps = steps.map((s) => ({
      ...s,
      text: s.text.split(/(\u0001[^\u0003]*\u0003)/).map((part) => (part.startsWith(OPEN) ? part : part.replace(named(original), (found) => mark(found, like(found, replacement))))).join(""),
    }));
  }
  return { ...r, ingredients, steps };
}

/** For HomeView, which can't cross things out: ingredients say what was replaced, and steps use the new name. */
export const spokenIngredient = (line: string) =>
  line.replace(MARKED, (_, original, now) => (now.includes("(in place of") || sameText(nameOf(original)) === sameText(nameOf(now.replace(/^(?:about|no)\s+/i, ""))) ? now : `${now} (in place of ${original.replace(/^[\d\s¼½¾⅓⅔⅛/.]+(?:cups?|tbsp|tsp|oz|each|clove|bunch)?\s+/i, "")})`));
export const onlyNew = (text: string) => text.replace(MARKED, "$2");
/** The text in pieces, for crossing out. */
export function pieces(text: string): (string | { original: string; now: string })[] {
  return text.split(/(\u0001[^\u0003]*\u0003)/).filter(Boolean).map((part) => {
    const [, original, now] = part.match(/^\u0001([^\u0002]*)\u0002([^\u0003]*)\u0003$/) ?? [];
    return original === undefined ? part : { original, now };
  });
}

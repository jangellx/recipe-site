// Says how much of each ingredient a step uses: "Add the cream" becomes "Add the cream (¼ cup)".
// Worked out as a recipe is shown, so what's saved keeps its own words and every recipe gets it.
//
// A wrong amount is worse than none. So where it isn't clear which ingredient a step means, or how
// much of it, the step is left as it is.
import type { Recipe, Step } from "./recipe.ts";
import { NUMBER, SIZES, parse, scaleIngredient, show, tidyDecimals } from "./scale.ts";
import { estimate, given, markStep, withOther } from "./convert.ts";
import { chooseUnits } from "./units.ts";

// Marks an added amount, between characters no recipe has, so that the page can make it stand out.
const [OPEN, CLOSE] = ["\u0004", "\u0005"];
// And around an ingredient's name. A swap can take one of a pair with it, so a lone one is ignored.
const [NAME, NAMED] = ["\u0006", "\u0007"];
export const plainAmounts = (text: string) => text.replace(/\u0008[^\u0005\u000f]*/g, "").replace(/[\u0004-\u0007\u000e-\u0013]/g, "");
/** The text in pieces, for making the ingredients bold. What's in them can still have other marks. */
export const namePieces = (text: string) =>
  text.split(/(\u0006[^\u0006\u0007]*\u0007)/).map((s) => (/^\u0006.*\u0007$/s.test(s) ? { name: s.slice(1, -1) } : s.replace(/[\u0006\u0007]/g, ""))).filter(Boolean);
/** The text in pieces, for styling the amounts. `other` is what tapping one shows, from src/convert.ts. */
export const amountPieces = (text: string) =>
  text.split(/(\u0004[^\u0005]*\u0005|\u000e[^\u000f]*\u000f)/).filter(Boolean).map((s) => {
    if (s[0] !== OPEN && s[0] !== "\u000e") return s;
    const [amount, other = ""] = s.slice(1, -1).split("\u0008");
    return { amount, other, added: s[0] === OPEN };
  });

// ---------- The ingredients ----------

const MEASURE = "kilograms?|grams?|kg|g|millilit(?:er|re)s?|lit(?:er|re)s?|ml|l|fluid ounces?|fl\\.? oz|ounces?|oz|pounds?|lbs?|tablespoons?|tbsps?|teaspoons?|tsps?|cups?|pints?|quarts?|gallons?|sticks?|cloves?|sprigs?|sheets?|bunch(?:es)?|heads?|stalks?|slices?|pinch(?:es)?|dash(?:es)?|handfuls?|ears?";
const CONTAINER = "cans?|jars?|packages?|pkgs?\\.?|packets?|bottles?|bags?|boxes|box|tins?|cartons?|containers?|tubs?|envelopes?|blocks?|loaf|loaves";
const ONE = `${NUMBER}(?:\\s*(?:-|–|—|to|or)\\s*${NUMBER})?\\s*(?:(?:${MEASURE})\\b\\.?)?`;
const SIZE = `(?:\\([^()]*\\d[^()]*\\)|(?:each\\s+)?${NUMBER}[\\s-]*(?:ounces?|oz|g|grams?|ml|lbs?|pounds?)\\.?)`;
// "1 cup", "1½ cups plus 1 tbsp", "2 (9 ounce) bags", "1 each 15.5-oz can"
const AMOUNT = `(?:${NUMBER}\\s*${SIZE}\\s*(?:${CONTAINER})\\b|${NUMBER}\\s*(?:${CONTAINER})\\b|${ONE}(?:\\s*(?:\\+|plus)\\s*${ONE})*)`;
const LEADING = new RegExp(`^\\s*(?:about\\s+)?(${AMOUNT})\\s*(?:\\([^()]*\\)\\s*)?(?:of\\s+)?(\\p{L}.*)$`, "iu");
// "Butter 1 tablespoon", "Apples 2, peeled"
const TRAILING = new RegExp(`^\\s*(\\p{L}[^\\d,()]*(?:\\([^()\\d]*\\)\\s*)?)\\s(${AMOUNT})\\s*(?:,.*)?$`, "iu");

const word = (s: string) => {
  const w = s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "");
  if (w === "mayo") return "mayonnaise";
  if (w === "confectioners" || w === "icing") return "powdered";
  if (/(?:ss|us|is)$/.test(w) || w.length < 4) return w;
  return w.replace(/(ch|sh|ss|x|z|o)es$/, "$1").replace(/ies$/, "y").replace(/(?<=[^aeiou]|[aeiou])ves$/, (e) => (/^(?:lea|loa|hal)ves$/.test(w) ? "f" : e.slice(0, -1))).replace(/s$/, "");
};
const words = (s: string) => (s.replace(/&/g, " and ").match(/[\p{L}\p{M}'’]+/gu) ?? []).map(word);

// What a recipe usually leaves off: "parmesan cheese" is "the parmesan".
const DROPPED = new Set(["cheese", "chop", "blend", "breast", "thigh", "tender", "piece", "fillet", "filet", "cutlet", "roast", "meat", "leaf", "clove", "kernel", "floret"]);
// These say too little alone: a step's "sauce" or "paste" is often one you've just made.
const VAGUE = new Set(["sauce", "chop", "slice", "paste", "mix", "powder", "juice", "blend", "spread", "extract", "roast", "piece", "leaf", "breast", "thigh", "fillet", "meat", "filling", "mixture", "seasoning", "clove", "zest", "sheet", "and", "kernel", "floret", "crumb"]);
const NUTS = new Set(["walnut", "pecan", "almond", "cashew", "hazelnut", "pistachio", "peanut"]);
const NOT_FOOD = /\b(?:tray|foil|parchment|skewers?|toothpicks?|liners?|twine|bags? for)\b/i;

type Item = {
  /** The ways to name it, each a list of words. */
  names: string[][]; ends: Set<string>[]; amount: string; divided: boolean;
  /** The line it's from, and the other measurement that line gives, if it does. */
  line: string; own: string;
  /** The recipe only says about how much. */
  about: boolean;
  /** Counted, such as 2 eggs, not measured. */
  counted: boolean;
  /** How much is left, from 1 to 0, or null once that can't be told. */
  left: number | null; spent: number; prepared: number; done: boolean;
};

function readIngredient(raw: string, units: string): Item | null {
  const line = chooseUnits(raw, units).replace(/\s+/g, " ").trim();
  if (NOT_FOOD.test(line)) return null;
  const lead = LEADING.exec(line);
  const trail = lead ? null : TRAILING.exec(line);
  // What src/butter.ts writes when salted butter has it all.
  const none = /^no\s+(?=(?:\p{L}+\s+)*salt$)/iu.exec(line);
  const amount = none ? "none" : (lead?.[1] ?? trail?.[2] ?? "").trim();
  // "Boneless, Skinless Chicken Breasts" needs what's after its comma; "butter, softened" doesn't.
  let rest = (lead?.[2] ?? trail?.[1] ?? line.slice(none?.[0].length ?? 0)).replace(/\([^()]*\)/g, " ").replace(/^((?:\w+(?:less|-in|-on|-free)),\s*)+/i, (s) => s.replace(/,/g, " "));
  rest = rest.replace(/^(?:extra[- ])?(?:small|medium|large|heaping|scant)\s+/i, "");
  const divided = /\bdivided\b|\bplus (?:more|extra)\b/i.test(line);
  rest = rest.replace(/[,;:].*$/, "").replace(/\s+(?:for|to|plus|from|at|cut|beaten|mixed)\s.*$/i, "");
  const names = rest.split(/\s+or\s+/i).map(words).filter((n) => n.length);
  if (!names.length) return null;
  const ends = names.map((name) => {
    const all = new Set([name.at(-1)!]);
    let i = name.length - 1;
    while (i > 0 && DROPPED.has(name[i])) all.add(name[--i]);
    if (name[i] === "extract" && name[i - 1] === "vanilla") all.add("vanilla");
    if (name[i] === "powder" && name[i - 1] === "cocoa") all.add("cocoa");
    return all;
  });
  return { line: (lead?.[2] ?? trail?.[1] ?? "").trim(), own: given(raw, units), names, ends, about: /^about\s/i.test(line), amount: /\p{L}|\d|[^\s\w]/u.test(amount) ? amount : "", divided, counted: new RegExp(`^${NUMBER}$`, "iu").test(amount), left: 1, spent: 0, prepared: -1, done: false };
}

/** How well some words name an ingredient: none, or more for each word they share. */
function fit(said: string[], item: Item): number {
  let best = 0;
  item.names.forEach((name, n) => {
    const last = said.at(-1)!;
    if (said.length === 1 && last === "nut" && NUTS.has(name.at(-1)!)) best = Math.max(best, 0.5);
    if (!item.ends[n].has(last) || (said.length === 1 && VAGUE.has(last))) return;
    let at = -1;
    for (const w of said) if ((at = name.indexOf(w, at + 1)) < 0) return;
    // "tomatoes" is the grape tomatoes before it's a "tomato something".
    // And "monterey jack" is that alone before it's part of a blend.
    best = Math.max(best, said.length + (said.length > 1 ? (0.1 * said.length) / name.length : 0) + (last === name.at(-1) ? 0.4 : 0) + (said.length === name.length ? 0.2 : 0));
  });
  return best;
}

// ---------- The steps ----------

/** An amount the recipe gives itself, to be shown at another size. */
type Written = { step: number; at: number; amount: string; inside: boolean; item: Item };
type Name = { step: number; from: number; to: number };
type Mention = { step: number; from: number; to: number; item: Item; prep: boolean; how: "all" | "some" | "part" | "rest" | "given"; part: number; given: string };

const PART = /^(\s+)(florets?|pieces?|leaves|wedges|slices|strips|halves|rounds|cubes|breasts?|thighs?|fillets?)\b/i;
// The next word makes it something else: "butter mixture", "egg whites", "lemon juice".
const COMPOUND = /^[\s-]+(?:mixture|stems?|stalks?|cores?|paste|sauce|patty|patties|batter|dough|broth|stock|water|filling|salad|soup|juice|zest|oil|milk|powder|skins?|seeds?|parmesan|shells?|cookies?|balls?|bread|crumbs?|whites?|yolks?|wash|noodles?|rub|glaze|syrup|marinade|dressing|topping|slurry|mash|crust|bags?|packets?|wrappers?|mashers?|ricers?|peelers?|press|presses|cutters?)\b/i;
const PREP = /^(?:meanwhile,?\s*|while [^,]*,\s*|first,?\s*|then\s*|next,?\s*)?(?:(?:carefully|roughly|thinly|finely|coarsely|medium|large|small|gently|thoroughly)\s+)*(?:halve|peel|slice|chop|dice|mince|grate|quarter|cut|wash|drain|rinse|pick|remove|core|seed|deseed|trim|zest|juice|crush|shred|soften|thaw|separate|gather|soak)\b/i;
const COOKED = /\b(?:cooked|roasted|toasted|finished|baked|mashed|rested|grilled|fried|refried|beaten|warmed|glazed|marinated|reserved|chilled|cooled)\s+$/i;
// Another way to do what's just been said, serving, and putting something on top: the food's already in use.
const AGAIN = /(?:\bair fryer:[^.]*|(?:^|[.;]\s+)(?:meanwhile,?\s*)?serve\b[^.;]*|\b(?:garnish|top)\s+(?:the\s+)?(?:\p{L}+\s+)?)$/iu;
const SKIP = /\b(?:each|every|per|additional|more|extra|another|any|an?|one|first|second|third|last|enough|no|without|other)\s+(?:\p{L}+\s+)?$/iu;
const VERBS = new Set(["cream", "butter", "oil", "salt", "flour", "sugar", "pepper", "water", "season", "juice", "zest", "roast", "ice"]);
const FRACTIONS: [RegExp, number][] = [
  [/\b(?:about\s+|up to\s+)?(?:one[- ])?half\s+(?:of\s+)?(?:the\s+|your\s+)?(?:\p{L}+\s+)?$/iu, 1 / 2], [/\b(?:a|one)[- ]third\s+of\s+(?:the\s+)?(?:\p{L}+\s+)?$/iu, 1 / 3],
  [/\btwo[- ]thirds\s+of\s+(?:the\s+)?(?:\p{L}+\s+)?$/iu, 2 / 3], [/\b(?:a|one)[- ](?:quarter|fourth)\s+of\s+(?:the\s+)?(?:\p{L}+\s+)?$/iu, 1 / 4], [/\bthree[- ]quarters\s+of\s+(?:the\s+)?(?:\p{L}+\s+)?$/iu, 3 / 4],
];
const GIVEN = new RegExp(`(?<![\\d/.])(${ONE})\\s*(?:(?:heaping|scant|level|large|small|medium)\\s+)?(?:of\\s+)?(?:the\\s+|your\\s+)?((?:\\p{L}+[\\s-]+){0,2})$`, "iu");
const NOT_BETWEEN = /\b(?:minutes?|hours?|seconds?|degrees?|inch(?:es)?|over|into|in|to|with|on|onto|then|until|add|stir|and|pans?|servings?|for|at|times?)\b/i;

/** Everything the steps say about the ingredients, in order. */
function findMentions(steps: Step[], items: Item[]): { mentions: Mention[]; written: Written[]; names: Name[] } {
  const found: Mention[] = [];
  const written: Written[] = [];
  const names: Name[] = [];
  steps.forEach(({ text }, step) => {
    const said = [...text.matchAll(/[\p{L}\p{M}'’]+|&/gu)].map((m) => ({ from: m.index, to: m.index + m[0].length, word: m[0] === "&" ? "and" : word(m[0]) }));
    for (let i = 0; i < said.length; i++) {
      // The longest name that starts here wins, so "garlic pesto" isn't garlic.
      let best = 0, tied = false, count = 0, item: Item | undefined;
      for (let n = 1; n <= 7 && i + n <= said.length; n++) {
        if (n > 1 && !/^[\s-]+$/.test(text.slice(said[i + n - 2].to, said[i + n - 1].from))) break;
        const phrase = said.slice(i, i + n).map((s) => s.word);
        for (const one of items) {
          const score = fit(phrase, one);
          if (score > best) [best, tied, count, item] = [score, false, n, one];
          else if (score && score === best && one !== item) tied = true;
        }
      }
      if (!item) continue;
      const from = said[i].from;
      let to = said[i + count - 1].to;
      const only = count === 1 ? said[i].word : "";
      i += count - 1;

      const start = Math.max(...[...text.slice(0, from).matchAll(/[.!?;:]\)?\s+/g)].map((m) => m.index + m[0].length), 0);
      const sentence = text.slice(start, from);
      const clause = sentence.split(/[,;(]|\band\b/i).at(-1)!;
      if (VERBS.has(only) && !sentence.trim() && /^\s+\p{L}/u.test(text.slice(to))) continue;
      if (only === "pepper" && /\bsalt(?:,)? (?:and )?(?:\p{L}+ )?$/iu.test(text.slice(0, from)) && !item.names.some((n) => n.length === 1 || n.some((w) => /^(?:black|white|ground)$/.test(w)))) continue;
      to += /^\(e?s\)/.exec(text.slice(to))?.[0].length ?? 0;
      const rest = text.slice(to);
      if (COMPOUND.test(rest) || /^\s*:/.test(rest)) continue;
      const part = PART.exec(rest);
      if (part) to += part[0].length;
      names.push({ step, from, to });
      if (/\b(?:grease|dust|flour (?:the|a|an|your)|sprinkle the (?:pan|counter|surface))\b[^,]*$/i.test(sentence) || /\b(?:until|once|when|if|so that|unless|after)\b[^,]*$/i.test(sentence)) continue;

      const given = GIVEN.exec(sentence);
      const between = given && !NOT_BETWEEN.test(given[2]);
      const each = /^\s*(?:\([^()]*\)\s*)?(?:on|onto|in|into|for|to|over)\s+each\b/i.test(text.slice(to)) || SKIP.test(clause);
      const after = new RegExp(`^\\s*\\(\\s*(?:about\\s+)?(${ONE})`, "iu").exec(text.slice(to));
      if (after) written.push({ step, at: to + after[0].trimEnd().length, amount: after[1].trim(), inside: true, item });
      else if (between && !each) written.push({ step, at: to, amount: given[1].trim(), inside: false, item });
      // Two sugars, and it only says "sugar".
      if (tied) continue;

      const mention = { step, from, to, item, prep: PREP.test(text.slice(start)), part: 1, given: "" };
      const fraction = FRACTIONS.find(([re]) => re.test(clause));
      if (after || between) found.push({ ...mention, how: "given", given: after || each || /\bremaining\b/i.test(clause) ? "" : given![1].trim() });
      else if (each || (AGAIN.test(text.slice(0, from)) && found.some((f) => f.item === item))) found.push({ ...mention, how: "given" });
      else if (/\bas much of the (remaining )?(?:\p{L}+ )*$/iu.test(sentence)) found.push({ ...mention, how: "some", part: /remaining (?:\p{L}+ )*$/iu.test(sentence) ? 0 : 1 });
      else if (fraction && item.counted) found.push({ ...mention, how: "given" });
      else if (fraction) found.push({ ...mention, how: "part", part: /up to/i.test(clause) ? -fraction[1] : fraction[1] });
      else if (/\b(?:remaining|rest of the|other half of the)\s+(?:\p{L}+\s+)?$/iu.test(clause)) found.push({ ...mention, how: "rest" });
      else if (/\b(?:of|from)\s+(?:the\s+|your\s+)?(?:\p{L}+\s+)?$/iu.test(clause) || COOKED.test(clause) || (part && /wedges|slices/i.test(part[2]) && /\d\s*$/.test(clause))) found.push({ ...mention, how: "given", given: "" });
      else found.push({ ...mention, how: "all" });
    }
  });
  return { mentions: found, written, names };
}

// Blue Apron expects you to have these, so it doesn't list them, and they'd be the only ones not in bold.
const SALT = "(?:(?:kosher|sea|table|flaky|fine|coarse)\\s+)*salt";
const PEPPER = "(?:(?:freshly|ground|cracked|black|white)[\\s-]+)*pepper(?![\\s-]+(?:flakes?|jack|sauce|paste|pesto|mill|grinder))";
const SEASONING = new RegExp(`\\b(${SALT})(?:(\\s+(?:and|&)\\s+|,\\s+(?:and\\s+)?)(${PEPPER}))?\\b`, "giu");
/** Salt and pepper in a step, apart from any that's in `names` already. */
function findSeasoning(text: string, step: number, names: Name[]): Name[] {
  const free = (from: number, to: number) => !names.some((n) => n.step === step && n.from < to && n.to > from);
  return [...text.matchAll(SEASONING)].flatMap((m) => {
    const [all, salt, joiner, pepper] = m;
    const [from, to] = [m.index, m.index + all.length];
    // Alone, it may be a verb, or part of something else such as "salt pork".
    if (!pepper) return /\bseason\b[^.;]*\bwith\s+$/i.test(text.slice(0, from)) && !/^[\s-]+(?:pork|cod|water|crust|block)\b/i.test(text.slice(to)) && free(from, to) ? [{ step, from, to }] : [];
    if (!joiner.includes(",") && free(from, to)) return [{ step, from, to }];
    return [{ step, from, to: from + salt.length }, { step, from: to - pepper.length, to }].filter((n) => free(n.from, n.to));
  });
}

const TEASPOONS: Record<string, number> = { cup: 48, tablespoon: 3, tbsp: 3, teaspoon: 1, tsp: 1 };
const QUANTITY = new RegExp(`^(${NUMBER})\\s*(\\p{L}*)\\.?$`, "iu");
const quantity = (s: string) => {
  const m = QUANTITY.exec(s);
  const unit = m?.[2].toLowerCase().replace(/(?<=..)s$/, "") ?? "";
  return m && { n: parse(m[1]) * (TEASPOONS[unit] ?? 1), unit: unit in TEASPOONS ? "spoons" : unit };
};

/** What part of the whole a step's own amount is, if both are in units that compare. */
function share(given: string, whole: string): number | null {
  const [a, b] = [quantity(given), quantity(whole)];
  return a && b && a.unit === b.unit && b.n > 0 && a.n <= b.n + 0.001 ? a.n / b.n : null;
}

function tell(amount: string, by: number): string {
  const q = quantity(amount);
  // Part of a cup is often easier in spoons: ¼ cup less 1 tbsp is 3 tbsp.
  if (by !== 1 && q?.unit === "spoons") {
    const tsp = q.n * by;
    if (tsp < 12 && tsp >= 3 && Math.abs(tsp / 3 - Math.round(tsp / 3)) < 0.01) return `${Math.round(tsp / 3)} tbsp`;
    if (tsp < 3 && /cup/i.test(amount)) return `${show(tsp)} tsp`;
  }
  return tidyDecimals(scaleIngredient(amount, by)).replace(/\beach\s+/i, "").replace(/^1\s+(?=\(?\d[^()]*\)?\s*(?:can|jar|bag|package|bottle|box|packet)\b)/i, "")
    .replace(new RegExp(`^(${NUMBER}) (clove|sprig|stalk|slice|head|sheet)$`, "iu"), (all, n) => (parse(n) > 1 ? `${all}s` : all))
    .replace(new RegExp(`^(${NUMBER}) (?=\\(?\\d)(.*\\b(?:can|jar|bag|package|bottle|packet))$`, "iu"), (_, n, rest) => (parse(n) > 1 ? `${n} × ${rest}s` : `${n} of a${/^\(?(?:8|11|18)/.test(rest) ? "n" : ""} ${rest}`)).trim();
}

/** The amount to add, with what tapping it shows. `lead` is any words before it. */
function telling(item: Item, amount: string, by: number, lead = ""): string {
  const told = tell(amount, by);
  if (item.about && !/^a /.test(told)) lead += "about ";
  const other = amount === item.amount && item.own ? tell(item.own, by) : estimate(told, item.line);
  return withOther(lead + told, other && lead + other.replace(item.about ? /^about / : /^$/, ""));
}

/**
 * Adds the amounts, at the size and in the units being shown. Do this before swapping ingredients.
 * `now` is the ingredients after swapping: a cup of the new one may not weigh the same.
 */
export function withAmounts(r: Recipe, size = "", units = "", now = r.ingredients): Step[] {
  const by = Object.hasOwn(SIZES, size) ? SIZES[size].by : 1;
  const items = r.ingredients.map((i, n) => {
    const item = readIngredient(i, units);
    return item && now[n] !== i ? { ...item, line: readIngredient(now[n], units)?.line ?? "", own: "" } : item;
  }).filter((i) => i !== null);
  const { mentions, written, names } = findMentions(r.steps, items);
  const added: { step: number; at: number; amount: string; inside?: boolean }[] = [];
  // Next to amounts that follow the size, the recipe's own would mislead if they didn't.
  if (by !== 1) for (const w of written) {
    // Blue Apron's "(or 2 tablespoons for 4 servings)" has said it.
    if (by > 1 && /^\s*\([^()]*servings/.test(r.steps[w.step].text.slice(w.at))) continue;
    added.push({ ...w, amount: telling(w.item, w.amount, by, `${SIZES[size].word}: `) });
  }
  mentions.forEach((m, i) => {
    const { item } = m;
    const others = mentions.slice(i + 1).filter((o) => o.item === item);
    const add = (part: number, lead = "") => {
      if (item.amount && part > 0.001) added.push({ step: m.step, at: m.to, amount: telling(item, item.amount, by * part, lead) });
    };
    if (m.how === "given") {
      // Your own words give the amount, and at another size they'd no longer match what's left.
      const part = m.given && by === 1 ? share(m.given, item.amount) : null;
      item.left = part === null || item.left === null ? null : item.left - part;
      if (m.given) item.spent++;
      return;
    }
    if (m.how === "part") {
      add(Math.abs(m.part));
      item.left = m.part < 0 || item.left === null ? null : item.left - m.part;
      item.spent++;
      return;
    }
    if (m.how === "rest") {
      if (item.spent && item.left !== null && !item.done) add(item.left);
      item.done = true;
      return;
    }
    if (item.done || item.spent) return;
    if (m.how === "some") {
      if (m.part && !item.divided && !others.some((o) => o.how === "rest")) add(1, "up to ");
      item.done = true;
      return;
    }
    if (m.prep) {
      // Said where it's used instead, if that's in the same step.
      if (item.prepared < 0 && !others.some((o) => o.step === m.step && !o.prep && o.how === "all")) add(1);
      item.prepared = m.step;
      return;
    }
    if (item.divided || others.some((o) => o.how === "rest" || o.how === "part" || (o.how === "given" && o.given))) return;
    add(1);
    item.done = true;
  });
  return r.steps.map((s, n) => {
    // From the end, so that places further back stay right. An amount goes in before the name in front of it is marked.
    let text = s.text;
    const mine = [...names.filter((m) => m.step === n), ...findSeasoning(s.text, n, names)].sort((a, b) => a.from - b.from);
    const markName = ({ from, to }: Name) => { text = text.slice(0, from) + NAME + text.slice(from, to) + NAMED + text.slice(to); };
    for (const { at, amount, inside } of added.filter((a) => a.step === n).sort((a, b) => b.at - a.at)) {
      while (mine.length && mine.at(-1)!.to > at) markName(mine.pop()!);
      // "feta (crumbling before adding)" has brackets already.
      const open = /^\s*\((?!s\))/.exec(text.slice(at));
      if (inside) text = `${text.slice(0, at)}, ${OPEN}${amount}${CLOSE}${text.slice(at)}`;
      else text = open ? `${text.slice(0, at)} (${OPEN}${amount}${CLOSE}, ${text.slice(at + open[0].length)}` : `${text.slice(0, at)} (${OPEN}${amount}${CLOSE})${text.slice(at)}`;
    }
    while (mine.length) markName(mine.pop()!);
    text = markStep(text);
    return text === s.text ? s : { ...s, text };
  });
}

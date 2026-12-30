// Names each timer after the food it's for, since a step's whole title doesn't fit: "Carrots", not "Prepare & roast the
// carrots". It goes by the steps as src/amounts.ts marks them, and says something more general when it can't tell.
import { plainAmounts } from "./amounts.ts";
import { onlyNew } from "./swaps.ts";
import { timePieces } from "./times.ts";

const VERB = "(?:add|air fry|arrange|assemble|bake|blanch|blend|boil|braise|bread|brown|build|caramelize|char|chill|coat|combine|cook|cool|cream|crisp|cut|dress|drain|dry|finish|flip|form|freeze|fry|glaze|grill|heat|knead|make|marinate|mash|melt|microwave|mix|parboil|pickle|plate|poach|prepare|prep|press|proof|reduce|refrigerate|rest|rise|roast|roll|saute|sauté|sear|season|serve|shape|simmer|soak|soften|start|steam|stir|stuff|thicken|toast|top|toss|warm|wash|whip|whisk|wilt|wrap)";
// Said of the food, but not part of what it's called
const STATE = /^(?:(?:the|your|all|a|an|some|remaining|rest of the|breaded|seasoned|prepared|partially|cooked|baked|roasted|toasted|sliced|diced|chopped|halved|quartered|minced|peeled|softened|fresh|raw|frozen|large|small)\s+)+/i;
const GENERAL = /^(?:dish(?:es)?|meal|dinner|ingredients?|everything|tray|pan|oven|plates?|it|them|produce|together|prep|water|vegetables? and serve)$/i;
const SEASONING = /\b(?:salt|pepper|oil|water|spices?|sugar|flakes)$/i;
// What you've made, which isn't in the list of ingredients
const MADE = "(?:\\p{L}+ )??(?:dough|batter|sauce|filling|cookies|cakes?|patties|meatballs|pancakes|pasta|rice|custard|crust|loaf|loaves|rolls|buns|muffins|brownies)";
const HEATED = "(?:cook|roast|bake|broil|toast|microwave|warm|boil|simmer|steam|fry|sear|saute|sauté|grill|chill|rest|soak|marinate|wrap|knead|cream|cool|refrigerate|freeze|proof)";
const NAME = /\u0006([^\u0006\u0007]+)\u0007/;

const tidy = (s: string) => {
  const name = plainAmounts(s).replace(/\(s\)/g, "").replace(/\s*\([^)]*\)/g, "").replace(STATE, "").replace(/\s+/g, " ").replace(/[\s,.:;*]+$/, "").trim();
  return GENERAL.test(name) || name.length < 3 ? "" : name;
};

/** The food for each thing a step's title says to do: "Finish the pasta & serve your dish" has only pasta. */
function inTitle(title: string): string[] {
  const parts = title.replace(/\s*\(\d+ of \d+\)$/, "").split(/\s*(?:&|,|\/|\+|:|\band\b)\s*/i);
  const doing = new RegExp(`^${VERB}(?:ing)?\\b`, "i");
  return parts.flatMap((part, n) => {
    // "Bake the chicken & broccoli" is one thing to do, named after the chicken.
    if (n && !doing.test(part) && !parts[n - 1].match(new RegExp(`^${VERB}(?:ing)?$`, "i"))) return [];
    const said = part.replace(new RegExp(`^${VERB}(?:ing)?\\b\\s*`, "i"), "").replace(/\s+(?:in|on|with|for|until|to|from|over|into)\s.*$/i, "");
    // More words than this is a sentence, not a name.
    return said.split(/\s+/).length > 4 ? [] : [tidy(said)].filter(Boolean);
  });
}

/** What one time is for, from the words before it, back to the step's start. */
function nameFor(before: string, foods: string[], recipe: string): string {
  const sentences = before.split(/(?<=[.!?;])\s+/);
  const near = sentences.slice(-2);
  // "Wrap the tortillas in a damp paper towel and microwave" says it outright, whatever the title is.
  for (const sentence of [...near].reverse()) {
    const outright = [...sentence.matchAll(new RegExp(`\\b(${HEATED})\\s+((?:\\p{L}+\\s+){0,3}?)\u0006([^\u0007]+)\u0007`, "giu"))]
      .filter((m) => !/\b(?:in|on|with|for|until|to|from|over|into|and)\b/i.test(m[2])).at(-1);
    // An earlier sentence only counts for something wrapped, which the next then heats.
    if (outright && !SEASONING.test(outright[3]) && (sentence === near.at(-1) || /^(?:wrap|warm|toast)$/i.test(outright[1]))) return tidy(outright[3]);
  }
  const once = new RegExp(`\\bonce the ${NAME.source}`, "i").exec(near.at(-1)!);
  if (once) return tidy(once[1]);
  if (foods.length === 1) return foods[0];
  if (foods.length) {
    // "Finish the sprouts & make the garlic bread": the one spoken of last
    const text = plainAmounts(before).toLowerCase();
    const last = foods.map((f) => Math.max(...f.toLowerCase().split(" ").map((w) => text.lastIndexOf(w.replace(/(?:es|s)$/, "")))));
    return foods[last.indexOf(Math.max(...last))];
  }
  const made = [...plainAmounts(near.at(-1)!).matchAll(new RegExp(`\\b(?:${HEATED}|the|until)\\s+(${MADE})\\b`, "giu"))].at(-1);
  if (made && tidy(made[1])) return tidy(made[1]);
  for (const sentence of [...near].reverse()) {
    const added = new RegExp(`\\b(?:add|combine|place|put|arrange|halve|stack)\\b[^\u0006.]{0,40}${NAME.source}`, "i").exec(sentence);
    if (added && !SEASONING.test(added[1])) return tidy(added[1]);
  }
  return recipe;
}

/** What's being done to it, when that isn't simply cooking: the last such word before the time */
function doing(before: string): string {
  const said = [...plainAmounts(before).split(/(?<=[.!?;])\s+/).at(-1)!.matchAll(/\b(rest|stand|sit|cool|chill|broil|bake|roast|toast|microwave|simmer|boil|steam|rise|proof|soak|marinate)\b(?! (?:sheet|pan|rack|dish))/gi)].at(-1)?.[1].toLowerCase() ?? "";
  return said === "stand" || said === "sit" ? "rest" : said;
}

/** The recipe's own name, as short as says what it is: "The Best Rolled Sugar Cookies" is "Cookies". */
function shortTitle(title: string): string {
  const name = title.replace(/\([^)]*\)/g, " ").split(/\s+(?:with|in|on|for|from|and|over)\s|\s*[,&:–—]\s*|\s-\s/i)[0].trim().split(/\s+/);
  const last = name.at(-1) ?? "";
  return /^(?:cookies|cakes|bars|brownies|muffins|bread|soup|stew|chili|salad|pie|turnovers|blossoms|pancakes|waffles|tacos|burritos|pizza|rolls|curry)$/i.test(last) ? last : name.slice(-2).join(" ");
}

/** How many times there are in part of a step */
export const countTimes = (text: string) => timePieces(plainAmounts(onlyNew(text))).filter((p) => typeof p !== "string").length;

/** A name for each time in a step that src/times.ts finds, in order. */
export function timerNames(step: { title: string; text: string }, recipeTitle: string): string[] {
  const foods = inTitle(plainAmounts(onlyNew(step.title)));
  const recipe = shortTitle(plainAmounts(onlyNew(recipeTitle)));
  // Amounts added to the step would come between the words.
  const text = onlyNew(step.text).replace(/\s*\(\u0004[^\u0005]*\u0005\)/g, "").replace(/\u0004[^\u0005]*\u0005/g, "").replace(/\u0008[^\u000f]*/g, "").replace(/[\u000e-\u0013]/g, "");
  let before = "";
  const first = new Map<string, string>();
  return timePieces(text).flatMap((p) => {
    if (typeof p === "string") { before += p; return []; }
    const said = nameFor(before, foods, recipe) || recipe;
    const name = said[0].toUpperCase() + said.slice(1);
    const act = doing(before);
    before += p.text;
    // Two for the same food in one step: the steaks, then "Steaks (rest)".
    if (!first.has(name)) first.set(name, act);
    return [act && act !== first.get(name) ? `${name} (${act})` : name];
  });
}

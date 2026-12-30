// Reads a recipe out of pasted text: what an LLM writes (Markdown or plain), or copied notes.
// It's a best guess that opens in the edit form, so anything it isn't sure of is kept, not dropped.
import { caloriesIn } from "./nutrition.ts";
import { cleanSourceUrl, guessType, importRecipe, ldJsonFromHtml, tidyIngredient, type Recipe, type Step } from "./recipe.ts";

type Section = "intro" | "ingredients" | "steps" | "notes";

const HEADS: [Section, RegExp][] = [
  ["ingredients", /^(ingredients?|what you(['’]ll| will)? need|shopping list)\b/i],
  ["steps", /^(instructions|directions|method|steps|preparation|procedure|how to (make|cook|prepare)|(cooking|step[- ]by[- ]step) (instructions|directions|steps|method))\b/i],
  ["notes", /^((chef['’]s |cook['’]s |recipe |pro |helpful |serving |storage |optional )?(notes?|tips?|suggestions?|variations?|substitutions?|storage)|nutrition(al)?|equipment|tools|make[- ]ahead|to serve|leftovers)\b/i],
];

// Headings for the reading matter that often follows the steps. Before them, these words could be a title or the introduction.
const AFTER = /^(why|common|frequently asked|faqs?|troubleshooting|what (to serve|went wrong|if)|how (to|do (i|you)) (store|freeze|keep|reheat|serve|prevent|avoid|fix))\b/i;

// What a chat assistant says around the recipe.
const CHAT = /^(sure|absolutely|of course|certainly|great|here(['’]s| is| are))\b|\b(would you like|let me know|want me to|do you want|if you(['’]d| would) like,? i)\b/i;

const plain = (s: string) => s
  .replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1")
  .replace(/\*\*(.+?)\*\*|__(.+?)__/g, "$1$2")
  .replace(/(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])|(?<!\w)_([^_]+)_(?!\w)/g, "$1$2")
  .replace(/`([^`]*)`/g, "$1")
  .replace(/\\([*_#\-.])/g, "$1")
  .replace(/\s+/g, " ")
  .trim();

const PICTURES = /^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u; // Emoji in front of a line

const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

function amount(s: string): number {
  const mixed = s.match(/^(\d+)\s+(\d+\/\d+)$/);
  if (mixed) return Number(mixed[1]) + amount(mixed[2]);
  const [, whole, over, glyph] = s.match(/^(\d+(?:\.\d+)?)?(?:\/(\d+))?\s*([½¼¾⅓⅔])?$/) ?? [];
  return (over ? Number(whole) / Number(over) : Number(whole ?? 0)) + (FRACTIONS[glyph] ?? 0);
}

/** "1 hour 20 minutes" is 80; for a range such as "30–40 min", the longer time. */
export function readMinutes(s: string): number | null {
  let total = 0;
  const number = "\\d+\\s+\\d+\\/\\d+|\\d+(?:\\.\\d+|\\/\\d+)?\\s*[½¼¾⅓⅔]?|[½¼¾⅓⅔]";
  for (const [, from, to, unit] of s.matchAll(new RegExp(`(${number})(?:\\s*(?:-|–|—|to)\\s*(${number}))?\\s*(d(?:ays?)?|h(?:ou)?rs?|h|m(?:in(?:ute)?s?)?)\\b`, "gi"))) {
    total += amount((to ?? from).trim()) * (/^d/i.test(unit) ? 1440 : /^h/i.test(unit) ? 60 : 1);
  }
  return Math.round(total) || null;
}

/** Takes "Prep Time: 15 min | Serves 4" into the recipe. False if any part is something else. */
function readFacts(line: string, r: Recipe): boolean {
  const found: Partial<Recipe> = {};
  let category = "";
  for (const part of line.split(/\s*[|•·;]\s*/).filter(Boolean)) {
    const time = part.match(/^(prep(?:aration)?|active|hands[- ]on|cook(?:ing)?|bak(?:e|ing)|total)(?:\s+time)?\s*[:–—-]\s*(.+)$/i)
      ?? part.match(/^(prep(?:aration)?|active|cook(?:ing)?|bak(?:e|ing)|total) time\s+(.+)$/i);
    const servings = part.match(/^(?:servings?|serves|yields?|makes|portions?)(?:\s+size)?\s*:?\s*(.*\d.*)$/i);
    const type = part.match(/^(?:course|category|type|meal type)\s*:\s*(.+)$/i);
    const source = part.match(/^(?:source|adapted from|from|original recipe)\s*:?\s*(https?:\/\/\S+)$/i);
    const minutes = time && readMinutes(time[2]);
    if (time && minutes) {
      found[/^(prep|active|hands)/i.test(time[1]) ? "prep_minutes" : /^total/i.test(time[1]) ? "total_minutes" : "cook_minutes"] = minutes;
    } else if (servings && servings[1].length < 60) {
      found.servings = /^\d+(\s*(-|–|—|to)\s*\d+)?$/.test(servings[1]) ? `${servings[1]} serving${servings[1] === "1" ? "" : "s"}` : servings[1];
    } else if (type) category = type[1];
    else if (source) found.source_url = cleanSourceUrl(source[1]);
    else if (!/^(cuisine|difficulty|skill level)\s*:/i.test(part)) return false;
  }
  Object.assign(r, found);
  if (category) r.type = guessType(category, "");
  return true;
}

const QUANTITY = "(?:\\d|[½¼¾⅓⅔⅛])";
const UNIT = /^[\d\s./½¼¾⅓⅔⅛–-]+(?:(?:cups?|tablespoons?|tbsps?|teaspoons?|tsps?|ounces?|oz|pounds?|lbs?|grams?|g|kg|ml|l|small|medium|large)\b\.?\s*)*/i;
const stems = (s: string) => s.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 2).map((w) => w.replace(/s$/, ""));

/**
 * "Sugars 3/4 cup brown sugar and 1/4 cup white sugar" is two ingredients with a label in front. A list such as
 * "Flour 2 cups" looks much the same but would lose its names, so most labels must repeat a word from their ingredient.
 */
function withoutLabels(list: string[]): string[] {
  const read = list.map((line) => {
    const [, label, rest] = line.match(new RegExp(`^(\\p{Lu}[^\\d½¼¾⅓⅔⅛(),]*?)\\s*[:–—-]?\\s+(${QUANTITY}.*)$`, "u")) ?? [];
    return label && !/\b(of|about|and|or|plus|to)$/i.test(label) && /^\p{L}/u.test(rest.replace(UNIT, "")) ? { label, rest } : null;
  });
  const labeled = read.filter((l) => l !== null);
  const repeat = labeled.filter((l) => stems(l.label).some((w) => stems(l.rest).includes(w)));
  if (labeled.length < 3 || labeled.length < list.length * 0.7 || repeat.length < labeled.length * 0.6) return list;
  return list.flatMap((line, i) => {
    if (!read[i]) return [line];
    const [, all, group] = read[i].rest.match(/^(.*?)(\s\((?:for .+|optional)\))?$/)!;
    const parts = all.split(new RegExp(`(?:,\\s+and|,|\\s+and)\\s+(?=${QUANTITY})`));
    // "1 cup and 2 tablespoons flour" is one ingredient.
    const each = parts.every((p) => /^\p{L}{2}/u.test(p.replace(UNIT, ""))) ? parts : [all];
    return each.map((p) => p + (group ?? ""));
  });
}

// How a step's own first sentence starts, as opposed to a name such as Parmesan.
const STARTS = "In|On|To|With|Using|While|When|Once|After|Before|If|As|For|Now|Then|Next|Meanwhile|Gradually|Slowly|Gently|Carefully|Finally|Immediately|Lightly|Add|Arrange|Bake|Beat|Blend|Boil|Bring|Brown|Brush|Chill|Chop|Coat|Combine|Continue|Cook|Cool|Cover|Cream|Cut|Dice|Divide|Drain|Drizzle|Drop|Fill|Flip|Fold|Fry|Garnish|Grease|Grill|Heat|Knead|Ladle|Lay|Let|Line|Lower|Make|Marinate|Mash|Melt|Mix|Pat|Peel|Place|Pour|Preheat|Press|Pulse|Put|Reduce|Refrigerate|Remove|Repeat|Rest|Return|Rinse|Roast|Roll|Rub|Sauté|Scoop|Sear|Season|Serve|Set|Shape|Sift|Simmer|Slice|Spoon|Spread|Sprinkle|Start|Stir|Strain|Take|Taste|Toast|Top|Toss|Transfer|Turn|Warm|Wash|Whisk|Wipe|Work|Wrap|You|Your";
const LABELED = new RegExp(`^(\\p{Lu}[^.,:;!?\\d]{2,60}?)\\s+((?:${STARTS})\\s.{10,})$`, "u");

/** "Chill the dough Cover the bowl…" has a heading run into it, as copied text can. Only when most of the steps do. */
function withHeadings(steps: Step[]): Step[] {
  const read = steps.map((s) => (s.title ? null : s.text.match(LABELED)));
  const found = read.filter(Boolean).length;
  if (found < 3 || found < steps.length * 0.7) return steps;
  return steps.map((s, i) => (read[i] ? { ...s, title: read[i][1], text: read[i][2] } : s));
}

export function recipeFromText(input: string): Recipe {
  const text = input.replace(/\r\n?/g, "\n");
  // Some assistants answer with recipe data rather than prose.
  const json = [...ldJsonFromHtml(text), ...[...text.matchAll(/```\w*\n([\s\S]*?)```/g)].map((m) => m[1]), text].filter((s) => /^\s*[{[]/.test(s));
  const data = importRecipe(json, "");
  if (data) return data;

  const r: Recipe = {
    title: "", description: "", image: "", source_url: "", type: "", servings: "",
    prep_minutes: null, cook_minutes: null, total_minutes: null, ingredients: [], steps: [],
  };
  const lines: string[] = [];
  const spaced = new Set<number>(); // The lines with a blank one above them
  for (const l of text.split("\n").map((l) => l.trim())) {
    if (!l) spaced.add(lines.length);
    else if (!/^```/.test(l)) lines.push(l);
  }
  // With a # heading above the ingredients, that's the title, and lines before it are chat.
  const firstHead = lines.findIndex((l) => HEADS.some(([, words]) => words.test(l.replace(/^[^\p{L}]+/u, ""))));
  const hasHeadingTitle = lines.slice(0, firstHead < 0 ? undefined : firstHead).some((l) => /^#+\s/.test(l));
  let intro = "";
  let notes = "";
  let gap = false; // Whether there's been a blank line since the last one kept
  // Lines of the introduction run on, since they may only be wrapped. Notes are often lists.
  const write = (body: string) => {
    if (section === "intro") intro += (intro && (gap ? "\n\n" : /^(-|###|\d+\.) /.test(body) ? "\n" : " ")) + body;
    else notes += (notes && (gap ? "\n\n" : "\n")) + body;
    gap = false;
  };
  let section: Section = "intro";
  let group = ""; // "For the sauce", within the ingredients
  let title = ""; // Heading waiting for its step
  let numbered = false;

  const add = (body: string, item: boolean, number: boolean) => {
    if (section === "ingredients") {
      r.ingredients.push(tidyIngredient(group ? `${body} (${group})` : body));
    } else if (section === "steps") {
      const last: Step | undefined = r.steps.at(-1);
      // Under numbered steps, a line without a number carries on the step above.
      if (last && numbered && !item && !title) last.text += ` ${body}`;
      else {
        const lead = body.match(/^([^.:!?]{3,60})[.:]\s+(.{15,})$/);
        // "**Sear the chicken:** Heat the oil…"
        r.steps.push(lead && !title && leadIsBold ? { title: lead[1], text: lead[2] } : { title, text: body });
        title = "";
      }
      numbered ||= number;
    } else write(formatted);
  };
  let leadIsBold = false;
  let formatted = ""; // The line with its Markdown, which descriptions can show

  for (const [i, line] of lines.entries()) {
    gap ||= spaced.has(i);
    if (/^([-*_=]\s*){3,}$/.test(line)) {
      // A rule after the steps sets off closing remarks; the next heading says otherwise if not.
      if (section === "steps" && r.steps.length) section = "notes";
      continue;
    }
    const [, hashes, bullet, number, rest] = line.match(/^(#+\s*)?(?:((?:[-*–]\s+|[•▢☐◦]\s*)(?:\[[ x]?\]\s*)?)|(?:step\s*)?(\d+)\s*(?:[.):]|\s-)\s+)?(.*)$/i)!;
    if (!rest && !number) continue;
    const allBold = /^(\*\*|__)[^*_]+\1:?$/.test(rest);
    leadIsBold = /^(\*\*|__)[^*_]+([.:]\1|\1:)/.test(rest);
    const body = plain(rest).replace(PICTURES, "");
    formatted = (hashes ? "### " : bullet ? "- " : number ? `${number}. ` : "") + rest.replace(PICTURES, "");
    if (!body || CHAT.test(body) && !hashes && section !== "ingredients" && !number) continue;

    const item = Boolean(bullet || number);
    if (section !== "steps" && section !== "ingredients" && readFacts(body, r)) continue;

    // "Ingredients", "Ingredients (serves 4):" or "Directions: Mix it all."
    const [, name, inline] = body.match(/^([^:]{3,50}?):\s*(.+)$/) ?? [, body.replace(/:$/, "")];
    const head = (hashes || !item) && name!.length <= 50 && (hashes || allBold || leadIsBold || inline || name!.split(" ").length <= 5 || /[:)]$/.test(body))
      ? HEADS.find(([, words]) => words.test(name!)) : undefined;
    if (section === "steps" && r.steps.length && !item && AFTER.test(body) && body.length <= 80 && !/\.$/.test(body)) {
      section = "notes";
      title = "";
      write(formatted);
      continue;
    }
    if (head && !(inline && head[0] === "ingredients" && readFacts(body, r))) {
      section = head[0];
      group = title = "";
      const extra = name!.match(/\((.+)\)$/);
      if (extra) readFacts(extra[1], r);
      if (section === "notes" && !/^(notes?|tips?)$/i.test(name!)) write(inline ? formatted : `${name}:`);
      else if (inline) add(inline, false, false);
      continue;
    }

    const isHeading = Boolean(hashes) || allBold || (!item && /:$/.test(body) && body.length <= 60) || (section === "ingredients" && /:$/.test(body));
    if (section === "intro" && !r.title && (hashes || !hasHeadingTitle)) {
      r.title = body.replace(/^(recipe|title)\s*:\s*/i, "").replace(/:$/, "");
    } else if (isHeading && section === "ingredients") {
      const g = body.replace(/:$/, "").replace(/\s*ingredients$/i, "");
      group = /^(main|optional)$/i.test(g) ? (/^o/i.test(g) ? "optional" : "") : /^for\b/i.test(g) ? g.replace(/^F/, "f") : `for the ${g.replace(/^the /i, "").toLowerCase()}`;
    } else if (isHeading && section === "steps") {
      title = body.replace(/^step\s*\d+\s*[:.–-]?\s*/i, "").replace(/:$/, "");
      if (number) numbered = false; // The lines under "1. **Make the sauce**" are its steps.
    } else if (!isHeading || section === "notes") add(body, item, Boolean(number));
  }
  if (title) r.steps.push({ title: "", text: title });

  r.description = [intro, notes && `Notes:\n${notes}`].filter(Boolean).join("\n\n");
  r.ingredients = withoutLabels(r.ingredients);
  r.steps = withHeadings(r.steps);
  r.nutrition = caloriesIn(text);
  r.type ||= guessType("", r.title);
  return r;
}

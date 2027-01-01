// Finds the lists of ingredients in a step, such as "Whisk the flour, sugar and salt", so that tapping it can show each on
// a line of its own to check off. The words stay as they are: public/style.css only lays the pieces out another way.
//
// A string of things to do ("add the garlic, stir in the cream, and serve the rice") isn't a list, and is left alone.

/** A piece of the text as it is, an ingredient, or what's only needed between them while they're in a sentence. */
export type SplitPiece = string | { part: string } | { joiner: string };

// Salt and pepper come up in most steps, and alone aren't worth a list.
const SEASONING = /^(?:\P{L}*(?:kosher|sea|black|ground|freshly|salt|the|and|pepper))+\P{L}*$/iu;
// The marks are explained in src/amounts.ts. Here each marked thing becomes a run of one letter, as long as it was, so
// that places stay right: N for an ingredient, P for what's in brackets, Q for an amount, T for a temperature.
const run = (letter: string) => (s: string) => letter.repeat(s.length);
const outline = (text: string) => text
  .replace(/\u0001[^\u0003]*\u0003/g, run("\ue000"))
  .replace(/\u0010?\u0006[^\u0006\u0007]*\u0007\u0011?/g, run("\ue000"))
  .replace(/\u0012[^\u0013]*\u0013/g, run("\ue003"))
  .replace(/\((?:[^()]|\([^()]*\))*\)/g, run("\ue001"))
  .replace(/\u000e[^\u000f]*\u000f/g, run("\ue002"))
  .replace(/[\u0001-\u0008\u000e-\u0013]/g, "\ue000");
const [N, P, Q] = ["\ue000+", "\ue001+", "\ue002+"];

const THE = "(?:the|your|both|all(?: of)?(?: the)?)";
const COUNT = `(?:${Q}|[\\d¼½¾⅓⅔⅛⅜⅝⅞./–-]+|an?|one|two|three|four|half|most|some|about)`;
const UNIT = "(?:cups?|tablespoons?|tbsps?\\.?|teaspoons?|tsps?\\.?|ounces?|oz\\.?|pounds?|lbs?\\.?|grams?|g|kg|ml|cloves?|cans?|sticks?|sprigs?|pinch(?:es)?|drizzle|dash|splash|handful|squeeze|juice|zest|rest|half|heaping|scant)";
const LIKE = "(?:remaining|reserved|rest|fresh(?:ly)?|dried|ground|whole|large|small|medium|extra|warm|cold|hot|room[- ]temperature|raw|ripe|kosher|sea|black|white|red|green|yellow|brown|dark|light|sweet|plain|thinly|finely|roughly|coarsely|lightly|as much|up to|(?!add)[a-z]{3,}ed|frozen|beaten)";
const BEFORE = `(?:(?:${COUNT}|${UNIT}|${LIKE}|of|${THE})\\s+)*`;
const AFTER = `(?:\\s*${P})?(?:\\s+as you['’]d like)?`;
const NAMED = `${BEFORE}${N}(?:\\s+(?:or|&)\\s+${BEFORE}${N})?${AFTER}`;
// These have no name in the ingredients: "a drizzle of olive oil", "2 tablespoons of water".
const END = "(?=\\s*(?:[,.;]|$)|\\s+and\\s)";
const POURED = `(?:${Q}|${COUNT}\\s+${UNIT}|as much)\\s+of\\s+(?:the\\s+)?(?:[a-z]+\\s+[a-z]+${AFTER}${END}|[a-z]+${AFTER})`;
// Nor does what you made earlier: "the cooked onions".
const MADE = `(?:the|your|reserved|cooked|chopped|remaining)\\s+(?:[a-z-]+\\s+){0,2}[a-z-]+${AFTER}${END}`;
const ONE = `(?:${NAMED}|${POURED}|${MADE})`;
const JOIN = "(?:\\s*[,;]\\s*(?:and|&|plus|then)?\\s*|\\s+(?:and|&|plus)\\s+)";
const LIST = new RegExp(`(?<![\\p{L}\\d])${ONE}(?:${JOIN}${ONE})+(?![\\p{L}\\d])`, "giu");

export function splitList(text: string): SplitPiece[] {
  const seen = outline(text);
  const out: SplitPiece[] = [];
  let at = 0;
  const upTo = (to: number, as: "text" | "part" | "joiner") => {
    const s = text.slice(at, to);
    if (s) out.push(as === "text" ? s : as === "part" ? { part: s } : { joiner: s });
    at = to;
  };
  for (const list of seen.matchAll(LIST)) {
    const joins = [...list[0].matchAll(new RegExp(JOIN, "giu"))];
    if (SEASONING.test(text.slice(list.index, list.index + list[0].length).replace(/\([^()]*\)/g, "")) || (list[0].match(new RegExp(N, "g")) ?? []).length < 2) continue;
    // "until the chicken, peppers and onions are browned"
    const sentence = seen.slice(0, list.index).split(/[.;!?]\s/).at(-1)!;
    if (/\b(?:until|once|when|if|while|after)\b[^,]*$/i.test(sentence) || /^\s+(?:is|are|has|have|should|will|can)\b/i.test(seen.slice(list.index + list[0].length))) continue;
    upTo(list.index, "text");
    joins.push(Object.assign([""], { index: list[0].length }) as unknown as RegExpExecArray);
    for (const join of joins) {
      // "the flour" is only "flour" on a line of its own.
      const article = /^(?:the|your)\s+/iu.exec(seen.slice(at));
      if (article) upTo(at + article[0].length, "joiner");
      upTo(list.index + join.index, "part");
      upTo(at + join[0].length, "joiner");
    }
    // The comma or full stop after the last.
    const end = /^\s*[,.;]\s*/.exec(seen.slice(at));
    if (end) upTo(at + end[0].length, "joiner");
  }
  upTo(text.length, "text");
  return out;
}

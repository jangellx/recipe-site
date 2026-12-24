// What's in one serving, from schema.org's NutritionInformation or Blue Apron's own nutrition panel.

/** Each fact: its name, unit, what schema.org calls it, and what Blue Apron does. */
export const FACTS = {
  calories: ["Calories", "", "calories", "calories"],
  fat: ["Fat", "g", "fatContent", "total_fat"],
  saturated: ["Saturated fat", "g", "saturatedFatContent", "saturated_fat"],
  trans: ["Trans fat", "g", "transFatContent", "trans_fat"],
  cholesterol: ["Cholesterol", "mg", "cholesterolContent", "cholesterol"],
  sodium: ["Sodium", "mg", "sodiumContent", "sodium"],
  carbs: ["Carbohydrates", "g", "carbohydrateContent", "total_carbohydrate"],
  fiber: ["Fiber", "g", "fiberContent", "dietary_fiber"],
  sugar: ["Sugar", "g", "sugarContent", "total_sugars"],
  added: ["Added sugar", "g", "", "added_sugars"],
  protein: ["Protein", "g", "proteinContent", "protein"],
  potassium: ["Potassium", "mg", "", "potassium"],
} as const;
export type Nutrition = Partial<Record<keyof typeof FACTS, number>>;
const NAMES = Object.keys(FACTS) as (keyof typeof FACTS)[];

/** "710 calories", "28g" or 28 as a number in the fact's own unit. */
function amount(value: unknown, unit: string): number | undefined {
  const [, digits, said] = String(value ?? "").replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(/(\d),(\d)/, "$1.$2").match(/^\D{0,20}?(\d+(?:\.\d+)?)\s*(\p{L}*)/u) ?? [];
  if (!digits) return;
  let n = Number(digits);
  if (!unit && /^kj|^kilojoule/i.test(said)) n /= 4.184;
  if (unit === "mg" && /^g(rams?)?$/i.test(said)) n *= 1000;
  if (unit === "g" && /^(mg|milligrams?)$/i.test(said)) n /= 1000;
  return n < 100_000 ? Math.round(n * (unit ? 10 : 1)) / (unit ? 10 : 1) : undefined;
}

/** Reads either kind, leaving out what isn't there. */
export function readNutrition(value: unknown): Nutrition {
  const from = (Array.isArray(value) ? value[0] : value) as Record<string, unknown> | null;
  if (!from || typeof from !== "object") return {};
  return Object.fromEntries(NAMES.flatMap((name) => {
    const [, unit, theirs, blueApron] = FACTS[name];
    const n = amount(from[theirs] ?? from[blueApron], unit);
    // No calories at all means nobody worked them out.
    return n === undefined || (name === "calories" && !n) ? [] : [[name, n]];
  }));
}

/** For HomeView and anything else that reads recipe data. */
export function toSchema(n: Nutrition | undefined) {
  const facts = NAMES.flatMap((name) => (n?.[name] !== undefined && FACTS[name][2] ? [[FACTS[name][2], `${n[name]} ${FACTS[name][1] || "calories"}`]] : []));
  return facts.length ? { "@type": "NutritionInformation", ...Object.fromEntries(facts) } : undefined;
}

export const nutritionList = (n: Nutrition | undefined): [string, string][] =>
  NAMES.flatMap((name) => (n?.[name] === undefined ? [] : [[FACTS[name][0], `${n[name].toLocaleString("en-US")}${FACTS[name][1] && ` ${FACTS[name][1]}`}`] as [string, string]]));

/** The calories a pasted recipe mentions: "Calories: 320" or "about 320 kcal per serving". */
export function caloriesIn(text: string): Nutrition {
  const [, after, before] = text.match(/\bcalories(?:\s+per\s+\p{L}+)?\W{0,6}(?:about |approx\w*\.? |~)?(\d[\d,]*)|(\d[\d,]*)\s*(?:k?cal(?:ories)?)\b(?=\s*(?:per|each|\/|a serving))/iu) ?? [];
  return readNutrition({ calories: after ?? before });
}

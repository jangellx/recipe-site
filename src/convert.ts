// The other way to measure an ingredient, for tapping: "1 cup flour" is about 120 g, and "2 oz shredded
// cheddar" is about ½ cup. It depends on the ingredient, so one that isn't in the table gets nothing.
//
// Cup weights are from King Arthur Baking's ingredient weight chart, and otherwise from the USDA's
// "Nutritive Value of Foods" (Home and Garden Bulletin 72). A few, marked "similar", are judged from
// something in those that's much the same.
import { NUMBER, parse, show } from "./scale.ts";
import { chooseUnits } from "./units.ts";

/**
 * The end of an ingredient's name, what a cup of it weighs in grams, and how it's cut to fit in a cup.
 * The first match wins, and 0 means unknown, for things the more general ones below would get wrong.
 */
const CUPS: [RegExp, number, string?][] = [
  // Flour and other dry baking ingredients
  [/almond flour$/, 96], [/(?:whole[- ]wheat|wholemeal) flour$/, 113],
  [/(?:rice|coconut|oat|rye|corn|chickpea|gram|tapioca|potato|semolina|buckwheat|spelt|cassava|nut|quinoa|barley|masa|free) flour$/, 0], [/\bflour$/, 120],
  [/corn ?starch$/, 112], [/cornmeal$/, 138], [/cocoa(?: powder)?$/, 84],
  [/baking powder$/, 192], [/(?:baking soda|bicarbonate of soda)$/, 288], [/cream of tartar$/, 144], [/yeast$/, 144],
  // Kosher and sea salt can weigh half as much as table salt, so those need a brand.
  [/diamond crystal\b.*$/, 128], [/morton\b.*kosher.*$/, 256], [/(?:kosher|sea|flak[ey]+|coarse|rock|pickling|celery|garlic|onion|seasoned|epsom)\b.*\bsalt$/, 0], [/\bsalt$/, 288],
  // Sugar and syrup
  [/(?:powdered|confectioners|icing) sugar$/, 113], [/brown sugar$/, 213], [/(?:coconut|pearl|palm|date|maple|turbinado|demerara|raw|sanding|cinnamon) sugar$/, 0], [/\bsugar$/, 198],
  [/honey$/, 336], [/pomegranate molasses$/, 0], [/molasses$/, 340], [/(?:maple|corn) syrup$/, 312],
  [/(?:\bjam|jelly|preserves|marmalade|fig spread)$/, 340],
  // Butter and oil
  [/(?:peanut|almond|cashew|sunflower|nut) butter$/, 270], [/(?:apple|cocoa|cookie|pumpkin|body|vegan) butter$/, 0], [/(?:\bbutter|margarine)$/, 227],
  [/shortening$/, 184], [/\blard$/, 205], [/coconut oil$/, 0], [/\boil$/, 218],
  // Milk, cream and cheese
  [/(?:condensed|evaporated|powdered|dry|dried|malted|coconut) milk(?: powder)?$/, 0], [/(?:butter)?milk$/, 227],
  [/(?:ice|whipped|coconut|clotted) cream$/, 0], [/(?:\bcream|half[- ]and[- ]half|half & half|creme fraiche)$/, 227], [/(?:yogh?urt|labneh|tzatziki|mascarpone|ricotta|cream)(?: cheese)?$/, 227],
  [/(?:parmesan|parmigiano[- ]reggiano|pecorino(?: romano)?|romano|asiago)(?: cheese)?$/, 100, "grated"], [/feta(?: cheese)?(?: crumbles)?$/, 114, "crumbled"],
  [/fresh mozzarella(?: cheese)?$/, 0], [/(?:cheddar|jack|mozzarella|swiss|fontina|gouda|gruyere|provolone|mexican)(?: cheese)?(?: blend)?$/, 113, "shredded"],
  // Nuts, fruit and grains
  [/(?:sliced|slivered|flaked) almonds$/, 86], [/ground almonds$/, 0], [/almonds$/, 142], [/walnuts$/, 113, "chopped"], [/pecans$/, 114, "chopped"], [/hazelnuts$/, 115, "chopped"],
  [/(?:chocolate|butterscotch|peanut butter|white|baking) (?:chips|morsels)$/, 170], [/raisins$/, 149], [/dried cranberries$/, 114], [/blueberries$/, 155],
  [/(?:shredded|desiccated) coconut$/, 85], [/(?:steel[- ]cut|irish) oats$/, 0], [/\boats$/, 89], [/cooked .*(?:rice|quinoa)$/, 0], [/(?:white|long[- ]grain|basmati|jasmine) rice$/, 198], [/quinoa$/, 177],
  [/panko(?: bread ?crumbs)?$/, 50], [/(?:fresh|soft) bread ?crumbs$/, 0], [/bread ?crumbs$/, 112], [/graham cracker crumbs$/, 100], [/crushed (?:vanilla )?wafers$/, 100], // Wafers: similar
  [/sesame seeds$/, 142], [/poppy seeds$/, 144], [/applesauce$/, 255], [/pumpkin(?: puree)?$/, 227],
  // Vegetables, chicken and beans
  [/(?:dried|fried|crispy|caramelized|pearl|frozen|cooked|canned|baby) (?:\w+ )?(?:onions?|carrots?|spinach|broccoli|mushrooms?|celery|cabbage|corn)$/, 0],
  [/(?:shredded|grated) carrots?$/, 99], [/cabbage (?:and|&) carrots?$/, 70, "shredded"], [/cabbage$/, 70, "shredded"], [/carrots?$/, 142, "chopped"], [/broccoli(?: florets)?$/, 88, "chopped"],
  [/(?:scallions?|green onions?|spring onions?)$/, 64, "sliced"], [/onions?$/, 142, "chopped"], [/(?:pickled|roasted|dried) .*peppers?$/, 0], [/(?:bell|sweet) peppers?$/, 142, "chopped"], [/celery$/, 120, "chopped"],
  [/(?:grape|cherry|plum|roma|ripe) tomatoes$/, 180, "chopped"], [/cucumbers?$/, 110, "sliced"], [/dried .*mushrooms?$/, 0], [/mushrooms$/, 78, "sliced"], [/\bspinach$/, 30], [/(?<!pop)\bcorn(?: kernels)?$/, 152], [/olives$/, 142, "sliced"], [/(?:minced|chopped) garlic$/, 224],
  [/cooked .*chicken(?: breasts?)?$/, 140, "chopped"], [/(?:cooked|canned) (?:black|pinto|kidney) beans$/, 172],
  // Sauces, and things that are mostly water
  [/water$/, 237], [/(?:broth|stock)$/, 240], [/juice$/, 240], [/vinegar$/, 239], [/(?:\bwine|\brum|bourbon|brandy|vodka|whiske?y|tequila)$/, 235], [/extract$/, 224], // Drinks: similar
  [/(?:dry|ground|powdered)\b.*mustard$/, 0], [/mustard$/, 240], [/(?:ketchup|catsup)$/, 240], [/mayo(?:nnaise)?$/, 226], [/salsa$/, 256], [/hummus$/, 224], [/tomato paste$/, 262], [/tomato puree$/, 250],
  [/(?:tomato|chile|chili|pepper|hot|tomatillo[- ]\w+|enchilada|marinara|pasta|pizza|soy|barbecue|bbq) sauce$/, 250],
  [/(?:pesto|guacamole)$/, 230], [/(?:harissa|chipotle|chile|chili|curry)(?: \w+)? paste$/, 250], // Similar
  // Spices the bulletin has
  [/cinnamon$/, 96], [/paprika$/, 96], [/black pepper$/, 96], [/onion powder$/, 96], [/garlic powder$/, 144], [/chil[ei] powder$/, 144], [/curry powder$/, 96],
];

const SPOONS: [RegExp, number][] = [[/^cup/, 48], [/^(?:tbsp|tablespoon)/, 3], [/^(?:tsp|teaspoon)/, 1], [/^fl/, 6], [/^stick/, 24], [/^pint/, 96], [/^quart/, 192], [/^gallon/, 768], [/^(?:ml|millilit)/, 0.2029], [/^l/, 202.9]];
const WEIGHTS: [RegExp, number][] = [[/^(?:kg|kilo)/, 1000], [/^g/, 1], [/^(?:oz|ounce)/, 28.35], [/^(?:lb|pound)/, 453.6]];
const UNIT = "cups?|tablespoons?|tbsps?|teaspoons?|tsps?|fluid ounces?|fl\\.? oz|pints?|quarts?|gallons?|sticks?|millilit(?:er|re)s?|lit(?:er|re)s?|ml|kilograms?|grams?|kg|ounces?|oz|pounds?|lbs?|[gl]";
const ONE = `${NUMBER}(?:\\s*(?:-|–|—|to|or)\\s*${NUMBER})?\\s*(?:${UNIT})\\b\\.?`;
const ABOUT = "(?:(?:about|approx\\.?|approximately|roughly)\\s+)?";
const MEASURE = `${ABOUT}${ONE}(?:\\s*(?:\\+|plus)\\s*${ONE})*`;
const PART = new RegExp(`(${NUMBER})(?:\\s*(?:-|–|—|to|or)\\s*(${NUMBER}))?\\s*(${UNIT})\\b`, "giu");
// "8 oz each" and "2 oz packets" are the size of a thing, not how much to use.
const NOT_SIZE = "(?!\\s*(?:\\(?\\s*(?:each|apiece)\\b|cans?\\b|jars?\\b|packages?\\b|packets?\\b|bags?\\b|bottles?\\b|box(?:es)?\\b|tins?\\b|cartons?\\b|containers?\\b))";
const LEADING = new RegExp(`^(\\s*)(${MEASURE})${NOT_SIZE}(?=\\s)(.*)$`, "iu");
const TRAILING = new RegExp(`^(\\s*\\p{L}[^\\d,]*\\s)(${MEASURE})(\\s*(?:,.*)?)$`, "iu");
const INSIDE = new RegExp(`(?<![\\d/.\\p{L}-]|\\d\\s)(${MEASURE})${NOT_SIZE}(?=\\s+([^.,;:()\u0001-\u0005]+))`, "giu");

// A name ends at one of these: "sugar together in a bowl", "butter at room temperature".
const AFTER = /\s+(?:in|into|to|together|and then|with|on|onto|over|at|for|from|until|per|each|evenly|plus|cut|beaten|mixed|of the|all|by|as|if|while)\b.*$/i;
const STATE = /\s+(?:softened|melted|divided|chopped|diced|minced|sliced|sifted|packed|cooled|thawed|drained|rinsed|peeled|cubed|optional|warmed|chilled|toasted|cold|mixture)$/i;

type Food = { cup: number; cut: string };
function find(words: string): Food | null {
  let name = words.replace(/[\u0000-\u001f]/g, "").replace(/\([^()]*\)/g, " ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’®™]/g, "").replace(/[,;:(].*$/, "").replace(AFTER, "").replace(/\s+/g, " ").trim();
  if (/\smixture$/.test(name)) return null;
  const said = name;
  while (STATE.test(name)) name = name.replace(STATE, "");
  // "Butter or oil" only when it hardly matters which.
  const foods = name.split(/\s+(?:or|and\/or)\s+/).map((n) => CUPS.find(([end]) => end.test(n)));
  const [first] = foods;
  if (!first?.[1] || foods.some((f) => !f?.[1] || Math.abs(f[1] / first[1] - 1) > 0.1)) return null;
  // Two foods in one line, such as "salt and pepper".
  if (/\s(?:and|&)\s/.test(name) && !/half (?:and|&) half|cabbage (?:and|&)|\bcheese|\bpaste|\bsauce|butter$|blend$|jack/.test(name)) return null;
  const cut = /\b(?:chopped|diced|minced|sliced|shredded|grated|crumbled|crumbles|pulled|florets|sticks)\b/.test(said) ? "" : first[2] ?? "";
  return { cup: first[1], cut };
}

const range = (low: string, high: string) => (low === high ? low : `${low}–${high}`);
function weigh(grams: number): string {
  return String(grams < 10 ? Math.max(0.5, Math.round(grams * 2) / 2) : grams < 100 ? Math.round(grams) : Math.round(grams / 5) * 5);
}
/** To the nearest size there's a cup or spoon for. */
function fill(teaspoons: number): [string, string] {
  if (teaspoons < 2.9) return [show(Math.max(0.25, Math.round(teaspoons * 4) / 4)), "tsp"];
  if (teaspoons < 11.2) return [show(Math.round((teaspoons / 3) * 2) / 2), "tbsp"];
  const cups = teaspoons / 48;
  const whole = Math.floor(cups);
  const part = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1].reduce((a, b) => (Math.abs(b - (cups - whole)) < Math.abs(a - (cups - whole)) ? b : a));
  return [show(whole + part), whole + part > 1.01 ? "cups" : "cup"];
}

/** "1 cup" of flour as "about 120 g", or "" when it can't be told. */
export function estimate(amount: string, name: string): string {
  const food = find(name);
  if (!food || !new RegExp(`^${MEASURE}$`, "iu").test(amount.trim())) return "";
  let [low, high, weight] = [0, 0, false];
  const parts = [...amount.matchAll(PART)];
  for (const [i, [, a, b, u]] of parts.entries()) {
    const unit = u.toLowerCase();
    const by = WEIGHTS.find(([re]) => re.test(unit));
    if (i && Boolean(by) !== weight) return "";
    weight = Boolean(by);
    const size = (by ?? SPOONS.find(([re]) => re.test(unit)))![1];
    low += parse(a) * size;
    high += parse(b ?? a) * size;
  }
  if (!low) return "";
  if (!weight) return `about ${range(weigh((low / 48) * food.cup), weigh((high / 48) * food.cup))} g`;
  if ((low / food.cup) * 48 < 0.2) return "";
  const [from, to] = [fill((low / food.cup) * 48), fill((high / food.cup) * 48)];
  return `about ${from[1] === to[1] || (/cup/.test(from[1]) && /cup/.test(to[1])) ? `${range(from[0], to[0])} ${to[1]}` : `${from.join(" ")}–${to.join(" ")}`}${food.cut && ` ${food.cut}`}`;
}

// A tappable amount, between characters no recipe has: what's shown, then the other way to say it.
// src/amounts.ts puts the same second part in the amounts it adds.
const [OPEN, OTHER, CLOSE] = ["\u000e", "\u0008", "\u000f"];
const tappable = (amount: string, other: string) => (other ? `${OPEN}${amount}${OTHER}${other}${CLOSE}` : amount);
/** An amount with its other measurement, for inside a mark that src/amounts.ts makes. */
export const withOther = (amount: string, other: string) => (other ? `${amount}${OTHER}${other}` : amount);
/** Leaves out the other measurements, for working out how long a text looks. */
export const withoutOthers = (text: string) => text.replace(/\u0008[^\u0005\u000f]*/g, "");

const split = (line: string) => {
  const lead = LEADING.exec(line);
  if (lead) return { before: lead[1], amount: lead[2], after: lead[3], name: lead[3].replace(/^\s*(?:\([^()]*\)\s*)?(?:of\s+)?/i, "") };
  const trail = TRAILING.exec(line);
  return trail && { before: trail[1], amount: trail[2], after: trail[3], name: trail[1] };
};

/** The other measurement a recipe gives itself, which beats an estimate. `line` has every measurement still in it. */
export function given(line: string, units: string): string {
  const [shown, other] = [units, units ? "" : "weight"].map((u) => split(chooseUnits(line, u))?.amount.trim());
  return shown && other && shown !== other ? other : "";
}

/** Makes an ingredient's amount tappable. `now` is the ingredient as shown, with any swap src/swaps.ts marked. */
export function markIngredient(now: string, own: string): string {
  const swap = /^(\u0001[^\u0002]*\u0002)([^\u0003]*)(\u0003)$/.exec(now);
  if (swap) return swap[1] + markIngredient(swap[2], "") + swap[3];
  const at = split(now);
  return at ? at.before + tappable(at.amount, own || estimate(at.amount, at.name)) + at.after : now;
}

/** Makes the amounts a step gives in its own words tappable. */
export const markStep = (text: string) =>
  text.split(/(\u0004[^\u0005]*\u0005)/).map((part) => (part[0] === "\u0004" ? part : part.replace(INSIDE, (all, amount, after) => tappable(amount, estimate(amount, after.replace(/^of\s+(?:the\s+)?/i, "").replace(/\s+and\s.*$/i, "")))))).join("");

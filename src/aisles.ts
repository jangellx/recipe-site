// Which part of the shop an ingredient is in, for grouping the shopping list. It goes by the last food named,
// as in convert.ts: "tomato sauce" is a sauce, not a vegetable. What it doesn't know goes under Other.

export const AISLES = ["Produce", "Meat & Seafood", "Dairy & Eggs", "Bread & Bakery", "Pasta, Rice & Grains", "Cans & Jars", "Oils, Sauces & Condiments", "Spices & Seasonings", "Baking", "Snacks & Sweets", "Frozen", "Drinks", "Household", "Other"] as const;
export type Aisle = (typeof AISLES)[number];

const FOODS: Partial<Record<Aisle, string>> = {
  "Produce": `apple, apricot, arugula, asparagus, avocado, banana, basil, bean sprout, beet, bell pepper, berry, blackberry, blueberry, bok choy, broccoli, broccolini, brussels sprout,
    cabbage, cantaloupe, carrot, cauliflower, celery, chard, cherry, chile, chili, chive, cilantro, corn, cranberry, cucumber, dill, eggplant, endive, fennel, fig, garlic, ginger, grape, grapefruit,
    green bean, green onion, herb, jalapeno, kale, leek, lemon, lemongrass, lettuce, lime, mango, melon, mint, mushroom, nectarine, okra, onion, orange, oregano, parsley, parsnip, pea, peach, pear,
    pepper, pineapple, plum, pomegranate, potato, pumpkin, radicchio, radish, raspberry, rhubarb, romaine, rosemary, sage, salad, scallion, shallot, slaw, snap pea, spinach, sprout, squash, strawberry,
    sweet potato, swiss chard, tarragon, thyme, tomatillo, tomato, turnip, watercress, watermelon, yam, zucchini, zest`,
  "Meat & Seafood": `anchovy fillet, bacon, beef, brisket, bratwurst, chicken, chop, chorizo, chuck, clam, cod, crab, duck, fillet, fish, flounder, halibut, ham, kielbasa, lamb, lobster, meatball, mince, mussel, pancetta,
    pepperoni, pork, prosciutto, ribs, roast, salami, salmon, sausage, scallop, shrimp, sirloin, steak, swordfish, tenderloin, thigh, breast, drumstick, tilapia, trout, turkey, veal`,
  "Dairy & Eggs": `butter, buttermilk, cheddar, cheese, cheese blend, cream, creme fraiche, crème fraîche, egg, feta, fontina, ghee, gouda, gruyere, gruyère, half-and-half, half and half, halloumi, labneh, margarine, mascarpone, milk,
    monterey jack, mozzarella, parmesan, parmigiano-reggiano, pecorino, provolone, queso, ricotta, sour cream, cream cheese, tofu, tzatziki, yogurt, yoghurt, hummus, guacamole, egg yolk, egg white, yolk`,
  "Bread & Bakery": "bagel, baguette, bread, brioche, bun, ciabatta, croissant, english muffin, flatbread, focaccia, naan, pita, roll, sourdough, tortilla",
  "Pasta, Rice & Grains": `barley, bucatini, bulgur, cereal, couscous, farro, fettuccine, gnocchi, granola, lasagna, lentil, linguine, macaroni, noodle, oat, oatmeal, orzo, pasta, penne, polenta, quinoa, ramen, rice, rigatoni,
    spaghetti, vermicelli, ziti`,
  "Cans & Jars": `applesauce, artichoke heart, bean, black bean, bouillon, broth, caper, chickpea, coconut milk, evaporated milk, garbanzo, jam, jelly, marinara, olive, peanut butter, almond butter, pickle, preserves, fig spread,
    sauerkraut, stock, sun-dried tomato, tahini, tomato paste, tomato puree, tomato sauce, crushed tomato, diced tomato, tuna, pickled jalapeno, pickled pepper, roasted red pepper, pumpkin puree, falafel mix`,
  "Oils, Sauces & Condiments": `aioli, dressing, fish sauce, glaze, gochujang, harissa, honey, hot sauce, ketchup, maple syrup, mayo, mayonnaise, mirin, miso, mustard, oil, paste, pesto, relish, salsa, sauce, sambal, soy sauce, sriracha,
    syrup, tamari, vinegar, worcestershire`,
  "Spices & Seasonings": `allspice, bay leaf, bay leaves, black pepper, caraway, cardamom, cayenne, cayenne pepper, chile powder, chili powder, chili flake, cinnamon, clove, coriander, cumin, curry powder, garlic powder, garlic salt,
    italian seasoning, nutmeg, onion powder, paprika, pepper flake, peppercorn, rub, saffron, salt, seasoning, sesame seed, spice, spice blend, sumac, turmeric, white pepper, za'atar, msg`,
  "Baking": `almond extract, almond flour, baking powder, baking soda, breadcrumb, bread crumb, butterscotch chip, chocolate, chocolate chip, cocoa, cocoa powder, condensed milk, corn starch, corn syrup, cornmeal, cornstarch, dried cranberry,
    extract, flour, food coloring, gelatin, marshmallow, molasses, panko, phyllo, pie crust, powder, raisin, semolina, shortening, sprinkle, sugar, vanilla, vanilla bean, yeast, almond, cashew, coconut, hazelnut, nut, peanut, pecan,
    pine nut, pistachio, walnut`,
  "Snacks & Sweets": "candy, candy kiss, chip, chocolate kiss, cookie, cracker, graham cracker, kiss, pretzel, tortilla chip, wafer",
  "Frozen": "ice cream, puff pastry, sorbet, tater tot",
  "Drinks": "ale, beer, bourbon, brandy, cider, coffee, cola, espresso, juice, rum, sherry, tea, tequila, vermouth, vodka, whiskey, wine",
  "Household": "aluminum foil, aluminum tray, foil, muffin liner, napkin, paper towel, parchment, parchment paper, plastic wrap, skewer, toothpick, tray",
};

const singular = (word: string) => word.replace(/^(potato|tomato|mango)es$/, "$1").replace(/ies$/, "y").replace(/(?<=ch|sh)es$/, "").replace(/(?<![su'])s$/, "");
const words = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'").match(/[a-z'-]+/g)?.map(singular) ?? [];

const TABLE = new Map(Object.entries(FOODS).flatMap(([aisle, list]) => list.split(",").map((food) => [words(food).join(" "), aisle as Aisle] as const)));
const LONGEST = 3; // Words in a food's name

export function aisleOf(ingredient: string): Aisle {
  const text = ingredient.replace(/\([^()]*\)/g, " ");
  // What's after a comma is how it's cut, unless the name is there, as in "boneless, skinless chicken".
  for (const part of [text.split(",")[0], text]) {
    const all = words(part.replace(/\b(?:or|for|cut into|such as|to taste)\b.*$/i, ""));
    for (let end = all.length; end > 0; end--) {
      for (let size = Math.min(LONGEST, end); size > 0; size--) {
        const food = all.slice(end - size, end).join(" ");
        const aisle = TABLE.get(food);
        if (!aisle) continue;
        // "Pepper" after nothing, or after salt, is the spice.
        if (food === "pepper" && (end === 1 || /^(?:salt|and|ground|cracked|tsp|teaspoon)$/.test(all[end - 2]))) return "Spices & Seasonings";
        if (food === "clove" && all.includes("garlic")) return "Produce";
        if (all.includes("frozen")) return "Frozen";
        if (aisle === "Produce" && all.some((w) => /^(?:dried|ground|powdered)$/.test(w))) return "Spices & Seasonings";
        if (aisle === "Produce" && /\b(?:cans?|canned|jars?|pickled)\b/i.test(text)) return "Cans & Jars";
        return aisle;
      }
    }
  }
  return "Other";
}

/** The list in the order of the aisles. Within one, it stays as it was. */
export function byAisle<T extends { text: string }>(items: T[]): { aisle: Aisle; items: T[] }[] {
  const placed = items.map((item) => ({ item, aisle: aisleOf(item.text) }));
  return AISLES.map((aisle) => ({ aisle, items: placed.filter((p) => p.aisle === aisle).map((p) => p.item) })).filter((g) => g.items.length);
}

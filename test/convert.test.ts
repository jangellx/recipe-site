import { test } from "node:test";
import assert from "node:assert/strict";
import { amountPieces, plainAmounts, withAmounts } from "../src/amounts.ts";
import { estimate, given, markIngredient } from "../src/convert.ts";
import { chooseUnits } from "../src/units.ts";
import { applySwaps } from "../src/swaps.ts";

/** What tapping an ingredient's amount shows, or nothing if it can't be tapped. */
const tap = (line: string, units = "") =>
  amountPieces(markIngredient(chooseUnits(line, units), given(line, units))).flatMap((p) => (typeof p === "string" ? [] : [`${p.amount} = ${p.other}`])).join();

test("estimates weights and volumes", () => {
  for (const [line, both] of [
    ["2 cups all-purpose flour", "2 cups = about 240 g"], ["1 cup packed brown sugar", "1 cup = about 215 g"], ["½ cup butter, softened", "½ cup = about 115 g"],
    ["1 stick butter", "1 stick = about 115 g"], ["2 tsp honey", "2 tsp = about 14 g"], ["1 tsp salt", "1 tsp = about 6 g"], ["½ tsp salt", "½ tsp = about 3 g"],
    ["250 g flour", "250 g = about 2 cups"], ["200g granulated sugar", "200g = about 1 cup"], ["8 oz cream cheese", "8 oz = about 1 cup"], ["½ oz butter", "½ oz = about 1 tbsp"],
    ["4 oz cheddar cheese", "4 oz = about 1 cup shredded"], ["4 oz shredded cheddar cheese", "4 oz = about 1 cup"], ["1 pound (about 6) carrots", "1 pound = about 3 ¼ cups chopped"],
    ["1 cup + 2 tbsp flour", "1 cup + 2 tbsp = about 135 g"], ["2 to 3 tablespoons olive oil", "2 to 3 tablespoons = about 27–41 g"], ["Butter 1 tablespoon", "1 tablespoon = about 14 g"],
    ["1 cup milk chocolate chips", "1 cup = about 170 g"], ["1 cup of crème fraîche", "1 cup = about 225 g"], ["1 tbsp Diamond Crystal kosher salt", "1 tbsp = about 8 g"],
  ]) assert.equal(tap(line), both);
});

test("uses the recipe's own when it gives both", () => {
  assert.equal(tap("1 cup flour (130g)"), "1 cup = 130g");
  assert.equal(tap("1 cup flour (130g)", "weight"), "130g = 1 cup");
  assert.equal(tap("½ cup (50 g) mystery powder"), "½ cup = 50 g");
});

test("leaves alone what it can't be sure of", () => {
  for (const line of ["2 cups sugar snap peas", "1 cup butter lettuce", "1 cup butter beans", "1 cup coconut flour", "1 cup rice flour", "1 tbsp kosher salt", "1 tsp salt and pepper", "1 cup ice cream",
    "1 can (14 oz) coconut milk", "1 (8 oz) package cream cheese", "8 oz package cream cheese", "4 oz each carrots", "2 eggs", "10 oz ground beef", "1 cup water chestnuts", "½ cup butter or olive syrup",
    "1 cup frozen spinach", "1 cup cooked white rice", "½ cup sugar substitute", "8-ounce cream cheese", "Salt", "1 tsp spice blend", "1 cup sweetened condensed milk", "1 cup powdered milk"]) assert.equal(tap(line), "", line);
  assert.equal(estimate("a pinch", "salt"), "");
});

test("works in steps, at other sizes, and with a swapped ingredient", () => {
  const r = { ingredients: ["2 cups all-purpose flour", "¼ cup sour cream"], steps: [{ title: "", text: "Mix the flour with 1/4 cup water in a 1/4 cup scoop. Bake 5 minutes." }, { title: "", text: "Stir in the sour cream." }] } as never;
  const taps = (text: string) => amountPieces(text).flatMap((p) => (typeof p === "string" ? [] : [`${p.amount} = ${p.other}`]));
  assert.deepEqual(withAmounts(r).map((s) => taps(s.text)), [["2 cups = about 240 g", "1/4 cup = about 59 g"], ["¼ cup = about 57 g"]]);
  assert.deepEqual(taps(withAmounts(r, "half")[0].text), ["1 cup = about 120 g", "1/4 cup = about 59 g"]);
  assert.equal(plainAmounts(withAmounts(r)[1].text), "Stir in the sour cream (¼ cup).");
  const swapped = applySwaps(r, [{ original: "sour cream", replacement: "honey", note: "" }]) as { ingredients: string[] };
  assert.deepEqual(taps(withAmounts(r, "", "", ["2 cups all-purpose flour", "¼ cup honey"])[1].text), ["¼ cup = about 84 g"]);
  assert.match(markIngredient(swapped.ingredients[1], ""), /^\u0001¼ cup sour cream\u0002.*about 84 g/);
});

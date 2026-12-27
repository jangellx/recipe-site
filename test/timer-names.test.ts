import { test } from "node:test";
import assert from "node:assert/strict";
import { withAmounts } from "../src/amounts.ts";
import type { Recipe } from "../src/recipe.ts";
import { applySwaps } from "../src/swaps.ts";
import { countTimes, timerNames } from "../src/timer-names.ts";

const names = (title: string, text: string, ingredients: string[] = [], recipe = "Oat Cookies") =>
  timerNames(withAmounts({ title: recipe, ingredients, steps: [{ title, text }] } as unknown as Recipe)[0], recipe);

test("a timer has the food's name, from the step's title", () => {
  const roast = "Roast 17 to 19 minutes.";
  for (const [title, name] of [
    ["Prepare & roast the carrots", "Carrots"], ["Finish the pasta & serve your dish", "Pasta"], ["Cook the breaded chicken", "Chicken"], ["Bake the chicken & broccoli", "Chicken"],
    ["Make the pan sauce (1 of 2)", "Pan sauce"], ["Add the beef & bake the tray", "Beef"], ["Roasting the Brussels Sprouts", "Brussels Sprouts"], ["Sauce", "Sauce"],
  ]) assert.deepEqual(names(title, roast), [name], title);
});

test("the step's own words come first when they say what's heated", () => {
  const wrap = "Drain the rice. Wrap the tortillas in a damp paper towel and microwave on high 1 minute. Fill them.";
  assert.deepEqual(names("Assemble the wraps & serve your dish", wrap, ["4 flour tortillas", "1 cup rice"]), ["Tortillas"]);
  assert.deepEqual(names("Finish the sprouts & make the garlic bread", "Stir the sprouts. Spread the garlic butter on the bread. Bake 5 minutes."), ["Garlic bread"]);
  assert.deepEqual(names("Finish & serve your dish", "Warm the pitas for 2 minutes.", ["4 pitas"]), ["Pitas"]);
});

test("steps with no title go by what's in them, then the recipe", () => {
  assert.deepEqual(names("", "Cook diced apples for 5 minutes. Season with salt and cook 1 minute.", ["3 apples", "1 tsp salt"], "Apple Turnovers"), ["Apples", "Turnovers"]);
  assert.deepEqual(names("", "Cover and chill the dough for 1 hour. Bake for 10 minutes.", ["2 cups flour"]), ["Dough", "Cookies"]);
  assert.deepEqual(names("Simmer", "Simmer for 10 minutes.", [], "Best Leek Soup with Dill"), ["Soup"]);
});

test("tells two timers for the same food in one step apart", () => {
  assert.deepEqual(names("Cook the steaks", "Cook 4 to 6 minutes. Transfer to a board; let rest at least 5 minutes."), ["Steaks", "Steaks (rest)"]);
  assert.deepEqual(names("Finish the meatballs", "Return to the oven and bake 4 minutes. Broil 2 minutes. Let stand 2 minutes."), ["Meatballs", "Meatballs (broil)", "Meatballs (rest)"]);
  assert.deepEqual(names("Cook the chicken", "Cook 3 to 4 minutes. Continue to cook 3 to 4 minutes."), ["Chicken", "Chicken"], "one follows the other");
});

test("a swap changes the name, and slides share out a step's names", () => {
  const r = { title: "Tray Bake", ingredients: ["2 carrots"], steps: [{ title: "", text: "Roast the carrots for 20 minutes." }] } as unknown as Recipe;
  const [step] = applySwaps({ ...r, steps: withAmounts(r) }, [{ original: "Carrots", replacement: "Parsnips", note: "" }]).steps;
  assert.deepEqual(timerNames(step, r.title), ["Parsnips"]);
  assert.equal(countTimes(step.text), 1);
});

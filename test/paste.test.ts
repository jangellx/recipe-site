import { test } from "node:test";
import assert from "node:assert/strict";
import { readMinutes, recipeFromText } from "../src/paste.ts";

test("Markdown from a chat assistant", () => {
  const r = recipeFromText(`Sure! Here's a delicious recipe for you:

# 🍗 Creamy Tuscan Chicken

A rich weeknight dinner that comes together in **one pan**.

**Prep Time:** 10 minutes | **Cook Time:** 25 minutes | **Total Time:** 35 minutes
**Servings:** 4

---

## 🛒 Ingredients

### For the Chicken
- 4 boneless, skinless chicken breasts
- 1 tbsp **olive oil**

### Sauce
- [ ] 1 cup heavy cream
- 1/2 cup Parmesan, grated

## Instructions

1. **Season the chicken:** Pat dry and season with salt and pepper.
2. **Sear:** Heat the oil over medium-high. Cook 5 to 7 minutes per side.
   - Don't crowd the pan.
3. Pour in the cream. Simmer for 5 min.

## 💡 Tips
- Use sun-dried tomatoes in oil.

---

Enjoy! Would you like me to suggest a side dish?`);
  assert.equal(r.title, "Creamy Tuscan Chicken");
  assert.equal(r.description, "A rich weeknight dinner that comes together in **one pan**.\n\nNotes:\n- Use sun-dried tomatoes in oil.");
  assert.deepEqual([r.prep_minutes, r.cook_minutes, r.total_minutes, r.servings, r.type], [10, 25, 35, "4 servings", "Main"]);
  assert.deepEqual(r.ingredients, [
    "4 boneless, skinless chicken breasts (for the Chicken)", "1 tbsp olive oil (for the Chicken)",
    "1 cup heavy cream (for the sauce)", "1/2 cup Parmesan, grated (for the sauce)",
  ]);
  assert.deepEqual(r.steps, [
    { title: "Season the chicken", text: "Pat dry and season with salt and pepper." },
    { title: "Sear", text: "Heat the oil over medium-high. Cook 5 to 7 minutes per side." },
    { title: "", text: "Don't crowd the pan." },
    { title: "", text: "Pour in the cream. Simmer for 5 min." },
  ]);
});

test("plain text copied without its formatting", () => {
  const r = recipeFromText(`Banana Bread
Moist and simple.
Yield: 1 loaf (10 slices)
Prep: 15 min
Bake: 1 hour 5 minutes

Ingredients:
3 ripe bananas
2 cups flour

Directions:
Preheat the oven to 350°F.
Mash the bananas.
Bake for 65 minutes.`);
  assert.equal(r.title, "Banana Bread");
  assert.equal(r.description, "Moist and simple.");
  assert.deepEqual([r.prep_minutes, r.cook_minutes, r.servings, r.type], [15, 65, "1 loaf (10 slices)", "Bread"]);
  assert.deepEqual(r.ingredients, ["3 ripe bananas", "2 cups flour"]);
  assert.deepEqual(r.steps.map((s) => s.text), ["Preheat the oven to 350°F.", "Mash the bananas.", "Bake for 65 minutes."]);
});

test("steps under headings, bold section names, and wrapped lines", () => {
  const r = recipeFromText(`**Chocolate Chip Cookies**

**Ingredients (makes 24 cookies)**
* 1 cup butter
* 2 eggs

**Method**

### Step 1: Make the dough
Cream the butter.

**Step 2: Bake**
Bake 10 minutes.
`);
  assert.equal(r.title, "Chocolate Chip Cookies");
  assert.equal(r.servings, "24 cookies");
  assert.equal(r.type, "Dessert");
  assert.deepEqual(r.steps, [{ title: "Make the dough", text: "Cream the butter." }, { title: "Bake", text: "Bake 10 minutes." }]);

  const wrapped = recipeFromText("Rice\nIngredients\n1 cup rice\nInstructions\n1. Rinse the rice until\nthe water runs clear.\n2) Simmer.");
  assert.deepEqual(wrapped.steps.map((s) => s.text), ["Rinse the rice until the water runs clear.", "Simmer."]);
});

test("numbered groups with bulleted steps", () => {
  const r = recipeFromText("# Soup\n## Ingredients\n- 1 leek\n## Steps\n1. **Prep**\n   - Wash the leek.\n   - Slice it.\n2. **Cook**\n   - Simmer 20 minutes.");
  assert.deepEqual(r.steps, [{ title: "Prep", text: "Wash the leek." }, { title: "", text: "Slice it." }, { title: "Cook", text: "Simmer 20 minutes." }]);
});

test("ingredients that start like a heading stay ingredients", () => {
  const r = recipeFromText("Stew\nIngredients\n- Stewing beef: 2 lb\n- Tips of asparagus\n- 1 onion\nMethod\n1. Stew.");
  assert.deepEqual(r.ingredients, ["Stewing beef: 2 lb", "Tips of asparagus", "1 onion"]);
});

test("recipe data in a code block", () => {
  const r = recipeFromText('Here you go:\n```json\n{"@context":"https://schema.org","@type":"Recipe","name":"Toast","recipeIngredient":["1 slice bread"],"recipeInstructions":[{"@type":"HowToStep","text":"Toast it."}]}\n```');
  assert.equal(r.title, "Toast");
  assert.deepEqual(r.ingredients, ["1 slice bread"]);
});

test("text that isn't a recipe leaves the lists empty", () => {
  const r = recipeFromText("Hello there\nJust a note.");
  assert.deepEqual([r.ingredients, r.steps], [[], []]);
  assert.deepEqual(recipeFromText("").title, "");
});

test("times", () => {
  for (const [s, n] of [["1 hour 20 minutes", 80], ["1½ hours", 90], ["1 1/2 hrs", 90], ["30–40 min", 40], ["45m", 45], ["½ hour", 30], ["overnight", null]] as const) assert.equal(readMinutes(s), n, s);
});

test("italic lines, serving ranges and lead-ins that end with a period", () => {
  const r = recipeFromText("# Soup\n*Silky and warming.*\n- **Serves:** 4–6\n## Ingredients\n* 1 leek\n## Steps\n1. **Roast the leek.** Heat the oven to 400°F.\n2. Stir. Then rest it for a while.");
  assert.equal(r.description, "*Silky and warming.*");
  assert.equal(r.servings, "4–6 servings");
  assert.deepEqual(r.ingredients, ["1 leek"]);
  assert.deepEqual(r.steps, [{ title: "Roast the leek", text: "Heat the oven to 400°F." }, { title: "", text: "Stir. Then rest it for a while." }]);
});

test("an article after the steps goes in the notes", () => {
  const recipe = "Oat Cookies\nChewy.\nIngredients\n1 cup oats\nInstructions\nMix the dough.\nBake for 10 minutes.\n";
  for (const heading of ["WHY YOUR COOKIES ARE COMING OUT FLAT", "Why are my cookies so flat?", "## Common mistakes", "**How to store them**", "Troubleshooting:"]) {
    const r = recipeFromText(`${recipe}${heading}\nA few things could be the cause:\nWarm pans The butter melts too soon.`);
    assert.deepEqual(r.steps.map((s) => s.text), ["Mix the dough.", "Bake for 10 minutes."], heading);
    assert.match(r.description, /^Chewy\.\n\nNotes:\n.+\nA few things could be the cause:\nWarm pans The butter melts too soon\.$/, heading);
  }
  // As a title, or in a step, the same words mean nothing special.
  assert.equal(recipeFromText("Common Crackers\nIngredients\n1 cup flour\nSteps\n1. Bake.").title, "Common Crackers");
  assert.equal(recipeFromText(`${recipe}Why wait? Eat them warm.`).steps.length, 3);
});

test("blank lines in the introduction and notes are kept", () => {
  const r = recipeFromText("Oat Cookies\n\nChewy, and\nquick.\n\nGood with milk.\n\nIngredients\n1 cup oats\n\nSteps\nBake.\n\nWhy they go flat\n\nWarm pans.\n\n\nSoft butter.\nOld soda.\n\nNutrition\n\nMostly oats.");
  assert.equal(r.description, "Chewy, and quick.\n\nGood with milk.\n\nNotes:\nWhy they go flat\n\nWarm pans.\n\nSoft butter.\nOld soda.\n\nNutrition:\n\nMostly oats.");
  assert.deepEqual(r.steps.map((s) => s.text), ["Bake."]);
});

test("labels in front of the ingredients", () => {
  const list = (lines: string[]) => recipeFromText(`Cookies\nIngredients\n${lines.join("\n")}\nSteps\n1. Bake.`).ingredients;
  const each = ["1 cup all-purpose flour", "1 teaspoon ground cinnamon", "1/2 teaspoon baking soda", "1/4 teaspoon salt", "3/4 cup packed brown sugar", "1/4 cup granulated sugar", "1 large egg", "1 cup and 2 tablespoons butter, softened"];
  for (const colon of ["", ":"]) {
    assert.deepEqual(list([`Flour${colon} 1 cup all-purpose flour`, `Spices and leavening${colon} 1 teaspoon ground cinnamon, 1/2 teaspoon baking soda, and 1/4 teaspoon salt`,
      `Sugars${colon} 3/4 cup packed brown sugar and 1/4 cup granulated sugar`, `Eggs${colon} 1 large egg`, `Butter${colon} 1 cup and 2 tablespoons butter, softened`]), each);
  }
  assert.deepEqual(list(["- **Flour:** 1 cup flour", "- **Egg:** 1 large egg", "- **Oats:** ½ cup rolled oats"]), ["1 cup flour", "1 large egg", "½ cup rolled oats"]);
  // Names first, or only a line or two that happen to look like it.
  for (const same of [["Flour 2 cups", "Butter 1/2 cup", "Eggs 2 large", "Sugar 1 cup packed"], ["Juice of 1 lemon", "Zest of 2 limes", "Leaves of 3 sprigs thyme"],
    ["1 cup flour", "Salt 1 pinch sea salt", "2 eggs", "1 cup oats"], ["Flour: 2 cups, sifted", "Butter: 4 oz, cold", "Milk: 1 cup"]]) assert.deepEqual(list(same), same);
});

test("headings run into the steps", () => {
  const steps = (lines: string[]) => recipeFromText(`Cookies\nIngredients\n1 egg\nSteps\n${lines.join("\n")}`).steps;
  const run = ["Mix the dry ingredients In a small bowl, whisk the flour.", "Chill the dough Cover the bowl. Chilling helps.", "Cool Let the cookies cool completely."];
  assert.deepEqual(steps(run), [
    { title: "Mix the dry ingredients", text: "In a small bowl, whisk the flour." },
    { title: "Chill the dough", text: "Cover the bowl. Chilling helps." },
    { title: "Cool", text: "Let the cookies cool completely." },
  ]);
  for (const same of [["Heat the Dutch oven until hot.", "Add the Parmesan and stir well.", "Serve with Greek yogurt on top."], [run[0], "Bake for 10 minutes.", "Eat them warm.", run[2]]]) {
    assert.deepEqual(steps(same).map((s) => s.text), same);
  }
});

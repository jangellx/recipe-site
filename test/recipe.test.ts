import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSourceUrl, guessType, importRecipe, ldJsonFromHtml, parseDuration, stepsToText, textToSteps, toJsonLd, toSlides, jobs, type Recipe, tidyIngredient } from "../src/recipe.ts";

const page = (recipe: object) => [JSON.stringify({ "@context": "https://schema.org", "@type": "Recipe", name: "Test", recipeIngredient: ["1 egg"], recipeInstructions: ["Boil."], ...recipe })];
const get = (recipe: object, servings = "") => importRecipe(page(recipe), "https://example.com/r", servings)!;

test("Blue Apron: HTML in steps, 'each' in ingredients, servings only in the page's text", () => {
  const long = "Wash and dry the fresh produce. Cut off and discard the stem of the <strong>pepper(s)</strong>. Halve lengthwise; remove the ribs and seeds, then thinly slice crosswise. Thoroughly wash your hands immediately after handling. In a medium bowl, whisk together the <strong>mayonnaise</strong> and <strong>sweet chili sauce</strong>. Cook, stirring occasionally, 2 to 3 minutes, or until slightly softened. Enjoy!";
  const r = get({
    name: "Bang Bang Chicken",
    recipeIngredient: ["10 oz Boneless Chicken Breast Pieces", "1 each Poblano Pepper"],
    recipeInstructions: [{ "@type": "HowToStep", name: "Prepare the ingredients ", text: `<p> \n\n ${long} \n</p>` }],
  }, "2");
  assert.equal(r.servings, "2 servings");
  assert.equal(r.type, "Main");
  assert.deepEqual(r.ingredients, ["10 oz Boneless Chicken Breast Pieces", "1 Poblano Pepper"]);
  assert.equal(r.steps[0].title, "Prepare the ingredients");
  assert.doesNotMatch(r.steps[0].text, /[<>]|\s\s/);

  const slides = toSlides(r.steps);
  assert.ok(slides.length > 1 && slides.every((s) => s.text.length < 280));
  assert.equal(slides.map((s) => s.text).join(" "), r.steps[0].text, "splitting loses nothing");
  assert.deepEqual(slides.map((s) => s.title), slides.map((_, i) => `Prepare the ingredients (${i + 1} of ${slides.length})`));
  assert.match(slides.at(-1)!.text, /softened\. Enjoy!$/);
});

test("finds the recipe in @graph, arrays and typed lists", () => {
  const recipe = { "@type": ["Article", "Recipe"], name: "A", recipeIngredient: ["x"], recipeInstructions: "Mix." };
  for (const data of [{ "@graph": [{ "@type": "WebPage" }, recipe] }, [recipe], { "@type": "WebPage", mainEntity: recipe }]) {
    assert.equal(importRecipe([JSON.stringify(data)], "https://a.com")?.title, "A");
  }
});

test("skips broken and unrelated blocks; tolerates raw line breaks", () => {
  assert.equal(importRecipe(["{oops", '{"@type":"Organization"}'], "https://a.com"), null);
  assert.equal(importRecipe(['{"@type":"Recipe","name":"B","recipeIngredient":["x"],"recipeInstructions":"Mix\nwell."}'], "https://a.com")?.title, "B");
});

test("reads every form of instructions", () => {
  const steps = (recipeInstructions: unknown) => get({ recipeInstructions }).steps;
  assert.deepEqual(steps("1. Mix.\n2. Bake.").map((s) => s.text), ["Mix.", "Bake."]);
  assert.deepEqual(steps("<ol><li>Mix.</li><li>Bake.</li></ol>").map((s) => s.text), ["Mix.", "Bake."]);
  assert.deepEqual(steps([{ "@type": "HowToSection", name: "Sauce", itemListElement: [{ text: "Mix." }, { text: "Heat." }] }]),
    [{ title: "Sauce", text: "Mix." }, { title: "", text: "Heat." }]);
  assert.deepEqual(steps([{ name: "Mix the flour...", text: "Mix the flour and salt." }, { name: "Step 2", text: "Bake." }]).map((s) => s.title), ["", ""]);
});

test("decodes entities, including escaped tags", () => {
  assert.equal(get({ name: "Mac &amp; Cheese" }).title, "Mac & Cheese");
  assert.equal(get({ recipeInstructions: "&lt;p&gt;Bake at 350&deg;F.&lt;/p&gt;" }).steps[0].text, "Bake at 350°F.");
});

test("spells out times so HomeView offers timers", () => {
  const text = (s: string) => get({ recipeInstructions: s }).steps[0].text;
  assert.equal(text("Bake 30 min. Cool 1 hr. Serve."), "Bake 30 minutes. Cool 1 hour. Serve.");
  assert.equal(text("Simmer 10-15 mins, stirring."), "Simmer 10-15 minutes, stirring.");
  assert.equal(text("Add 2 minced onions."), "Add 2 minced onions.");
  assert.equal(text("Boil 9 min."), "Boil 9 minutes.");
  assert.equal(text("Boil 9 min. or so."), "Boil 9 minutes or so.");
});

test("durations, servings, images", () => {
  assert.equal(parseDuration("PT1H20M"), 80);
  assert.equal(parseDuration("P0DT0H15M"), 15);
  assert.equal(parseDuration("PT0M"), null);
  assert.equal(parseDuration("soon"), null);
  assert.equal(get({ recipeYield: ["4", "4 servings"] }).servings, "4 servings");
  assert.equal(get({ recipeYield: 1 }).servings, "1 serving");
  assert.equal(get({ image: [{ "@type": "ImageObject", url: "http://a.com/x.jpg" }] }).image, "https://a.com/x.jpg");
  assert.equal(get({ image: "javascript:alert(1)" }).image, "");
});

test("source addresses lose tracking but keep what identifies the page", () => {
  assert.equal(cleanSourceUrl("https://a.com/r?id=5&utm_source=x#top"), "https://a.com/r?id=5");
  // Blue Apron's category doesn't identify a recipe.
  assert.equal(cleanSourceUrl("https://www.blueapron.com/recipes/20-minute-meal-kit/bang-bang?cycle_date=2026-12-21"), "https://www.blueapron.com/recipes/standard-meal-kit/bang-bang");
});

test("types", () => {
  assert.equal(guessType("Dessert", "Pie"), "Dessert");
  assert.equal(guessType("", "Chicken Pot Pie"), "Main");
  assert.equal(guessType("", "Apple Pie"), "Dessert");
  assert.equal(guessType("", "Crab Cakes"), "Main");
  assert.equal(guessType("", "Chicken with Sweet Chili Sauce"), "Main");
  assert.equal(guessType("", "Tomato Soup"), "Soup & Salad");
  assert.equal(guessType("Main Course, Dinner", "Beef Stew"), "Main");
});

test("abbreviations don't end a slide", () => {
  const slides = toSlides([{ title: "", text: `${"Stir the pot well. ".repeat(12)}Add 2 tbsp. Butter goes in last of all, once the heat is off.` }]);
  assert.ok(slides.some((s) => s.text.includes("2 tbsp. Butter")));
});

test("the edit form's text round-trips", () => {
  const steps = [{ title: "Sauce", text: "Mix." }, { title: "", text: "Heat." }];
  assert.deepEqual(textToSteps(stepsToText(steps)), steps);
});

test("JSON-LD is valid and can't close its script tag", () => {
  const r: Recipe = { ...get({}), title: "</script><script>alert(1)</script>", total_minutes: 80 };
  const json = toJsonLd(r);
  assert.doesNotMatch(json, /</);
  const data = JSON.parse(ldJsonFromHtml(`<script type="application/ld+json">${json}</script>`)[0]);
  assert.equal(data.name, r.title);
  assert.equal(data.totalTime, "PT80M");
  assert.deepEqual(data.recipeInstructions, [{ "@type": "HowToStep", text: "Boil." }]);
});

test("prep time without a cooking time isn't passed on as prep", () => {
  const times = (prep: number | null, cook: number | null, total: number | null) => {
    const { prepTime, cookTime, totalTime } = JSON.parse(toJsonLd({ ...get({}), prep_minutes: prep, cook_minutes: cook, total_minutes: total }));
    return [prepTime, cookTime, totalTime];
  };
  assert.deepEqual(times(15, null, 15), [undefined, undefined, "PT15M"]);
  assert.deepEqual(times(20, 10, 90), ["PT20M", "PT10M", "PT90M"]);
  assert.deepEqual(times(15, null, null), ["PT15M", undefined, undefined]);
});

test("the recipe that names the page's address wins over one left behind", () => {
  const blocks = [...page({ name: "Old", url: "https://example.com/old" }), ...page({ name: "This", url: "https://example.com/r" })];
  assert.equal(importRecipe(blocks, "https://example.com/r?utm_source=x")?.title, "This");
  assert.equal(importRecipe(blocks, "https://example.com/other")?.title, "Old");
});

test("'each' stays where a size follows it", () => {
  assert.deepEqual(get({ recipeIngredient: ["1 each 15.5-oz can Chickpeas"] }).ingredients, ["1 each 15.5-oz can Chickpeas"]);
});

test("tidies plugin marks out of ingredients and headings", () => {
  assert.deepEqual(get({ recipeIngredient: ["1 cup broth ((stock))", "2 cups milk (, any fat % (Note 1))", "2 cloves garlic (minced, $0.12)", "1 onion (small dice, (heaping 1 cup) $0.76)", "1 egg ($0.30)"] }).ingredients,
    ["1 cup broth (stock)", "2 cups milk (any fat % (Note 1))", "2 cloves garlic (minced)", "1 onion (small dice, (heaping 1 cup))", "1 egg"]);
  assert.equal(get({ recipeInstructions: [{ "@type": "HowToSection", name: "Chicken:", itemListElement: [{ text: "Poach." }] }] }).steps[0].title, "Chicken");
});

test("tips listed among the steps aren't steps", () => {
  const r = importRecipe([JSON.stringify({ "@type": "Recipe", name: "Bread", recipeIngredient: ["1 cup flour"], recipeInstructions: [
    { "@type": "HowToStep", text: "Mix." }, { "@type": "HowToStep", text: "Bake." }, { "@type": "HowToTip", text: "Try bread flour." },
  ] })], "https://a.com/b", "");
  assert.deepEqual(r?.steps.map((s) => s.text), ["Mix.", "Bake."]);
});

test("a long step's pieces are named after it", () => {
  const long = "Stir the pot slowly and keep an eye on the heat the whole time. ".repeat(6).trim();
  const slides = toSlides([{ title: "", text: "Mix." }, { title: "", text: long }, { title: "Bake", text: long }]);
  assert.deepEqual(slides.map((s) => s.title), ["", "Step 2 (1 of 2)", "Step 2 (2 of 2)", "Bake (1 of 2)", "Bake (2 of 2)"]);
});

test("footnote marks are dropped from ingredients", () => {
  assert.deepEqual(["1 jar salsa verde ($2.92****)", "1 can beans (rinsed, $0.94***)", "2 cups flour*", "1 lb beef (lean)*"].map(tidyIngredient), ["1 jar salsa verde", "1 can beans (rinsed)", "2 cups flour", "1 lb beef (lean)"]);
});

test("a step's separate jobs are told apart, with short finishing sentences kept where they belong", () => {
  assert.deepEqual(jobs("Halve the pear lengthwise, then slice it. Quarter the lime. Peel 2 cloves of garlic; grate into a paste."), ["Halve the pear lengthwise, then slice it.", "Quarter the lime.", "Peel 2 cloves of garlic; grate into a paste."]);
  assert.deepEqual(jobs("Drizzle the beets with oil. Toss to coat. Roast 20 minutes. Remove from the oven. Serve the beets. Enjoy!"), ["Drizzle the beets with oil. Toss to coat.", "Roast 20 minutes. Remove from the oven.", "Serve the beets. Enjoy!"]);
  assert.deepEqual(jobs("Bake for 20 minutes. Cool for 5 minutes."), ["Bake for 20 minutes.", "Cool for 5 minutes."], "a time stays easy to find");
  assert.deepEqual(jobs("Add 2 tbsp. Butter goes in last."), ["Add 2 tbsp. Butter goes in last."]);
  assert.deepEqual(jobs("Add the oats (Stir them first. Then shake.) and mix."), ["Add the oats (Stir them first. Then shake.) and mix."]);
  assert.deepEqual(jobs("Mix."), ["Mix."]);
});

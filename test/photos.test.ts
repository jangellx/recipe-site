import { test } from "node:test";
import assert from "node:assert/strict";
import { findMissing, withPhotos } from "../src/photos.ts";
import { importRecipe, readSteps, toJsonLd } from "../src/recipe.ts";
import { withVariants } from "../src/variants.ts";

const pics = (steps: { image?: string }[]) => steps.map((s) => s.image?.at(-1) ?? "");
const site = [
  { title: "Cook the beans", text: "Heat a drizzle of olive oil in a medium pan until hot, then add the drained beans.", image: "https://x/1" },
  { title: "", text: "Toast the tortillas directly on the oven rack until lightly browned and crispy.", image: "https://x/2" },
  { title: "", text: "Serve.", image: "https://x/3" },
];

test("photos are read in every form sites use, over https only", () => {
  const image = (image: unknown) => readSteps([{ "@type": "HowToStep", text: "Cook.", image }])[0].image;
  assert.equal(image("https://x/a.jpg"), "https://x/a.jpg");
  assert.equal(image([{ "@type": "ImageObject", url: "https://x/b.jpg" }]), "https://x/b.jpg");
  assert.equal(image("https://ba-image.wonder.com/image/origin/blueapron/c.jpg"), "https://ba-image.wonder.com/image/698x464/blueapron/c.jpg");
  for (const bad of [undefined, null, "", "javascript:alert(1)", {}, 5]) assert.deepEqual(readSteps([{ text: "Cook.", image: bad }]), [{ title: "", text: "Cook." }]);
});

test("HomeView gets a step's photo with every slide it's split into", () => {
  const recipe = importRecipe([JSON.stringify({ "@type": "Recipe", name: "A", recipeIngredient: ["1 egg"], recipeInstructions: [{ text: "Stir the pot well, then wait for it to boil. ".repeat(20), image: "https://x/1" }, "Serve."] })], "https://x/r")!;
  const slides = JSON.parse(toJsonLd(recipe)).recipeInstructions;
  assert.ok(slides.length > 2);
  assert.ok(slides.slice(0, -1).every((s: any) => s.image === "https://x/1"));
  assert.ok(!("image" in slides.at(-1)));
});

test("photos follow edited, split and moved steps, but not rewritten ones", () => {
  const step = (text: string, title = "") => ({ title, text });
  const edited = [
    step("Toast the tortillas directly on the oven rack until very crispy."),
    step("Something else entirely, under the old heading.", "Cook the beans"),
    step("Serve."), step("Serve it with a good squeeze of lime and plenty of hot sauce."),
  ];
  assert.deepEqual(pics(withPhotos(edited, site)), ["2", "1", "3", ""]);
  const [a, b] = ["Heat a drizzle of olive oil in a medium pan until hot.", "Then add the drained beans to the medium pan."];
  assert.deepEqual(pics(withPhotos([step(a), step(b)], site)), ["1", "1"]);
  assert.deepEqual(pics(withPhotos(edited, site, true)), ["", "", "3", ""]);
  const own = [{ ...site[0], image: "https://mine/9" }];
  assert.deepEqual(withPhotos(own, site), own);
  assert.equal(withPhotos(edited, []), edited);
});

test("saved recipes gain photos and nothing else, once", () => {
  const recipe = { title: "A", source_url: "https://x/a", ingredients: ["1 egg"], steps: site } as any;
  const bare = site.map(({ image, ...s }) => s);
  const pork = [{ name: "Cook the pork", text: "Sear the pork.", image: "https://x/8" }];
  const offered = withVariants(recipe, [{ id: "p", core: true, name: "Plain", ingredients: ["1 egg"], steps: bare.map((s) => ({ name: s.title, text: s.text })) }, { id: "q", name: "Pork", ingredients: ["1 pork"], steps: pork }], undefined);
  assert.deepEqual(offered.variants.map((v) => pics(v.steps)), [["1", "2", "3"], ["8"]], "an older bookmark's plain variant gets the page's photos");
  const row = { id: "r", source_url: "https://x/a", variant: "q", nutrition: "{}", steps: JSON.stringify([{ title: "", text: "Sear the pork.  " }]), variants: JSON.stringify(offered.variants.map((v) => ({ ...v, steps: v.steps.map(({ image, ...s }) => s) }))) };
  const [found] = findMissing([offered], [row]);
  assert.deepEqual(JSON.parse(found.steps), [{ title: "", text: "Sear the pork.  ", image: "https://x/8" }], "photos are the saved variant's own");
  assert.deepEqual(JSON.parse(found.variants), offered.variants);
  assert.deepEqual(findMissing([offered], [{ ...row, ...found }]), []);
  assert.deepEqual(findMissing([offered], [{ ...row, source_url: "https://x/b" }]), []);
});

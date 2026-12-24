import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { inflateRawSync } from "node:zlib";
import { bookmark } from "../src/bookmark.ts";
import { chooseVariant, withVariants } from "../src/variants.ts";

const LONG = `<p>Sear it — ½ inch. ${"Turn. ".repeat(30)}</p>`;
/** A Blue Apron page in miniature: its data arrives in pieces, with a long step kept apart. */
const items = [
  { id: "v-1", is_core: true, nested: { a: ["]"] }, customization_display_name: "with Chicken", calories_per_serving: 700, grams_of_protein_per_serving: 40, nutrition_panel: { nutrients: [{ key: "total_fat", packaged: { amount_text: "28g" } }] }, ingredients: [{ name: "Chicken", quantity_unicode_str: "2 each" }], preparation_steps: [{ title: "Cook", instruction: "<p>Cook \"it\".</p>" }] },
  { id: "v-2", is_core: false, customization_display_name: "with Pork", calories_per_serving: 900, ingredients: [{ name: "Pork", quantity_unicode_str: "2 each" }], preparation_steps: [{ title: "Cook", instruction: "$1a", image: { image_url: "https://x/pork.jpg" } }] },
];
const flight = `1a:T${new TextEncoder().encode(LONG).length.toString(16)},${LONG}1b:{"menu":{"items":${JSON.stringify(items)},"other":1}}`;
const scripts = [flight.slice(0, 90), flight.slice(90, 400), flight.slice(400)].map((part) => ({ textContent: `self.__next_f.push(${JSON.stringify([1, part])})` }));
const ld = [{ textContent: '{"@type":"Recipe","name":"Dish"}' }];

const doc = { querySelectorAll: (q: string) => (q.includes("ld+json") ? ld : q.startsWith("script") ? scripts : []), body: { textContent: "" } };
async function sent(ok = true) {
  const location = { href: "https://www.blueapron.com/recipes/x/dish", origin: "https://www.blueapron.com", hostname: "www.blueapron.com", pathname: "/recipes/x/dish" };
  vm.runInNewContext(decodeURIComponent(bookmark("https://r.example").slice(11)), {
    location, document: doc, fetch: async () => ({ ok, text: async () => "" }), DOMParser: class { parseFromString() { return doc; } },
    Blob, CompressionStream, Response, Uint8Array, btoa, TextEncoder, TextDecoder,
  });
  for (let i = 0; i < 100 && !location.href.includes("#z"); i++) await new Promise((r) => setTimeout(r, 5));
  return JSON.parse(inflateRawSync(Buffer.from(location.href.split("#z")[1], "base64url")).toString());
}
const base = { title: "Dish", ingredients: ["2 Chicken"], steps: [{ title: "Cook", text: 'Cook "it".' }] } as any;

test("the bookmark reads every variant, with long steps put back", async () => {
  for (const ok of [true, false]) {
    const [page] = (await sent(ok)).pages;
    assert.deepEqual(page.variants.map((v: any) => [v.id, v.core, v.name]), [["v-1", true, "with Chicken"], ["v-2", false, "with Pork"]]);
    assert.equal(page.variants[1].steps[0].text, LONG);
    assert.deepEqual(page.nutrition, { calories: 700, protein: 40, total_fat: "28g" });
    assert.equal(page.variants[1].nutrition.calories, 900);
    assert.deepEqual(page.variants.map((v: any) => v.steps[0].image), [undefined, "https://x/pork.jpg"]);
  }
});

test("the ordered variant is the recipe, and the others can be chosen", async () => {
  const [page] = (await sent()).pages;
  const usual = withVariants(base, page.variants, undefined);
  assert.deepEqual([usual.variant, usual.ingredients], ["v-1", ["2 Chicken"]]);
  assert.deepEqual(usual.variants.map((v) => v.name), ["With Chicken", "With Pork"]);
  const pork = withVariants(base, page.variants, "v-2");
  assert.deepEqual([pork.variant, pork.ingredients], ["v-2", ["2 Pork"]]);
  assert.match(pork.steps[0].text, /^Sear it — ½ inch\./);
  assert.deepEqual(chooseVariant(pork, "v-1").ingredients, ["2 Chicken"]);
  assert.equal(chooseVariant(pork, "nope"), pork);
});

test("one way to order, or one that didn't read fully, leaves the page's own recipe", async () => {
  const [page] = (await sent()).pages;
  assert.deepEqual(withVariants(base, page.variants.slice(0, 1), "v-1").variants, []);
  page.variants[1].steps[0].text = "$1a";
  assert.deepEqual(withVariants(base, page.variants, "v-2"), { ...base, variants: [], variant: "" });
  assert.deepEqual(withVariants(base, "junk", 3).variants, []);
});

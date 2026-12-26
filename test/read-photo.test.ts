import { test } from "node:test";
import assert from "node:assert/strict";
import { recipeFromText } from "../src/paste.ts";
import { findPictures, readFound, readPhotos } from "../src/read-photo.ts";

const jpeg = (name: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 1, 2])], name);
const answering = (content: string, asked: any[] = []) => ({ run: async (_: string, body: any) => (asked.push(body), { choices: [{ message: { content }, finish_reason: "stop" }] }) }) as unknown as Ai;

test("a photo's answer becomes a recipe, with its groups", async () => {
  const asked: any[] = [];
  const answer = "# Leek Braise\nServes: 4\nTotal time: 3 hours 45 minutes\n\n## Ingredients\nFOR THE BRAISE\n- 1⅔ cups wine\n\nFOR THE DUMPLINGS\n- ⅜ tsp salt\n## Steps\n1. Simmer for 10 minutes.\n2. For the dumplings, mix the salt in.";
  const read = await readPhotos(answering(answer, asked), [jpeg("page.jpg"), jpeg("part.jpg"), jpeg("part.jpg")]);
  assert.ok("text" in read);
  assert.equal(read.pages.length, 1, "the enlarged parts aren't shown");
  assert.equal(asked[0].messages[0].content.filter((p: any) => p.type === "image_url").length, 3);
  const r = recipeFromText(read.text);
  assert.deepEqual([r.title, r.servings, r.total_minutes], ["Leek Braise", "4 servings", 225]);
  assert.deepEqual(r.ingredients, ["1⅔ cups wine (for the braise)", "⅜ tsp salt (for the dumplings)"]);
  assert.equal(r.steps.length, 2);
});

test("says what's wrong when a photo can't be read", async () => {
  const error = async (ai: Ai | undefined, ...files: File[]) => ((await readPhotos(ai, files)) as { error: string }).error;
  assert.match(await error(answering("x")), /Choose a photo/);
  assert.match(await error(undefined, jpeg("a.jpg")), /isn’t set up/);
  assert.match(await error(answering("NO RECIPE"), jpeg("a.jpg")), /No recipe/);
  assert.match(await error(answering("x"), new File(["<svg>"], "a.jpg")), /isn’t a photo/);
  const failing = (message: string) => ({ run: async () => { throw new Error(message); } }) as unknown as Ai;
  assert.match(await error(failing("4006: you have used up your daily free allocation of 10,000 neurons"), jpeg("a.jpg")), /tomorrow/);
  assert.match(await error(failing("3040: out of capacity"), jpeg("a.jpg")), /in a minute/);
});

test("finds the pictures on each page", async () => {
  const answer = '```json\n[{"box_2d": [81, 135, 493, 871], "shows": "traybake", "step": 0}, {"box_2d": [-5, 10, 1200, 500.4], "shows": "a pan", "step": 2}, {"box_2d": [10, 10, 40, 40], "shows": "an ornament", "step": null}, {"box_2d": [500, 100, 800, 900], "shows": "a cat", "step": 9}, {"box_2d": [500, 1';
  assert.deepEqual(readFound(answer, 1, 2), [
    { page: 1, box: [81, 135, 493, 871], step: 0 },
    { page: 1, box: [0, 10, 1000, 500], step: 2 },
    { page: 1, box: [500, 100, 800, 900], step: null },
  ]);
  for (const none of ["[]", "", "There are none.", '[{"box_2d": "all", "step": 1}]', '[{"box_2d": [900, 1, 100, 500], "step": 1}]']) assert.deepEqual(readFound(none, 0, 2), []);

  const asked: any[] = [];
  const steps = [{ title: "", text: "Boil the rice." }];
  const found = await findPictures(answering('[{"box_2d": [0, 0, 500, 500], "step": 1}]', asked), ["data:a", "data:b"], steps);
  assert.deepEqual(found.map((f) => f.page), [0, 1], "a page at a time");
  assert.match(asked[0].messages[0].content[0].text, /1\. Boil the rice\./);
  assert.deepEqual(await findPictures({ run: async () => { throw new Error("busy"); } } as unknown as Ai, ["data:a"], steps), [], "the recipe still opens without them");
});

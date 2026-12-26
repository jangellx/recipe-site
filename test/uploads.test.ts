import assert from "node:assert/strict";
import { test } from "node:test";
import type { Recipe } from "../src/recipe.ts";
import { fromBase64, imageType, isUpload, ownPhotosFirst, toBase64, withUploads } from "../src/uploads.ts";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const mine = `/photo/${"a".repeat(32)}`;
const recipe = (image: string, steps: { text: string; image?: string }[]) => ({ title: "x", image, steps: steps.map((s) => ({ title: "", ...s })) }) as Recipe;
const form = (fields: Record<string, string | Blob>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.append(k, v as string); return f; };
const good = async (...args: Parameters<typeof withUploads>) => { const r = await withUploads(...args); assert.ok(typeof r !== "string", String(r)); return r; };

test("goes by what's in the file", () => {
  assert.equal(imageType(JPEG), "image/jpeg");
  assert.equal(imageType(new TextEncoder().encode("<svg onload=alert(1)>")), "");
  assert.equal(imageType(new Uint8Array()), "");
  const all = Uint8Array.from({ length: 70_000 }, (_, i) => i % 256);
  assert.deepEqual(fromBase64(toBase64(all)), all);
});

test("only this site's own addresses count as uploads", () => {
  assert.ok(isUpload(mine));
  for (const other of [undefined, "", "https://example.com" + mine, "/photo/../x", mine + '"']) assert.ok(!isUpload(other));
});

test("adds, keeps, replaces and removes photos", async () => {
  const saved = recipe(mine, [{ text: "Stir.", image: mine }, { text: "Stir." }]);
  const typed = recipe("", [{ text: "Stir." }, { text: "Stir." }]);
  const same = await good(typed, form({ photo: new Blob([]) }), saved);
  assert.equal(same.recipe.image, mine);
  assert.deepEqual(same.recipe.steps.map((s) => s.image), [mine, undefined], "two steps alike don't share a photo");

  const added = await good(typed, form({ step_photo_1: new Blob([JPEG]) }), saved);
  assert.equal(added.recipe.steps[1].image, `/photo/${added.uploads[0].id}`);
  assert.equal(added.recipe.steps[0].image, mine);

  const removed = await good(typed, form({ remove_photo: "on", remove_step_photo_0: "on" }), saved);
  assert.equal(removed.recipe.image, "");
  assert.deepEqual(removed.recipe.steps.map((s) => s.image), [undefined, undefined]);

  const typedAddress = await good(recipe("https://example.com/a.jpg", [{ text: "Stir." }]), form({}), saved);
  assert.equal(typedAddress.recipe.image, "https://example.com/a.jpg");
});

test("pictures cut from the pages go where they were put", async () => {
  const cut = (steps: string, ...uses: string[]) => { const f = form({ read_steps: steps }); for (const use of uses) { f.append("page_use", use); f.append("page_photo", new Blob([JPEG]), "picture.jpg"); } return f; };
  const steps = "Boil the rice until it is tender.\n\nFry the onions slowly in butter.\n\nServe.";
  const typed = recipe("", [{ text: "Boil the rice until it is tender." }, { text: "Fry the onions slowly in butter." }, { text: "Serve." }]);
  const r = await good(typed, cut(steps, "main", "1", "nonsense", "7"));
  assert.equal(r.uploads.length, 2);
  const [main, step] = r.uploads.map((u) => `/photo/${u.id}`);
  assert.deepEqual([r.recipe.image, ...r.recipe.steps.map((s) => s.image)], [main, undefined, step, undefined]);

  // A step added before it moves it along, and one reworded entirely keeps its place.
  const moved = await good(recipe("", [{ text: "Rinse." }, ...typed.steps]), cut(steps, "1"));
  assert.deepEqual(moved.recipe.steps.map((s) => Boolean(s.image)), [false, false, true, false]);
  const reworded = await good(recipe("", [typed.steps[0], { text: "Something else." }]), cut(steps, "1"));
  assert.deepEqual(reworded.recipe.steps.map((s) => Boolean(s.image)), [false, true]);

  const both = cut(steps, "main");
  both.append("photo", new Blob([JPEG]), "mine.jpg");
  assert.equal((await good(typed, both)).uploads.length, 1, "a photo you chose yourself wins");

  // For a new version, the steps' numbers are the new one's, not the saved recipe's.
  const version = await good(typed, cut(steps, "2"), recipe(mine, [{ text: "Boil the rice until it is tender.", image: mine }]));
  assert.deepEqual([version.recipe.image, version.recipe.steps[0].image, Boolean(version.recipe.steps[2].image)], [mine, mine, true]);
});

test("a cropped photo keeps what it was cropped from, if that's sound and fits", async () => {
  const r = recipe("", [{ text: "Stir." }]);
  const cropped = async (whole: Blob, crop: string) => (await good(r, form({ photo: new Blob([JPEG]), photo_whole: whole, photo_crop: crop }))).uploads[0];
  const one = await cropped(new Blob([JPEG]), "[10,0,900,1000]");
  assert.equal(one.crop, "[10,0,900,1000]");
  assert.ok(one.whole);
  for (const crop of ["", "[900,0,10,1000]", "[0,0,2000,1000]", "<script>", "[1,2,3]"]) assert.equal((await cropped(new Blob([JPEG]), crop)).crop, undefined, crop);
  assert.equal((await cropped(new Blob(["<html>"]), "[0,0,500,500]")).whole, undefined);
  assert.equal((await cropped(new Blob([JPEG, new Uint8Array(1_400_000)]), "[0,0,500,500]")).whole, undefined, "the photo itself is still saved");

  const cuts = form({ read_steps: "Stir." });
  for (const use of ["main", "0"]) for (const [k, v] of [["page_use", use], ["page_photo", new Blob([JPEG])], ["page_whole", use === "0" ? new Blob([JPEG]) : new Blob([])], ["page_crop", "[0,0,500,500]"]] as const) cuts.append(k, v as string);
  assert.deepEqual((await good(r, cuts)).uploads.map((u) => u.crop), [undefined, "[0,0,500,500]"]);
});

test("refuses what isn't a photo, or is too large", async () => {
  const r = recipe("", [{ text: "Stir." }]);
  assert.match(String(await withUploads(r, form({ photo: new Blob(["<html>"], { type: "image/jpeg" }) }))), /isn’t a photo/);
  assert.match(String(await withUploads(r, form({ photo: new Blob([JPEG, new Uint8Array(1_400_000)]) }))), /too large/);
});

test("a website's update leaves your photos alone", () => {
  const site = recipe("https://example.com/a.jpg", [{ text: "Stir.", image: "https://example.com/1.jpg" }, { text: "Bake.", image: "https://example.com/2.jpg" }]);
  const r = ownPhotosFirst(site, recipe(mine, [{ text: "Stir.", image: mine }, { text: "Bake." }]));
  assert.deepEqual([r.image, ...r.steps.map((s) => s.image)], [mine, mine, "https://example.com/2.jpg"]);
  assert.equal(ownPhotosFirst(site, recipe("", [])).image, "https://example.com/a.jpg");
});

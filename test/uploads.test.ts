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

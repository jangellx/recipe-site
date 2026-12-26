// Photos you add to a recipe or its steps. public/app.js makes them small before they're sent.
import { withPhotos } from "./photos.ts";
import { textToSteps, type Recipe, type Step } from "./recipe.ts";
import { sameText } from "./swaps.ts";

/** `whole` is what a cropped photo was cut from, and `crop` its edges there: top, left, bottom and right, in thousandths. */
export type Upload = { id: string; type: string; data: string; whole?: string; crop?: string };

// D1 holds 2 MB in a row, and base64 takes a third more than the photo.
const LARGEST = 1_400_000;

const address = (u: Upload) => `/photo/${u.id}`;
/** Whether a photo is one of yours, rather than on another site. */
export const isUpload = (image = "") => /^\/photo\/[0-9a-f]{32}$/.test(image);

/** The kind of image, going by its contents: what a browser says about a file is only a claim. */
export function imageType(b: Uint8Array): string {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return "";
}

type Native = { toBase64?: () => string };
/** Cloudflare's own way is a hundred times quicker, and the free plan allows only 10 ms of computing. Older Node lacks it. */
export function toBase64(bytes: Uint8Array): string {
  const native = (bytes as Native).toBase64?.();
  if (native !== undefined) return native;
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
export const fromBase64 = (data: string): Uint8Array<ArrayBuffer> => (Uint8Array as { fromBase64?: (s: string) => Uint8Array<ArrayBuffer> }).fromBase64?.(data) ?? Uint8Array.from(atob(data), (c) => c.charCodeAt(0));

/** The photo in one of a form's file inputs, null if none was chosen, or what's wrong with it. */
const readPhoto = (form: FormData, name: string) => readFile(form.get(name), form.get(`${name}_whole`), form.get(`${name}_crop`));
async function readFile(file: File | string | null, whole: File | string | null = null, crop: File | string | null = null): Promise<Upload | string | null> {
  if (!file || typeof file === "string" || !file.size) return null;
  if (file.size > LARGEST) return "That photo is too large. Turn on JavaScript, which makes photos smaller as you add them, or choose one under 1.4 MB.";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return "That file isn’t a photo this site can show. Use a JPEG, PNG or WebP.";
  const upload: Upload = { id: crypto.randomUUID().replaceAll("-", ""), type, data: toBase64(bytes) };
  // Both have to fit in the row. The surroundings are only for changing the crop later, so they're what's left out.
  if (whole && typeof whole !== "string" && whole.size && file.size + whole.size <= LARGEST && typeof crop === "string" && isCrop(crop)) {
    const around = new Uint8Array(await whole.arrayBuffer());
    if (imageType(around)) Object.assign(upload, { whole: toBase64(around), crop });
  }
  return upload;
}

function isCrop(text: string): boolean {
  if (!/^\[\d+(,\d+){3}\]$/.test(text)) return false;
  const [top, left, bottom, right] = JSON.parse(text);
  return top < bottom && left < right && bottom <= 1000 && right <= 1000;
}

/** Steps with the photos they had. One you didn't change goes by its place, so two alike don't share a photo. */
function keepPhotos(steps: Step[], saved: Step[]): Step[] {
  const same = steps.map((s, i) => saved[i] && sameText(saved[i].text) === sameText(s.text));
  return withPhotos(steps, saved).map((s, i) => (same[i] ? { ...steps[i], ...(saved[i].image && { image: saved[i].image }) } : s));
}

/**
 * Puts a form's photos into the recipe it described. The form shows the steps of `saved`, so that's
 * what its photos are for, even if you changed the words too. Gives what's wrong if one can't be used.
 */
export async function withUploads(recipe: Recipe, form: FormData, saved?: Recipe): Promise<{ recipe: Recipe; uploads: Upload[] } | string> {
  const uploads: Upload[] = [];
  const main = await readPhoto(form, "photo");
  if (typeof main === "string") return main;
  if (main) uploads.push(main);
  // An address you typed replaces a photo of yours. The box is empty while there's one, as it isn't on the web.
  const kept = isUpload(saved?.image) && !form.has("remove_photo") ? saved!.image : "";
  const image = main ? address(main) : recipe.image || kept;

  const before: Step[] = [];
  for (const [n, step] of (saved?.steps ?? []).entries()) {
    const photo = await readPhoto(form, `step_photo_${n}`);
    if (typeof photo === "string") return photo;
    if (photo) uploads.push(photo);
    const { image: old, ...rest } = step;
    const image = photo ? address(photo) : form.has(`remove_step_photo_${n}`) ? undefined : old;
    before.push({ ...rest, ...(image && { image }) });
  }
  const steps = keepPhotos(recipe.steps, before);

  // Pictures cut from the pages a recipe was read from. Each says what it's for: "main", or the step's place as it was read.
  const uses = form.getAll("page_use").map(String);
  const read = textToSteps(String(form.get("read_steps") ?? ""));
  const wholes = form.getAll("page_whole");
  const crops = form.getAll("page_crop");
  let cover = image;
  for (const [i, file] of form.getAll("page_photo").slice(0, 30).entries()) {
    const n = /^\d+$/.test(uses[i] ?? "") ? Number(uses[i]) : -1;
    if (uses[i] !== "main" && !read[n]) continue;
    const photo = await readFile(file, wholes[i], crops[i]);
    if (typeof photo === "string") return photo;
    if (!photo) continue;
    if (uses[i] === "main") {
      if (main) continue; // One you chose yourself wins
      cover = address(photo);
    } else {
      const placed = keepPhotos(recipe.steps, read.map((s, at) => ({ ...s, ...(at === n && { image: address(photo) }) })));
      const at = placed.findIndex((s) => s.image);
      // A step you've reworded entirely is still the one in the same place.
      if (at >= 0) placed.forEach((s, j) => { if (s.image) steps[j] = { ...steps[j], image: s.image }; });
      else { const j = Math.min(n, steps.length - 1); steps[j] = { ...steps[j], image: address(photo) }; }
    }
    uploads.push(photo);
  }
  return { recipe: { ...recipe, image: cover, steps }, uploads };
}

/** What a website now says, with your own photos kept in place of its. */
export function ownPhotosFirst(recipe: Recipe, saved: Recipe): Recipe {
  const mine = withPhotos(recipe.steps.map(({ image, ...s }) => s), saved.steps.filter((s) => isUpload(s.image)));
  return { ...recipe, image: isUpload(saved.image) ? saved.image : recipe.image, steps: recipe.steps.map((s, i) => (mine[i].image ? mine[i] : s)) };
}

export const saveUploads = (db: D1Database, uploads: Upload[], at: number) =>
  uploads.map((u) => db.prepare("INSERT INTO uploads (id, type, data, whole, crop, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(u.id, u.type, u.data, u.whole ?? null, u.crop ?? null, at));

/** Deletes photos no recipe shows any more, nor any earlier version. */
export const tidyUploads = (db: D1Database) => db.prepare(
  `DELETE FROM uploads WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE instr(image, uploads.id) OR instr(steps, uploads.id) OR instr(variants, uploads.id))
     AND NOT EXISTS (SELECT 1 FROM versions WHERE instr(data, uploads.id))`);

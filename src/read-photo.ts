// Reads a recipe out of a photo, with a model that Cloudflare runs. It answers in the layout src/paste.ts reads.
// Models misread small fractions without saying so. public/app.js therefore sends enlarged parts of the page too,
// and the edit form it all opens in says to check it against the photo. Nothing is saved from here.
import type { Step } from "./recipe.ts";
import { imageType, toBase64 } from "./uploads.ts";

const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const LARGEST = 4_500_000; // For all the pictures together
export const MOST_PAGES = 6; // Each with four enlarged parts

const PROMPT = `Copy out the recipe in this picture as plain text, in exactly this layout:

# Title
Serves: how many it serves or makes
Prep time:
Cook time:
Total time:
## Ingredients
For the name of a group:
- one per line
## Steps
1. one per line
## Notes
- anything else useful

Copy the words, numbers, fractions and units exactly as they are written, even if they look wrong. Write fractions like ½ or 1⅔. Leave out any line or section the picture doesn't have. Only use a group heading if the picture has one. Never add or guess an ingredient, amount, step, time or serving count. Where you can't read something, write [unclear] in its place. If there is no recipe in the picture, reply only NO RECIPE.`;
const PARTS = "\n\nPictures named “part” are pieces of the page before them, enlarged and overlapping. Use them to read the small print, above all the fractions, and copy each line only once.";
const PAGES = "\n\nThe pages belong to one recipe. Put it together in the right order, and join a sentence that runs from one page onto the next.";

export type Read = { text: string; pages: string[]; cut: boolean } | { error: string };

/** Headings such as "FOR THE SAUCE", which it may copy without the colon that marks them. */
export const tidyAnswer = (text: string) => text.replace(/^(?:[-*]\s+)?(for\b[^\d:\n]{2,50}):?$/gim, (_, name: string) => `${name === name.toUpperCase() ? name[0] + name.slice(1).toLowerCase() : name}:`);

export async function readPhotos(ai: Ai | undefined, files: File[]): Promise<Read> {
  if (!files.length) return { error: "Choose a photo first." };
  if (!ai) return { error: "Reading photos isn’t set up on this site." };
  if (files.length > MOST_PAGES * 5 || files.reduce((sum, f) => sum + f.size, 0) > LARGEST) return { error: "Those photos are too large. Turn on JavaScript, which makes them smaller, or choose smaller ones." };
  const pages: string[] = [];
  const content: object[] = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = imageType(bytes);
    if (!type) return { error: "That file isn’t a photo this site can read. Use a JPEG, PNG or WebP." };
    const url = `data:${type};base64,${toBase64(bytes)}`;
    const part = /^part/.test(file.name) && pages.length > 0;
    if (!part) pages.push(url);
    content.push({ type: "text", text: part ? "part" : `page ${pages.length}` }, { type: "image_url", image_url: { url } });
  }
  const prompt = PROMPT + (files.length > pages.length ? PARTS : "") + (pages.length > 1 ? PAGES : "");
  try {
    const answer: any = await ai.run(MODEL as any, {
      messages: [{ role: "user", content: [{ type: "text", text: prompt }, ...content] }],
      max_tokens: 4000, temperature: 0, chat_template_kwargs: { enable_thinking: false },
    } as any);
    const choice = answer?.choices?.[0];
    const text = String(choice?.message?.content ?? answer?.response ?? "").trim();
    if (!text || /^NO RECIPE\b/i.test(text)) return { error: "No recipe could be read in that photo. Try a straighter, brighter one that fills the picture." };
    return { text: tidyAnswer(text), pages, cut: choice?.finish_reason === "length" };
  } catch (e) {
    console.error("Reading a photo failed", e);
    return { error: /neurons|allocation|4006/i.test(String(e)) ? "Today’s free allowance for reading photos is used up. Try again tomorrow, or paste the text instead." : "The photo couldn’t be read just now. Try again in a minute." };
  }
}

/** A picture printed on a page: its edges in thousandths of the page, and the step it seems to go with. 0 is the finished dish, null neither. */
export type Picture = { page: number; box: [top: number, left: number, bottom: number, right: number]; step: number | null };

const FIND = `Find each photograph or illustration printed on this cookbook page. Reply only with a JSON array, one object for each:
{"box_2d": [ymin, xmin, ymax, xmax], "shows": "a few words", "step": 0}
box_2d is the picture's edges, from 0 to 1000, without its caption or the text around it. "step" is the number, in the list below, of the step it goes with, 0 for the finished dish, or null if neither. If the whole page is one photograph, give its whole area. If there are no pictures, reply [].

The recipe's steps are:
`;

/** The usable pictures in an answer, which may be cut short or wrapped in Markdown. */
export function readFound(answer: string, page: number, steps: number): Picture[] {
  return [...answer.matchAll(/\{[^{}]*\}/g)].flatMap(([json]) => {
    try {
      const { box_2d: b, step } = JSON.parse(json);
      if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite)) return [];
      const [top, left, bottom, right] = b.map((n: number) => Math.round(Math.min(1000, Math.max(0, n))));
      // Anything smaller is an icon or an ornament.
      if (bottom - top < 60 || right - left < 60) return [];
      return [{ page, box: [top, left, bottom, right] as Picture["box"], step: Number.isInteger(step) && step >= 0 && step <= steps ? step : null }];
    } catch {
      return [];
    }
  }).slice(0, 8);
}

/** Pictures on the pages. A page at a time, since the model mixes up places when it's shown several. They're an extra, so failing gives none. */
export async function findPictures(ai: Ai | undefined, pages: string[], steps: Step[]): Promise<Picture[]> {
  const list = steps.map((s, i) => `${i + 1}. ${s.text.slice(0, 200)}`).join("\n");
  const found = await Promise.all(pages.map(async (url, page) => {
    try {
      const answer: any = await ai!.run(MODEL as any, {
        messages: [{ role: "user", content: [{ type: "text", text: FIND + list }, { type: "image_url", image_url: { url } }] }],
        max_tokens: 700, temperature: 0, chat_template_kwargs: { enable_thinking: false },
      } as any);
      return readFound(String(answer?.choices?.[0]?.message?.content ?? answer?.response ?? ""), page, steps.length);
    } catch (e) {
      console.error("Finding pictures failed", e);
      return [];
    }
  }));
  return found.flat();
}

// Makes wrangler.site.jsonc from wrangler.jsonc and site.json. `npm run wrangler` and `npm run deploy` run it first.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fillConfig, readSite } from "./site.ts";

try {
  const config = fillConfig(readFileSync("wrangler.jsonc", "utf8"), readSite());
  writeFileSync("wrangler.site.jsonc", `// Made by scripts/config.ts. Change wrangler.jsonc or site.json instead.\n${config}`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
if (!existsSync("public/save-recipe.shortcut")) console.warn("Note: there's no iPhone shortcut to publish. `npm run shortcut` makes it, on a Mac.");

// Reads site.json, which holds what belongs to one site and stays out of git.
import { existsSync, readFileSync } from "node:fs";

const FILE = new URL("../site.json", import.meta.url);
const RULES = {
  domain: [/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "your site's address without https://, such as recipes.example.com"],
  databaseId: [/^[0-9a-f-]{36}$/, "the id that `npx wrangler d1 create recipes` gave you"],
  accessTeamDomain: [/^[a-z0-9-]+\.cloudflareaccess\.com$/, "your Zero Trust team domain, such as something.cloudflareaccess.com"],
  accessAud: [/^[0-9a-f]{64}$/, "the audience tag of your Access application"],
} as const;

export type Site = Record<keyof typeof RULES, string>;

export function checkSite(site: Partial<Site>): Site {
  const wrong = Object.entries(RULES).filter(([key, [rule]]) => !rule.test(site[key as keyof Site] ?? ""));
  if (site.domain?.endsWith(".workers.dev") && !/^recipes\.[a-z0-9-]+\.workers\.dev$/.test(site.domain)) throw new Error("site.json: a workers.dev domain has to be recipes.<your subdomain>.workers.dev");
  if (wrong.length) throw new Error(`site.json needs:\n${wrong.map(([key, [, what]]) => `  ${key}: ${what}`).join("\n")}`);
  return site as Site;
}

export function readSite(): Site {
  if (!existsSync(FILE)) throw new Error("There's no site.json. Copy site.example.json to site.json and fill it in.");
  return checkSite(JSON.parse(readFileSync(FILE, "utf8")));
}

/** Puts a site's values in the places marked for them in wrangler.jsonc. */
export function fillConfig(config: string, site: Site): string {
  const places = { SITE_DOMAIN: site.domain, SITE_DATABASE_ID: site.databaseId, SITE_ACCESS_TEAM_DOMAIN: site.accessTeamDomain, SITE_ACCESS_AUD: site.accessAud };
  for (const [place, value] of Object.entries(places)) {
    if (config.split(`"${place}"`).length !== 2) throw new Error(`wrangler.jsonc should have "${place}" in it once.`);
    config = config.replace(`"${place}"`, () => JSON.stringify(value));
  }
  // Cloudflare's own free addresses are turned on, rather than routed to.
  if (site.domain.endsWith(".workers.dev")) {
    for (const [from, to] of [['"workers_dev": false', '"workers_dev": true'], [/"routes": \[[^\]]*\]/, '"routes": []']] as const) {
      const changed = config.replace(from, to);
      if (changed === config) throw new Error("wrangler.jsonc has changed, so scripts/site.ts can't turn on a workers.dev address.");
      config = changed;
    }
  }
  return config;
}

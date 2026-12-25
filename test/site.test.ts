import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { checkSite, fillConfig } from "../scripts/site.ts";

const site = { domain: "food.example.com", databaseId: "11111111-2222-3333-4444-555555555555", accessTeamDomain: "team.cloudflareaccess.com", accessAud: "a".repeat(64) };

test("a site's values fill every marked place in wrangler.jsonc", () => {
  const config = fillConfig(readFileSync("wrangler.jsonc", "utf8"), site);
  for (const value of Object.values(site)) assert.ok(config.includes(JSON.stringify(value)));
  assert.doesNotMatch(config, /"SITE_/);
  assert.throws(() => fillConfig("{}", site), /SITE_DOMAIN/);
});

test("a free workers.dev address is turned on instead of routed to", () => {
  const free = checkSite({ ...site, domain: "recipes.someone.workers.dev" });
  const config = fillConfig(readFileSync("wrangler.jsonc", "utf8"), free);
  assert.match(config, /"workers_dev": true/);
  assert.match(config, /"routes": \[\],/);
  assert.match(config, /"preview_urls": false/);
  assert.match(fillConfig(readFileSync("wrangler.jsonc", "utf8"), site), /"workers_dev": false/);
  assert.throws(() => checkSite({ ...site, domain: "food.someone.workers.dev" }), /recipes\.<your subdomain>/);
});

test("site.json says what's missing or wrong", () => {
  assert.deepEqual(checkSite(site), site);
  assert.throws(() => checkSite({ ...site, domain: "https://food.example.com" }), /domain: your site's address without https/);
  assert.throws(() => checkSite(JSON.parse(readFileSync("site.example.json", "utf8"))), /databaseId[^]*accessAud/);
});

// So that nothing of yours gets into the shared code. Checks files not yet committed too.
test("your own values are only in files git ignores", { skip: !(existsSync("site.json") && existsSync(".git")) }, () => {
  const mine = Object.values(JSON.parse(readFileSync("site.json", "utf8")) as Record<string, string>);
  const parent = mine[0].split(".").slice(1);
  if (parent.length > 1) mine.push(parent.join("."));
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\0").filter((f) => f && existsSync(f));
  assert.ok(files.length > 20 && !files.includes("site.json"));
  assert.deepEqual(files.filter((f) => mine.some((value) => value && readFileSync(f).includes(value))), []);
});

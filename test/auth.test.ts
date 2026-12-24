import { test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { isOwner, safeNext } from "../src/auth.ts";

const team = "team.cloudflareaccess.com";
const real = await generateKeyPair("RS256");
const forged = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(real.publicKey)), kid: "k", alg: "RS256" };
globalThis.fetch = async (url) => {
  assert.equal(String(url), `https://${team}/cdn-cgi/access/certs`);
  return Response.json({ keys: [jwk] });
};

const sign = (o: { email?: string; aud?: string; iss?: string; exp?: string; key?: CryptoKey } = {}) =>
  new SignJWT({ email: o.email ?? "me@example.com" }).setProtectedHeader({ alg: "RS256", kid: "k" }).setIssuedAt()
    .setIssuer(o.iss ?? `https://${team}`).setAudience(o.aud ?? "aud").setExpirationTime(o.exp ?? "5m").sign(o.key ?? real.privateKey);

const env = { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: "aud", OWNER_EMAIL: "Me@Example.com" };
const check = (token?: string, vars: object = env, url = "https://recipes.example.com/login") =>
  isOwner({ env: vars, req: { url, header: () => token } } as any);

test("only the owner's valid Access token signs in", async (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal(await check(await sign()), true);
  assert.equal(await check(undefined), false);
  assert.equal(await check("nonsense"), false);
  assert.equal(await check(await sign({ email: "other@example.com" })), false);
  assert.equal(await check(await sign({ aud: "another-app" })), false);
  assert.equal(await check(await sign({ iss: "https://evil.cloudflareaccess.com" })), false);
  assert.equal(await check(await sign({ exp: "-5m" })), false);
  assert.equal(await check(await sign({ key: forged.privateKey })), false);
});

test("nobody signs in until Access is set up, and the local shortcut works only on localhost", async () => {
  const token = await sign();
  for (const missing of Object.keys(env)) assert.equal(await check(token, { ...env, [missing]: "" }), false, missing);
  assert.equal(await check(undefined, { DEV_LOGIN: "1" }), false);
  assert.equal(await check(undefined, { DEV_LOGIN: "1" }, "http://localhost:8787/login"), true);
});

test("signing in only leads back to this site", () => {
  const site = "https://recipes.example.com";
  assert.equal(safeNext("/r/1?a=b", site), "/r/1?a=b");
  for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/login?next=/", undefined]) assert.equal(safeNext(bad, site), "/");
});

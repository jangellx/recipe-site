// Signing in: Cloudflare Access guards /login only and proves who is there (a code sent by email).
// The site then sets its own cookie, because an Access session can't last longer than a month.
import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { App } from "./index";

const DAY = 86400;
const LIFETIME = 400 * DAY; // The longest browsers allow. Each visit starts it over.

export const now = () => Math.floor(Date.now() / 1000);

const isSecure = (c: Context) => new URL(c.req.url).protocol === "https:";
const cookieName = (c: Context) => (isSecure(c) ? "__Host-session" : "session");

async function sha256(s: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sendCookie(c: Context, token: string) {
  setCookie(c, cookieName(c), token, { path: "/", httpOnly: true, secure: isSecure(c), sameSite: "Lax", maxAge: LIFETIME });
}

/** The signed-in session's id, or null. */
export async function currentSession(c: Context<App>): Promise<string | null> {
  const token = getCookie(c, cookieName(c));
  if (!token) return null;
  const id = await sha256(token);
  const row = await c.env.DB.prepare("SELECT last_seen_at FROM sessions WHERE id = ? AND last_seen_at > ?")
    .bind(id, now() - LIFETIME).first<{ last_seen_at: number }>();
  if (!row) return null;
  if (row.last_seen_at < now() - DAY) {
    await c.env.DB.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?").bind(now(), id).run();
    sendCookie(c, token);
  }
  return id;
}

export async function startSession(c: Context<App>) {
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const ua = c.req.header("User-Agent") ?? "";
  // HomeView's Safari calls itself an iPhone or iPad, so the date is what tells devices apart.
  const device = /iPhone|iPad/.test(ua) ? "iPhone, iPad or HomeView" : /Macintosh/.test(ua) ? "Mac" : "Other device";
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessions WHERE last_seen_at < ?").bind(now() - LIFETIME),
    c.env.DB.prepare("INSERT INTO sessions (id, device, created_at, last_seen_at) VALUES (?, ?, ?, ?)")
      .bind(await sha256(token), device, now(), now()),
  ]);
  sendCookie(c, token);
}

export async function endSession(c: Context<App>, id: string) {
  await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
  if (id === c.get("session")) deleteCookie(c, cookieName(c), { path: "/", secure: isSecure(c) });
}

let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

/** Whether Access has checked this request and it is the owner. Anything missing means no. */
export async function isOwner(c: Context<App>): Promise<boolean> {
  const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: audience, OWNER_EMAIL: owner, DEV_LOGIN } = c.env;
  // DEV_LOGIN is only in .dev.vars. The host check is a second guard should it ever be deployed.
  if (DEV_LOGIN === "1" && new URL(c.req.url).hostname === "localhost") return true;
  const token = c.req.header("Cf-Access-Jwt-Assertion");
  if (!team || !audience || !owner || !token) return false;
  try {
    keys ??= createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`));
    const { payload } = await jwtVerify(token, keys, { issuer: `https://${team}`, audience, algorithms: ["RS256"] });
    return typeof payload.email === "string" && payload.email.toLowerCase() === owner.toLowerCase();
  } catch (e) {
    console.error("Access token rejected", e);
    return false;
  }
}

/** A path on this site to go to after signing in. */
export function safeNext(next: string | undefined, origin: string): string {
  try {
    const url = new URL(next ?? "/", origin);
    if (url.origin === origin && url.pathname !== "/login") return url.pathname + url.search;
  } catch {}
  return "/";
}

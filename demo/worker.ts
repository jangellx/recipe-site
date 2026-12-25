// The demo's service worker: it answers for the server that GitHub Pages doesn't have.
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { answer, openSite } from "./site";
import type { Database } from "./database";

declare const MIGRATIONS: string[];
declare const FILES: string[];
declare const CODE: string;
const worker = self as any; // The types here are for Cloudflare's Workers
const base = new URL(worker.registration.scope).pathname;

/** One value kept in this browser: the whole database. */
function store(mode: "readonly" | "readwrite", act: (s: any) => any): Promise<any> {
  return new Promise((done, failed) => {
    const open = worker.indexedDB.open("recipe-demo", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => failed(open.error);
    open.onsuccess = () => {
      const change = open.result.transaction("files", mode);
      const asked = act(change.objectStore("files"));
      change.oncomplete = () => { open.result.close(); done(asked.result); };
      change.onerror = change.onabort = () => { open.result.close(); failed(change.error); };
    };
  });
}
const load = () => store("readonly", (s) => s.get("database")).catch((e) => void console.error("Nothing can be kept in this browser", e));
const save = (db: Database) => store("readwrite", (s) => s.put(db.bytes(), "database"));

// The browser stops this script whenever it's idle, so it opens the database again each time it starts.
let opened: Promise<Database> | undefined;
const sqlite = () => sqlite3InitModule();
const database = () => (opened ??= (async () => openSite(await sqlite(), MIGRATIONS, await load()))());

async function reset() {
  (await database()).close();
  opened = (async () => openSite(await sqlite(), MIGRATIONS))();
  await save(await opened);
  return new Response(null, { status: 303, headers: { Location: worker.registration.scope } });
}

async function respond(event: any): Promise<Response> {
  const { request } = event;
  const isRead = request.method === "GET" || request.method === "HEAD";
  // A page on another site could send a form here. Only a page being opened can come from elsewhere.
  const from = request.mode !== "navigate" ? worker.location.origin : request.referrer ? new URL(request.referrer).origin : "null";
  if (request.url === `${worker.registration.scope}demo/reset` && !isRead) return from === worker.location.origin ? reset() : new Response("Forbidden", { status: 403 });
  const db = await database();
  const before = db.changes();
  const response = await answer(db, {
    method: request.method, url: request.url, origin: from,
    referrer: request.referrer.startsWith(worker.registration.scope) ? request.referrer : "",
    type: request.headers.get("Content-Type") ?? "", body: isRead ? undefined : await request.arrayBuffer(),
  }, base, CODE);
  if (db.changes() !== before) {
    const saved = save(db);
    if (isRead) event.waitUntil(saved.catch(console.error));
    else await saved; // So that a change you've seen made is never lost
  }
  return response;
}

const broken = (e: unknown) => {
  console.error(e);
  return new Response("The demo couldn’t do that. This browser may be blocking storage, as private windows do. Go back and try again.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
};

worker.addEventListener("install", () => worker.skipWaiting());
worker.addEventListener("activate", (e: any) => e.waitUntil(worker.clients.claim()));
worker.addEventListener("fetch", (e: any) => {
  const url = new URL(e.request.url);
  if (url.origin !== worker.location.origin || !url.pathname.startsWith(base) || FILES.includes(url.pathname.slice(base.length))) return;
  e.respondWith(respond(e).catch(broken));
});

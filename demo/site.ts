// The site itself, answering requests inside a browser. It's the same code as the real one: this only
// signs the visitor in, and moves its addresses under the folder GitHub Pages serves the demo from.
import site from "../src/index";
import { now } from "../src/auth";
import { openDatabase, type Database } from "./database";
import { addSamples } from "./samples";

export type Asked = { method: string; url: string; origin: string; referrer: string; type: string; body?: ArrayBuffer };

const TOKEN = "demo";

async function signIn(db: D1Database) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(TOKEN));
  const id = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await db.prepare("INSERT INTO sessions (id, device, created_at, last_seen_at) VALUES (?, 'This browser', ?, ?) ON CONFLICT DO UPDATE SET last_seen_at = excluded.last_seen_at").bind(id, now(), now()).run();
  await db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('mail_address', 'recipes@example.com')").run(); // Shows that part of the Devices page
}

/** Opens what this browser saved. If that can't be read, or there's nothing, it starts with the samples. */
export async function openSite(sqlite3: unknown, migrations: string[], saved?: Uint8Array): Promise<Database> {
  let db: Database | undefined;
  try {
    if (saved) db = openDatabase(sqlite3, migrations, saved);
  } catch (e) {
    console.error("The saved demo couldn’t be opened", e);
  }
  if (!db) {
    db = openDatabase(sqlite3, migrations);
    await addSamples(db.d1, now());
  }
  await signIn(db.d1);
  return db;
}

/** `base` is the demo's folder, such as /recipe-site/. */
export async function answer(db: Database, asked: Asked, base: string, code = ""): Promise<Response> {
  const outside = (path: string) => base + path.slice(1);
  const inside = (address: string) => {
    const url = new URL(address);
    return url.origin + "/" + url.pathname.slice(base.length) + url.search;
  };
  const request = new Request(inside(asked.url), { method: asked.method, body: asked.body });
  // A browser's own Request drops these headers, which a server would have been sent.
  const headers = new Headers({ Cookie: `session=${TOKEN}; __Host-session=${TOKEN}`, Origin: asked.origin });
  if (asked.type) headers.set("Content-Type", asked.type);
  if (asked.body) headers.set("Content-Length", String(asked.body.byteLength)); // Without it, the size check makes a new Request
  if (asked.referrer) headers.set("Referer", inside(asked.referrer));
  Object.defineProperties(request, {
    headers: { value: headers },
    cf: { value: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } },
    formData: { value: () => new Response(asked.body, { headers: { "Content-Type": asked.type } }).formData() },
  });

  const env = { DB: db.d1, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" };
  const context = { waitUntil() {}, passThroughOnException() {}, props: {} };
  const response = await site.fetch(request as any, env, context as any);

  const sent = new Headers(response.headers);
  const to = sent.get("Location");
  if (to?.startsWith("/")) sent.set("Location", new URL(outside(to), asked.url).href);
  if (!sent.get("Content-Type")?.startsWith("text/html")) return new Response(response.body, { status: response.status, headers: sent });
  const html = (await response.text())
    .replace(/ (href|src|action|data-cook)="\/(?!\/)/g, ` $1="${base}`)
    .replace("</head>", `<link rel="stylesheet" href="${base}demo.css"></head>`)
    // Shown so that visitors can see what a real one does, but it can't be used here.
    .replaceAll('<section class="real-site">', '<p class="tip not-here">Only on a real site, not in this demo:</p><section class="real-site" inert>')
    // The Cook page has no room for this, and its body has a class.
    .replace("<body>", `<body><div class="demo"><p><strong>This is a demo.</strong> Your changes are saved only in this browser.</p>
      <form method="post" action="${base}demo/reset" data-confirm="Start over with the sample recipes? Everything you changed here will be gone."><button class="plain">Start over</button></form>
      ${code && `<a href="${code}">Get the code</a>`}</div>`);
  return new Response(html, { status: response.status, headers: sent });
}

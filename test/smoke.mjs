// End-to-end check against the running dev server (npm run dev). Cleans up after itself.
import assert from "node:assert/strict";
const base = process.env.BASE ?? "http://localhost:8787";
let cookie = "";
const go = (path, { form, origin = base, signedIn = true } = {}) => fetch(base + path, {
  redirect: "manual",
  method: form ? "POST" : "GET",
  headers: { ...(signedIn && { cookie }), ...(form && { origin }) },
  body: form && (form instanceof FormData ? form : new URLSearchParams(form)),
});

// Signed out: no page and no write gets through.
for (const path of ["/", "/r/abc", "/add", "/new", "/devices", "/settings", "/r/abc/edit", "/r/abc/cook", "/cook", "/shopping", "/backup", "/photo/abc", "/photo/abc/whole"]) {
  const res = await go(path, { signedIn: false });
  assert.equal(res.status, 302, path);
  assert.equal(res.headers.get("location"), `/login?next=${encodeURIComponent(path)}`);
}
for (const path of ["/new", "/add", "/add/page", "/add/preview", "/add/text", "/add/photo", "/r/abc/delete", "/r/abc/change", "/view", "/r/abc/photo", "/settings", "/r/abc/favorite", "/r/abc/edit", "/devices/sign-out", "/r/abc/notes", "/r/abc/version", "/r/abc/restore", "/r/abc/unswap", "/r/abc/butter", "/r/abc/refresh", "/r/abc/cooked", "/convection", "/mail/seen", "/shopping/add", "/shopping/remove", "/shopping/choose"]) {
  assert.equal((await go(path, { form: { a: "1" }, signedIn: false })).status, 401, path);
}

// Sign in, and only ever return to this site.
for (const [next, expected] of [["/r/x?a=1", "/r/x?a=1"], ["//evil.com", "/"], ["/\\evil.com", "/"], ["https://evil.com", "/"], ["/login", "/"]]) {
  const res = await go(`/login?next=${encodeURIComponent(next)}`, { signedIn: false });
  assert.equal(res.headers.get("location"), expected, next);
  const old = cookie;
  cookie = res.headers.get("set-cookie").split(";")[0];
  assert.match(res.headers.get("set-cookie"), /Max-Age=34560000.*HttpOnly.*SameSite=Lax/);
  if (old) assert.equal((await fetch(`${base}/`, { headers: { cookie: old } })).status, 200);
}
assert.equal((await go("/", { signedIn: true })).status, 200);
assert.equal((await go("/new", { form: { title: "x" }, origin: "https://evil.com" })).status, 403);

// Import what the bookmark sends.
const tag = Date.now();
const page = JSON.stringify({
  url: `https://example.com/smoke-${tag}?utm_source=x`, servings: "2",
  blocks: [JSON.stringify({ "@type": "Recipe", name: `Smoke ${tag} </script><b>`, recipeIngredient: ["1 egg", "100% rye"], recipeInstructions: [{ text: "<p>Boil 9 min.</p>" }], totalTime: "PT10M" })],
});
let res = await go("/add/preview", { form: { page } });
const confirmPage = await res.text();
assert.equal(res.status, 200);
assert.ok(confirmPage.includes(`Smoke ${tag}`) && !confirmPage.includes("</script><b>"));
assert.ok(!(await (await go("/")).text()).includes(`Smoke ${tag}`), "previewing saves nothing");
assert.equal((await go("/add/preview", { form: { page: "{oops" } })).status, 422);
res = await go("/add/page", { form: { page, pick: "0-0" } });
assert.equal(res.status, 303);
const path = res.headers.get("location").split("?")[0];
assert.match(await (await go("/add/preview", { form: { page } })).text(), /You have this one/);
await go(`${path}/favorite`, { form: { on: "1" } });
assert.equal((await go("/add/page", { form: { page, pick: "0-0" } })).headers.get("location"), `${path}?from=again`);
assert.match(await (await go(`${path}?from=again`)).text(), /\(2 times\)[\s\S]*/);
assert.match(await (await go(path + "?from=again")).text(), /aria-pressed="true"/, "adding again keeps the favorite");
await go(`${path}/favorite`, { form: { on: "0" } });

// Deliveries: added by date, then a changed order swaps what it brought in.
const dish = (name) => ({ url: `https://www.blueapron.com/recipes/standard-meal-kit/smoke-d-${name}-${tag}`, blocks: [JSON.stringify({ "@type": "Recipe", name: `Smoke d ${name} ${tag}`, recipeIngredient: ["1 egg", "2 oz rice"], recipeInstructions: ["Cook."] })] });
const soon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
const sync = async (...names) => {
  const sent = JSON.stringify({ pages: names.map(dish), missing: [], all: false, until: soon, deliveries: [{ cycle: `smoke-${tag}`, date: soon, items: names.map((n) => dish(n).url) }] });
  const html = await (await go("/add/preview", { form: { page: sent } })).text();
  const ticked = [...html.matchAll(/name="(pick|drop)" value="([^"]+)" checked/g)].map((m) => [m[1], m[2]]);
  const res = await fetch(`${base}/add/page`, { method: "POST", redirect: "manual", headers: { cookie, origin: base }, body: new URLSearchParams([["page", sent], ...ticked]) });
  return { html, to: res.headers.get("location") };
};
assert.equal((await sync("one", "two")).to, "/?source=blueapron&show=upcoming&added=2&placed=0&removed=0");
const changed = await sync("two", "three");
assert.match(changed.html, /No longer ordered[^]*Smoke d one[^]*Will be removed[^]*Already added/);
assert.equal(changed.to, "/?source=blueapron&show=upcoming&added=1&placed=0&removed=1");
assert.match((await sync("two", "three")).html, /These orders are up to date/);
const tab = await (await go("/?source=blueapron")).text();
assert.ok(!tab.includes("Next week</h3>") && !tab.includes(`Smoke d two ${tag}`), "opens on this week only");
assert.match(tab, /show=upcoming">Upcoming weeks/);
assert.match(await (await go(`/?source=blueapron&sort=week&q=${tag}`)).text(), /Smoke d two/, "searching covers every week");
const byDelivery = await (await go("/?source=blueapron&show=upcoming")).text();
assert.match(byDelivery, /Next week<\/h3>[^]*Smoke d (two|three)/);
assert.ok(!byDelivery.includes(`Smoke d one ${tag}`));
// Outside their tab, only Blue Apron favorites are listed, but a search finds the rest.
const lists = async (q) => (await (await go(q)).text()).includes(`Smoke d two ${tag}`);
const two = byDelivery.match(/href="(\/r\/\w+)"(?:(?!href=)[^])*?<strong>Smoke d two/)[1];
assert.deepEqual([await lists("/"), await lists("/?type=Main"), await lists(`/?q=${tag}`)], [false, false, true]);
await go(`${two}/favorite`, { form: { on: "1" } });
assert.deepEqual([await lists("/"), await lists("/?type=Main"), await lists("/?favorites=1")], [true, true, true]);
await go(`${two}/favorite`, { form: { on: "0" } });
assert.equal((await sync("four")).to, "/?source=blueapron&show=upcoming&added=1&placed=0&removed=2");
const last = (await (await go("/?source=blueapron&show=upcoming")).text()).match(/href="(\/r\/\w+)"(?:(?!href=)[^])*?<strong>Smoke d four/)[1];
assert.match(await (await go(last)).text(), /Delivery: /);
await go(`${last}/delete`, { form: { a: "1" } });

// Variants: the ordered one is the recipe, the other has a button, and a changed ingredient is crossed out.
{
  const way = (id, core, meat) => ({ id, core, name: `with ${meat}`, ingredients: [`10 oz ${meat}`, "¼ cup Sour Cream"], steps: [{ name: "Cook", text: `<p>Cook the ${meat}. Add the sour cream.</p>` }] });
  const url = `https://www.blueapron.com/recipes/standard-meal-kit/smoke-v-${tag}`;
  const sent = (variant) => JSON.stringify({ pages: [{ url, variants: [way("a1", true, "Beef"), way("b2", false, "Pork")], variant, blocks: [JSON.stringify({ "@type": "Recipe", name: `Smoke v ${tag}`, recipeIngredient: ["10 oz Beef", "¼ cup Sour Cream"], recipeInstructions: ["Cook the Beef."], prepTime: "PT15M", totalTime: "PT15M" })] }], missing: [], all: false, until: soon, deliveries: [{ cycle: `smoke-v-${tag}`, date: soon, items: [url] }] });
  await go("/add/page", { form: { page: sent("b2"), pick: "0-0" } });
  const at = (await (await go(`/?q=Smoke v ${tag}`)).text()).match(/href="(\/r\/\w+)"/)[1];
  const see = async (q = "") => (await go(at + q)).text();
  assert.match(await see(), /With Pork \(ordered\)[^]*10 oz Pork/);
  // All of its 15 minutes are active, so it says 15 once. It isn't a favorite, but it is quick.
  assert.match(await see(), /<p class="facts scroller">(<span>[^<]*<\/span>)*<span>15 min total/);
  assert.doesNotMatch(await see(), /15 min (active|prep)|"prepTime"/);
  assert.ok((await (await go("/?quick=1")).text()).includes(at));
  assert.ok(!(await (await go("/?type=Main")).text()).includes(at));
  assert.match(await see("?variant=a1&size=half"), /"name":"[^"]*\(With Beef, ½×\)"[^]*5 oz Beef/);
  assert.match(await (await go("/add/preview", { form: { page: sent("b2") } })).text(), /up to date/);
  assert.match(await (await go("/add/preview", { form: { page: sent("a1") } })).text(), /Update your recipes\?[^]*With Beef is on order, so the recipe changes to that/);
  await go("/add/page", { form: { page: sent("a1") } });
  assert.match(await see(), /With Beef \(ordered\)[^]*10 oz Beef/);
  const mail = `Order: B0000000 We'll be sending you greek yogurt in place of the sour cream for your Smoke v ${tag} recipe. We look forward to it!`;
  assert.equal((await go("/add/text", { form: { text: mail } })).headers.get("location"), `${at}?from=swapped`);
  await go("/add/text", { form: { text: mail } });
  const changed = await see("?variant=b2&size=double");
  assert.equal(changed.match(/<del>½ cup Sour Cream<\/del> <ins><span data-other="about 115 g">½ cup<\/span> Greek Yogurt<\/ins>/g)?.length, 1);
  assert.match(changed, /"½ cup Greek Yogurt \(in place of Sour Cream\)"[^]*Add the greek yogurt \(½ cup\)\./);
  await go("/shopping/add", { form: { id: at.slice(3), size: "", variant: "b2" } });
  assert.match(await (await go("/shopping")).text(), /Pork[^<]*, 10 oz/);
  assert.match(await (await go("/shopping")).text(), /Greek Yogurt, ¼ cup/);
  assert.equal((await go(`${at}/unswap`, { form: { swap: changed.match(/name="swap" value="(\d+)"/)[1], back: at } })).headers.get("location"), `${at}?from=unswapped`);
  assert.doesNotMatch(await see(), /<del>/);
  assert.equal((await go("/add/text", { form: { text: mail.replace("Smoke v", "Unknown") } })).status, 422);
  // The same by email, which needs an address to be set up. The local one is made here.
  const { execFileSync } = await import("node:child_process");
  const sql = (command) => execFileSync("npx", ["wrangler", "d1", "execute", "recipes", "--local", "--command", command], { stdio: "pipe" });
  const to = `smoke-${tag}@in.example`;
  sql(`INSERT INTO settings VALUES ('mail_address', '${to}') ON CONFLICT DO UPDATE SET value = excluded.value`);
  const email = (rcpt, body) => fetch(`${base}/cdn-cgi/local/email?from=a@b.example&to=${rcpt}`, {
    method: "POST", body: [`From: a@b.example`, `To: ${rcpt}`, `Subject: Smoke mail ${tag}`, `Message-ID: <${Math.random()}@b.example>`, "MIME-Version: 1.0", "Content-Type: text/html; charset=utf-8", "", `<style>p{}</style><p>${body}</p>`].join("\r\n"),
  });
  await email("wrong@in.example", mail);
  assert.doesNotMatch(await see(), /<del>/);
  await email(to, mail.replace("greek yogurt", "<b>greek yogurt</b>").replace("Smoke v", "<i>Smoke</i> v"));
  assert.match(await see(), /<del>¼ cup Sour Cream<\/del> <ins><span data-other="about 57 g">¼ cup<\/span> Greek Yogurt<\/ins>/);
  // A second email about another part of the recipe adds to the first.
  await email(to, mail.replace("greek yogurt", "ground turkey").replace("sour cream", "beef").replace("We look", "Cook it to 165°F. We look"));
  const both = await see();
  assert.match(both, /<del>¼ cup Sour Cream<\/del> <ins><span data-other="about 57 g">¼ cup<\/span> Greek Yogurt<\/ins>/);
  assert.match(both, /<del>10 oz Beef<\/del> <ins>10 oz Ground Turkey<\/ins>/);
  assert.equal(both.match(/Changed by Blue Apron:/g).length, 2);
  assert.equal(both.match(/class="note">[^]*?Cook it to 165°F\./g)?.length, 1);
  await email(to, "Your confirmation code is 1234");
  const devices = await (await go("/devices?by=mail")).text();
  assert.match(devices, new RegExp(`Smoke mail ${tag}[^]*no ingredient change found[^]*code is 1234[^]*Smoke mail ${tag}[^]*recipe updated`));
  // The main page says what each email did until it's dismissed.
  await email(to, mail.replace("Smoke v", "Unknown"));
  const home = async () => (await (await go("/")).text()).split('class="notice news"').slice(1).filter((n) => n.includes(tag));
  const news = await home();
  assert.equal(news.length, 4);
  assert.match(news[0], /haven’t saved/);
  assert.match(news[1], /no ingredient change was found/);
  assert.match(news[2], /ground turkey in place of beef/);
  assert.match(news[3], new RegExp(`href="${at}"[^]*greek yogurt in place of sour cream`));
  assert.equal((await go("/mail/seen", { form: { id: news[1].match(/name="id" value="(\d+)"/)[1] } })).headers.get("location"), "/");
  assert.deepEqual((await home()).map((n) => n.match(/value="(\d+)"/)[1]), [news[0], news[2], news[3]].map((n) => n.match(/value="(\d+)"/)[1]));
  // Dismissing all leaves one that came in after the page was opened.
  assert.match(await (await go("/")).text(), /name="all"[^>]*>Dismiss all/);
  await go("/mail/seen", { form: { id: news[2].match(/value="(\d+)"/)[1], all: "1" } });
  assert.equal((await home()).length, 1);
  await go("/mail/seen", { form: { id: news[0].match(/value="(\d+)"/)[1], all: "1" } });
  assert.equal((await home()).length, 0);
  sql(`DELETE FROM mail WHERE subject = 'Smoke mail ${tag}'; DELETE FROM settings WHERE key = 'mail_address'`);
  await go(`${at}/delete`, { form: { a: "1" } });
}

// A whole order: the ready-made item starts unticked, repeats are counted, and only ticked ones are saved.
const meal = (name, cat, ings) => ({ url: `https://www.blueapron.com/recipes/${cat}/smoke-${name}-${tag}`, blocks: [JSON.stringify({ "@type": "Recipe", name: `Smoke ${name} ${tag}`, recipeIngredient: ings, recipeInstructions: ["Cook."] })] });
const order = JSON.stringify({ pages: [meal("a", "standard-meal-kit", ["1 egg", "2 oz rice"]), meal("b", "lunch-meal-kit", ["1 egg", "2 oz rice"]), meal("cupcake", "x", ["6 each Cupcakes"])], missing: ["Lost Dish"] });
const orderPage = await (await go("/add/preview", { form: { page: order } })).text();
assert.match(orderPage, /Add 2 recipes\?[\s\S]*Lost Dish/);
assert.equal(orderPage.match(/checked/g).length, 2);
// Tapping the butter switches it, and the salt follows, everywhere the recipe is shown.
{
  const form = { title: `Butter ${tag}`, type: "Dessert", ingredients: "1 cup unsalted butter, softened\n1 tsp salt", steps: "Cream the unsalted butter.\nWhisk in the salt.\nServe with melted butter.", source_url: "" };
  const to = (await go("/new", { form })).headers.get("location").split("?")[0];
  const before = await (await go(to)).text();
  assert.match(before, /1 cup<\/span> <button form="butter" class="switch"[^>]*>unsalted butter<\/button>[^]*<form id="butter"[^>]*>[^]*name="using" value="salted"/);
  assert.equal((await go(`${to}/butter`, { form: { using: "salted", back: `${to}/cook?size=half` } })).headers.get("location"), `${to}/cook?size=half`);
  const after = await (await go(to)).text();
  assert.match(after, />salted butter<\/button>[^]*<del>1 tsp salt<\/del> <ins><span[^>]*>about ½ teaspoon<\/span> salt<\/ins>[^]*name="using" value=""/);
  assert.match(after, /melted <b class="ingredient"><button[^>]*>salted butter<\/button>/);
  assert.match(after, /"about ½ teaspoon salt"/, "HomeView gets it too");
  assert.match(await (await go(`${to}/cook`)).text(), /<form id="butter"[^]*about ½ teaspoon of salt/);
  await go("/shopping/add", { form: { id: to.slice(3), size: "" } });
  assert.match(await (await go("/shopping?by=list")).text(), /[Ss]alted butter/);
  await go("/shopping/remove", { form: { id: to.slice(3) } });
  assert.equal((await go(`${to}/butter`, { form: { using: "", back: "https://evil.com" } })).headers.get("location"), to);
  assert.doesNotMatch(await (await go(to)).text(), />salted butter</);
  await go(`${to}/delete`, { form: { a: "1" } });
}

const send = (picks) => fetch(`${base}/add/page`, { method: "POST", redirect: "manual", headers: { cookie, origin: base }, body: new URLSearchParams([["page", order], ...picks.map((p) => ["pick", `0-${p}`])]) });
assert.equal((await send(["0"])).headers.get("location"), "/?source=blueapron&added=1&again=0");
assert.equal((await send(["0", "1"])).headers.get("location"), "/?source=blueapron&added=1&again=1");
const listed = await (await go("/?source=blueapron&added=1&again=1")).text();
assert.match(listed, /1 recipe added\. 1 you already had was added again\./);
assert.ok(!listed.includes(`Smoke cupcake ${tag}`));
assert.match(listed, /<option value="week" selected/, "the Blue Apron tab is by week unless told otherwise");
assert.match(listed, /This week<\/h3>/);
assert.ok(!listed.includes(path), "only Blue Apron's");
assert.doesNotMatch(await (await go("/?source=blueapron&sort=title")).text(), /This week/);
assert.match(await (await go("/?sort=week")).text(), new RegExp(`This week</h3>[^]*${path}"`));
for (const [, id] of listed.matchAll(/href="\/r\/(\w+)"(?:(?!href=)[^])*?<strong>Smoke [ab] /g)) if (`/r/${id}` !== path) await go(`/r/${id}/delete`, { form: { a: "1" } });

// All recipes are under their types unless another order is chosen.
const home = await (await go("/")).text();
assert.match(home, /<option value="type" selected/);
assert.match(home, new RegExp(`<h3 class="week">[^<]+</h3>(?:(?!<h3)[^])*${path}"`));
assert.doesNotMatch(await (await go("/?sort=added")).text(), /<h3 class="week">/);
assert.doesNotMatch(await (await go("/?type=Main")).text(), /<h3 class="week">/);

// The page has static JSON-LD that parses, and the policy headers.
res = await go(`${path}?from=added`);
const html = await res.text();
const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
assert.equal(ld.recipeYield, "2 servings");
assert.equal(ld.recipeInstructions[0].text, "Boil 9 minutes.");
assert.ok(!html.includes("</script><b>"));
assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");

// Pasted text opens as a filled-in form that saves nothing by itself, and its text can't break out of the page.
res = await go("/add/text", { form: { text: `# Pasted ${tag} "><script>x</script>\n## Ingredients\n- 1 egg\n## Steps\n1. Boil 9 min.</textarea><b>` } });
assert.equal(res.status, 200);
const review = await res.text();
assert.match(review, /<form method="post" action="\/new"/);
assert.ok(review.includes(`Pasted ${tag}`) && !review.includes("<script>x") && !review.includes("</textarea><b>"));
assert.ok(!(await (await go("/")).text()).includes(`Pasted ${tag}`));
assert.match(await (await go("/add/text", { form: { text: "hello" } })).text(), /find ingredients or steps/);

// Use counting: looking after saving isn't a use, but opening it is, which puts it first of the recently used. Most Used
// only has room for a few, so it may not get there.
const uses = async () => /href="(\/r\/\w+)/.exec(await (await go("/?sort=recent")).text())?.[1] === path;
assert.equal(await uses(), false);
await go(path); await go(path);
assert.equal(await uses(), true);

// Notes: shown, handed to HomeView, searchable, and back at the size it was on.
const page$ = async (q = "") => (await go(path + q)).text();
assert.equal((await go(`${path}/notes`, { form: { notes: `Less salt ${tag}`, back: `${path}?size=half` } })).headers.get("location"), `${path}?size=half&from=noted`);
assert.equal((await go(`${path}/notes`, { form: { notes: `Less salt ${tag}`, back: "https://evil.com/" } })).headers.get("location"), `${path}?from=noted`);
assert.match(await page$(), new RegExp(`description":"My notes: Less salt ${tag}`));
assert.ok((await (await go(`/?q=salt ${tag}`)).text()).includes(path));

// Several ingredients: the best matches come first, under how many they have.
const ranked = await (await go(`/?q=${tag}, egg, unobtainium`)).text();
assert.match(ranked, new RegExp(`Has 2 of 3</h3>[^]*${path}"`));
assert.equal((await go(`/?q=${encodeURIComponent("%_'\"\\".repeat(30))}`)).status, 200);
assert.equal((await go("/?quick=1&source=blueapron")).status, 200);

// Adding a recipe again offers to update it if the website's is different, and keeps yours.
{
  const url = `https://example.com/again-${tag}`;
  const at = (eggs, step = "Boil 9 min.") => JSON.stringify({ url, blocks: [JSON.stringify({ "@type": "Recipe", name: `Again ${tag}`, recipeIngredient: [eggs], recipeInstructions: [step] })] });
  const preview = async (page) => (await go("/add/preview", { form: { page } })).text();
  assert.match(await preview(at("1 egg")), /Add Again/);
  const to = (await go("/add/page", { form: { page: at("1 egg"), pick: "0-0" } })).headers.get("location").split("?")[0];
  const same = await preview(at("1 egg"));
  assert.match(same, /You already have Again[^]*Add it again/);
  assert.doesNotMatch(same, /Update from the website/);
  assert.match(await preview(at("2 eggs")), /different from yours[^]*Keep mine[^]*Update from the website/);
  assert.equal((await go("/add/page", { form: { page: at("2 eggs"), pick: "0-0" } })).headers.get("location"), `${to}?from=again`);
  assert.match(await (await go(to)).text(), /<li><span>1 egg<\/span>/, "keeping mine changes nothing");
  assert.equal((await go("/add/page", { form: { page: at("2 eggs"), pick: "0-0", update: "1" } })).headers.get("location"), `${to}?from=refreshed`);
  const updated = await (await go(to)).text();
  assert.match(updated, /Version 2 of 2[^]*<li><span>2 eggs<\/span>[^]*Update from example\.com/);
  assert.match(await (await go(to + "?version=" + updated.match(/version=(\d+)/)[1])).text(), /<li><span>1 egg<\/span>/);
  // example.com has no such page or no recipe, so nothing may change.
  const failed = await go(`${to}/refresh`, { form: { a: "1" } });
  assert.equal(failed.status, 422);
  assert.match(await failed.text(), /Your recipe hasn’t changed/);
  assert.match(await (await go(to)).text(), /Version 2 of 2[^]*<li><span>2 eggs<\/span>/);

  // Pasting one with the same name offers to make it a new version.
  const text = `# again, ${tag}!\n## Ingredients\n- 5 eggs\n## Steps\n1. Fry & "serve".`;
  const pasted = await (await go("/add/text", { form: { text } })).text();
  assert.match(pasted, new RegExp(`You already have this recipe[^]*action="${to}/version"[^]*Make it a new version`));
  assert.ok(pasted.includes("Fry &amp; &quot;serve&quot;"));
  assert.match(await (await go(`${to}/version`, { form: { text } })).text(), /New version of Again[^]*5 eggs/);
  assert.doesNotMatch(await (await go("/add/text", { form: { text: text.replace("again", "Another") } })).text(), /You already have/);
  await go(`${to}/delete`, { form: { a: "1" } });
}

// Cooked: counted once in twelve hours, used up for its delivery, and taken back.
{
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const later = new Date(Date.parse(today) + 21 * 86400000).toISOString().slice(0, 10);
  const add = async (name, date, cycle) => {
    const sent = JSON.stringify({ pages: [dish(name)], missing: [], all: false, until: date, deliveries: [{ cycle, date, items: [dish(name).url] }] });
    const pick = [...(await (await go("/add/preview", { form: { page: sent } })).text()).matchAll(/name="pick" value="([^"]+)"/g)][0][1];
    await go("/add/page", { form: { page: sent, pick } });
    return (await (await go("/?source=blueapron&sort=title")).text()).match(new RegExp(`href="(/r/\\w+)"(?:(?!href=)[^])*?Smoke d ${name} ${tag}`))[1];
  };
  const at = await add("cook", today, `smoke-c-${tag}`);
  const show = async (p = at) => (await go(p + "?from=saved")).text();
  const put = async () => {
    const week = await (await go("/?source=blueapron")).text();
    const i = week.indexOf(`Smoke d cook ${tag}`);
    assert.ok(i > 0);
    return week.lastIndexOf('class="cooked"', i) > week.lastIndexOf('class="week"', i);
  };
  assert.equal(await put(), false);
  assert.match(await show(), /data-cook=[^]*Mark as Cooked/);
  assert.ok((await show()).includes(`data-copy="Blue Apron Smoke d cook ${tag}"`));
  assert.ok((await (await go("/?source=blueapron")).text()).includes(`data-copy="Blue Apron Smoke d cook ${tag}"`));
  assert.match(await show(path), /class="copy-name" data-copy="(?!Blue Apron)/);
  assert.equal((await go(`${at}/cooked`, { form: { seen: "1" } })).status, 204);
  await go(`${at}/cooked`, { form: { seen: "1" } });
  assert.match(await show(), /Cooked once, last/);
  assert.doesNotMatch(await show(), />Mark as Cooked</);
  assert.equal(await put(), true);
  const undone = (await go(`${at}/cooked`, { form: { undo: "1", back: at + "?size=half" } })).headers.get("location");
  assert.equal(undone, `${at}?size=half&from=uncooked`);
  assert.doesNotMatch(await (await go(undone)).text(), /data-cook|Cooked once/);
  assert.equal(await put(), false);
  await go(`${at}/cooked`, { form: { cycle: `smoke-c-${tag}` } });
  await go(`${at}/cooked`, { form: { cycle: `smoke-c-${tag}` } });
  await go(`${at}/cooked`, { form: { cycle: "not-a-delivery" } });
  assert.match(await show(), /Cooked once, last/);
  assert.equal(await put(), true);
  await go(`${at}/cooked`, { form: { cycle: `smoke-c-${tag}`, undo: "1" } });
  assert.equal(await put(), false);
  // Looking on HomeView at one that hasn't been delivered yet isn't cooking it.
  const ahead = await add("ahead", later, `smoke-a-${tag}`);
  await go(`${ahead}/cooked`, { form: { seen: "1" } });
  assert.doesNotMatch(await show(ahead), /Cooked once/);
  // One that never came from Blue Apron is counted the same way.
  await go(`${path}/cooked`, { form: { back: path } });
  assert.match(await show(path), /Cooked once/);
  await go(`${path}/cooked`, { form: { back: path, undo: "1" } });
  for (const p of [at, ahead]) await go(`${p}/delete`, { form: { a: "1" } });
}

// Step photos: added to a recipe saved without them, kept through an edit, and sent to HomeView.
{
  const words = "Fry the eggs gently in butter until the whites are set.";
  const at = (image, step = words) => JSON.stringify({ url: `https://example.com/photo-${tag}`, blocks: [JSON.stringify({ "@type": "Recipe", name: `Photo ${tag}`, recipeIngredient: ["2 eggs"], recipeInstructions: [{ "@type": "HowToStep", text: step, image }, { text: "Serve." }] })] });
  const to = (await go("/add/page", { form: { page: at(), pick: "0-0" } })).headers.get("location").split("?")[0];
  const show = async () => (await go(to + "?from=saved")).text();
  assert.doesNotMatch(await show(), /class="step"/);
  const pic = "https://example.com/step.jpg";
  const offer = await (await go("/add/preview", { form: { page: at(pic) } })).text();
  assert.match(offer, /You already have Photo[^]*Add what’s missing/);
  assert.doesNotMatch(offer, /Update from the website/);
  assert.equal((await go("/add/page", { form: { page: at(pic), pick: "0-0", photos: "1" } })).headers.get("location"), `${to}?from=photos`);
  const shown = await show();
  assert.equal(shown.match(new RegExp(pic, "g")).length, 2, "on the page and for HomeView");
  assert.doesNotMatch(shown, /Version 1 of|\(2 times\)/);
  assert.doesNotMatch(await (await go("/add/preview", { form: { page: at(pic) } })).text(), /Add what’s missing/);
  const edit = { title: `Photo ${tag}`, type: "Main", ingredients: "2 eggs", source_url: `https://example.com/photo-${tag}` };
  await go(`${to}/edit`, { form: { ...edit, steps: "Serve.\n" + words.replace("gently", "slowly") } });
  assert.match(await show(), /slowly[^]*"image":"https:\/\/example\.com\/step\.jpg"/);
  await go(`${to}/edit`, { form: { ...edit, steps: "Order a pizza." } });
  assert.doesNotMatch(await show(), /step\.jpg/);
  await go(`${to}/delete`, { form: { a: "1" } });
}

// The Cook page: a slide for each step, with timers, a checklist, and nothing for HomeView's own view.
{
  const form = { title: `Cook ${tag}`, type: "Main", ingredients: "2 eggs\n4 tbsp butter", steps: "# Fry\nMelt the butter, then fry the eggs for 3 to 4 minutes.\nServe the eggs. Wash the frying pan.", source_url: "", description: "**Quick** <i>eggs</i>:\n- Soft\n- Crisp" };
  const to = (await go("/new", { form })).headers.get("location").split("?")[0];
  const half = await (await go(`${to}?size=half`)).text();
  assert.match(half, new RegExp(`href="${to}/cook\\?size=half"`));
  assert.match(half, /<strong>Quick<\/strong> &lt;i&gt;eggs&lt;\/i&gt;:<\/p><ul><li>Soft<\/li><li>Crisp<\/li><\/ul>/);
  assert.match(half, /"description":"Quick \\u003ci>eggs\\u003c\/i>:\\n\\n• Soft\\n• Crisp"/);
  assert.match(half, /<ol class="steps">[^]*<li><ul class="jobs"><li>Serve the .*?<\/li><li>Wash the frying pan\.<\/li><\/ul>/);
  const cook = await (await go(`${to}/cook?size=half`)).text();
  assert.equal(cook.match(/<section class="slide/g).length, 3);
  assert.match(cook, /class="slide cover"[^]*popovertarget="ingredients"[^]*Start Cooking<[^]*id="first"[^]*<h2>Fry<[^]*data-seconds="180"[^>]*>3 to 4 minutes<[^]*<h2>Step 2<[^]*data-check="1 egg"/);
  assert.match(cook, /class="ingredient"/);
  assert.match(cook, /<ul class="jobs"><li>Serve the .*?<\/li><li>Wash the frying pan\.<\/li><\/ul>/);
  assert.match(cook, /data-again[^>]*hidden[^>]*>Restart</);
  assert.match(cook, /data-sound[^>]*hidden[^>]*>Turn On Sound</);
  assert.match(cook, /data-name="Fry" data-foods="\[&quot;Eggs&quot;\]"/);
  assert.match(cook, new RegExp(`href="${to}\\?size=half" aria-label="Close"[^]*id="first"[^]*href="${to}\\?size=half" aria-label="Close"`));
  assert.doesNotMatch(cook, /ld\+json|<style|style=|onclick/);
  assert.equal(cook.match(/data-finish/g).length, 1, "only on the last step");
  assert.match(cook, /data-done[^>]* hidden[^>]*>Done Cooking</);
  assert.match(cook, /id="ingredients"[^]*data-go="1"[^>]*>.*?Start Cooking</);
  await go(`${to}/cooked`, { form: { back: to } });
  const done = await (await go(`${to}/cook`)).text();
  assert.doesNotMatch(done, /data-finish/);
  assert.match(done, /data-done[^>]*>Done Cooking</, "there's still a way to finish");
  assert.doesNotMatch(done, /data-done[^>]* hidden/);
  assert.equal((await go("/r/nothere/cook")).status, 404);
  // Another recipe to cook: the shopping list's come first, at the size chosen there.
  assert.match(cook, /data-tabs[^]*data-dismiss[^]*href="\/cook" data-another[^]*id="another"[^]*class="pick"/);
  await go("/shopping/add", { form: { id: to.slice(3), size: "half" } });
  const pick = await (await go("/cook")).text();
  assert.match(pick, new RegExp(`href="${to}/cook\\?size=half"[^]*?Cook ${tag}[^]*?On your shopping list`));
  await go("/shopping/remove", { form: { id: to.slice(3) } });
  assert.match(await (await go("/cook")).text(), new RegExp(`href="${to}/cook"`));
  await go(`${to}/delete`, { form: { a: "1" } });
}

// Calories: read with the recipe, filled in for one saved without them, shown in lists, and yours to change.
{
  const source = `https://example.com/calories-${tag}`;
  const at = (nutrition) => JSON.stringify({ url: source, blocks: [JSON.stringify({ "@type": "Recipe", name: `Calories ${tag}`, recipeIngredient: ["2 eggs"], recipeInstructions: "Fry the eggs.", nutrition })] });
  const facts = { calories: "512 kcal", proteinContent: "31 g" };
  const to = (await go("/add/page", { form: { page: at(), pick: "0-0" } })).headers.get("location").split("?")[0];
  const show = async () => (await go(to + "?from=saved")).text();
  const list = async () => (await go(`/?q=${encodeURIComponent(`Calories ${tag}`)}`)).text();
  assert.doesNotMatch(await list(), /\d cal</);
  assert.match(await (await go("/add/preview", { form: { page: at(facts) } })).text(), /Add what’s missing/);
  await go("/add/page", { form: { page: at(facts), pick: "0-0", photos: "1" } });
  assert.match(await list(), /512 cal</);
  assert.match(await show(), /"proteinContent":"31 g"[^]*512 cal<[^]*data-lose-it="Calories/);
  const edit = { title: `Calories ${tag}`, type: "Main", ingredients: "2 eggs", steps: "Fry the eggs.", source_url: source, calories: "600" };
  assert.equal((await go(`${to}/edit`, { form: { ...edit, loseit: "javascript:alert(1)" } })).status, 400);
  await go(`${to}/edit`, { form: { ...edit, loseit: "Look: https://example.com/food" } });
  await go("/add/page", { form: { page: at(facts), pick: "0-0", photos: "1" } });
  assert.match(await show(), /31 g[^]*600 cal<[^]*href="https:\/\/example\.com\/food"[^>]*>Open in Lose It!/);
  // A new version doesn't claim the old one's figures, and the old one keeps them.
  await go(`${to}/edit`, { form: { ...edit, calories: "", keep: "1", loseit: "" } });
  const now = await show();
  assert.doesNotMatch(now, /\d cal<|proteinContent/);
  assert.match(await (await go(`${to}?version=${now.match(/version=(\d+)/)[1]}`)).text(), /600 cal</);
  await go(`${to}/delete`, { form: { a: "1" } });
}

// Your own photos: sent with the form, shown only to you, and deleted once nothing shows them.
{
  const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: "image/jpeg" });
  const form = (more = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ title: `Upload ${tag}`, type: "Main", ingredients: "2 cups rice", steps: "Boil the rice.\nServe.", ...more })) f.append(k, v);
    return f;
  };
  assert.equal((await go("/new", { form: form({ photo: jpeg }), signedIn: false })).status, 401);
  assert.equal((await go("/new", { form: form({ photo: jpeg }), origin: "https://evil.com" })).status, 403);
  assert.equal((await go("/new", { form: form({ photo: new Blob(["<script>"], { type: "image/jpeg" }) }) })).status, 400);
  const to = (await go("/new", { form: form({ photo: jpeg }) })).headers.get("location").split("?")[0];
  const show = async () => (await go(to + "?from=saved")).text();
  const photos = async () => [...new Set((await show()).match(/\/photo\/[0-9a-f]{32}/g) ?? [])];
  const [main] = await photos();
  assert.ok((await show()).includes(`"image":"${base}${main}"`), "HomeView gets the whole address");
  assert.match(await show(), /Boil the <b class="ingredient">rice<\/b> \(<b class="amount">2 cups<\/b>\)/);
  const flour = await (await go("/r/" + to.split("/").pop())).text();
  assert.doesNotMatch(flour, /[\u0004-\u0008\u000e\u000f]/, "no marks are left on the page");
  assert.match(await show(), /"text":"Boil the rice \(2 cups\)\."/);
  const got = await go(main);
  assert.equal(got.headers.get("content-type"), "image/jpeg");
  assert.match(got.headers.get("cache-control"), /^private, max-age/);
  assert.equal((await got.arrayBuffer()).byteLength, 7);
  assert.equal((await go(main, { signedIn: false })).status, 302);
  assert.equal((await go("/photo/none")).status, 404);
  // Not cropped, so it's the photo itself. Then one that is keeps what it was cropped from.
  assert.equal((await go("/photo/none/whole")).status, 404);
  const uncropped = await go(`${main}/whole`);
  assert.deepEqual([uncropped.headers.get("x-crop"), (await uncropped.arrayBuffer()).byteLength], ["", 7]);
  await go(`${to}/edit`, { form: form({ step_photo_0: jpeg, step_photo_0_whole: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5, 6])]), step_photo_0_crop: "[100,0,900,1000]" }) });
  const cropped = await go(`${(await photos()).find((p) => p !== main)}/whole`);
  assert.deepEqual([cropped.headers.get("x-crop"), cropped.headers.get("content-type"), (await cropped.arrayBuffer()).byteLength], ["[100,0,900,1000]", "image/jpeg", 9]);
  await go(`${to}/edit`, { form: form({ remove_step_photo_0: "on" }) });
  await go(`${to}/edit`, { form: form({ step_photo_1: jpeg }) });
  assert.equal((await photos()).length, 2, "the first is kept and the step's is added");
  await go(`${to}/edit`, { form: form({ remove_photo: "on" }) });
  assert.equal((await go(main)).status, 404, "removed photos are deleted");
  const [step] = await photos();
  // An earlier version still needs its photos.
  await go(`${to}/edit`, { form: form({ keep: "1", remove_step_photo_1: "on" }) });
  assert.equal((await photos()).length, 0);
  assert.equal((await go(step)).status, 200);
  await go(`${to}/delete`, { form: { a: "1" } });
  assert.equal((await go(step)).status, 404);
}

// A new version keeps the old one, which can be looked at and brought back.
const before = await page$();
const draftPage = await (await go(`${path}/version`, { form: { text: `# Better ${tag}\n## Ingredients\n- 3 eggs\n## Steps\n1. Preheat the oven to 400°F.` } })).text();
assert.match(draftPage, /name="keep"/);
assert.ok((await page$()).includes("Boil"), "nothing changes until it's saved");
const field = (n) => draftPage.match(new RegExp(`name="${n}"[^>]* value="([^"]*)"`))?.[1] ?? "";
assert.equal((await go(`${path}/edit`, { form: { keep: "1", title: `Better ${tag}`, type: "Main", ingredients: "3 eggs", steps: "Preheat the oven to 400°F.", source_url: field("source_url") } })).headers.get("location"), `${path}?from=versioned`);
const newer = await page$();
assert.match(newer, /Version 2 of 2[^]*Better/);
const oldId = newer.match(/version=(\d+)/)[1];
assert.match(await page$(`?version=${oldId}`), /Version 1 of 2[^]*Boil/);
assert.match(await page$("?version=999999"), /Version 2 of 2/);

// Convection is remembered, and changes what HomeView reads. Put back as it was found.
const was = /aria-pressed="true">Convection/.test(newer);
const oven = async (on) => { await go("/convection", { form: { on, id: path.slice(3), back: path } }); return page$(); };
assert.match(await oven("1"), /"text":"Preheat the oven to 375°F convection\."/);
assert.match(await oven("0"), /"text":"Preheat the oven to 400°F\."/);
assert.match(await page$(), /<button form="oven" class="switch"[^>]*>400°F<\/button>/);
assert.equal((await go("/convection", { form: { on: "1", id: path.slice(3), back: `${path}/cook?size=half` } })).headers.get("location"), `${path}/cook?size=half`);
assert.match(await (await go(`${path}/cook`)).text(), /<button form="oven" class="switch"[^>]*>375°F convection<\/button>[^]*<form id="oven"/);
await oven(was ? "1" : "0");
assert.equal((await go(`${path}/restore`, { form: { version: oldId } })).headers.get("location"), `${path}?from=restored`);
assert.match(await page$(), /Version 2 of 2[^]*Boil/);
assert.equal((await page$()).match(/<ol class="steps">[^]*?<\/ol>/)[0], before.match(/<ol class="steps">[^]*?<\/ol>/)[0]);

// Shopping list. Anything already on it is left there.
await go("/shopping/add", { form: { id: path.slice(3), size: "double", back: `${path}?size=double` } });
assert.match(await page$(), /On your shopping list/);
{
  // Two tabs, each with its count. The buttons come before the list.
  const [list, choose] = [await (await go("/shopping")).text(), await (await go("/shopping?by=choose")).text()];
  assert.match(list, /aria-label="Clear the list"[^]*aria-current="page"[^>]*>Shopping List[^]*Copy List[^]*href="shortcuts:[^]*data-item/);
  assert.doesNotMatch(list, /name="pick"/);
  assert.match(choose, /<button form="choose">Update List[^]*aria-current="page">Choose Recipes[^]*data-find[^]*data-filters[^]*name="pick"/);
  assert.doesNotMatch(choose, /data-item=/);
  for (const html of [list, choose]) {
    assert.equal(Number(html.match(/data-items="[^"]*">(\d+)/)[1]), list.match(/data-item=/g).length);
    assert.equal(Number(html.match(/data-picked="[^"]*">(\d+)/)[1]), choose.match(/name="pick"[^>]* checked/g).length);
  }
}
{
  // Choosing recipes with a size each. What was chosen before goes back at the end.
  const see = async (q) => (await (await go(`/shopping?by=${q}`)).text());
  const sizeOf = (html, id) => (html.match(new RegExp(`name="size_${id}"[^]*?</select>`))[0].match(/value="(\w*)" selected/) ?? [])[1];
  const html = await see("choose");
  const had = [...html.matchAll(/value="(\w+)" checked/g)].map((m) => m[1]);
  const [one, two] = [...html.matchAll(/name="pick" value="(\w+)"/g)].map((m) => m[1]).filter((id) => !had.includes(id));
  const pick = async (sizes) => {
    const form = new FormData();
    for (const [id, size] of Object.entries(sizes)) { form.append("pick", id); form.append(`size_${id}`, size); }
    assert.equal((await go("/shopping/choose", { form })).status, 303);
    return see("choose");
  };
  const before = Object.fromEntries(had.map((id) => [id, sizeOf(html, id)]));
  let now = await pick({ ...before, [one]: "double", [two]: "nonsense" });
  assert.deepEqual([sizeOf(now, one), sizeOf(now, two)], ["double", ""]);
  assert.match(await see("list"), /data-copy="[^"]*\n\nRecipes:\n[^"]*, 2×/);
  assert.doesNotMatch(await see("list"), /href="shortcuts:[^"]*Recipes%3A|<h2>Recipes/);
  // The size picked last is where the next recipe starts, unless it came from a recipe's own page.
  const other = [...now.matchAll(/name="pick" value="(\w+)"/g)].map((m) => m[1]).find((id) => ![...had, one, two].includes(id));
  const was = sizeOf(now, other);
  await go("/shopping/add", { form: { id: one, size: "quarter", remember: "1" } });
  await go("/shopping/add", { form: { id: one, size: "double" } });
  now = await see("choose");
  assert.deepEqual([sizeOf(now, one), sizeOf(now, two), sizeOf(now, other)], ["double", "", "quarter"]);
  await go("/shopping/add", { form: { id: one, size: was, remember: "1" } });
  now = await pick({ ...before, [one]: "half" });
  assert.equal(sizeOf(now, one), "half");
  now = await pick(before);
  assert.deepEqual([...now.matchAll(/value="(\w+)" checked/g)].map((m) => m[1]), had);
}
{
  // Grid or list, for each page. The device is new, so both start as a grid.
  const view = async (path) => (await (await go(path)).text()).match(/data-view="(\w+)"/)[1];
  assert.deepEqual([await view("/"), await view("/shopping?by=choose")], ["grid", "grid"]);
  await go("/view", { form: { page: "shopping", list: "1" } });
  assert.deepEqual([await view("/"), await view("/shopping?by=choose")], ["grid", "list"]);
  assert.equal((await go("/view", { form: { page: "constructor", list: "1" } })).status, 404);
  // The Devices page's tabs each have only their own part.
  for (const [by, has] of [["", "Signed-in devices"], ["backup", "Download everything"], ["timers", ["Try the timer sound", "Try it with the screen locked", "Try system timers"]], ["nonsense", "Signed-in devices"]]) {
    assert.deepEqual([...(await (await go(`/devices?by=${by}`)).text()).matchAll(/<h2>([^<]*)/g)].map((m) => m[1]), [has].flat());
  }
}
{
  // The Add page's tabs. The orders page's message comes with the bookmark's instructions.
  const tab = async (q) => { const html = await (await go(`/add${q}`)).text(); return [html.match(/aria-current="page">([^<]*)/)[1], html.match(/<h2>[^<]*/g).length, /id="from-bookmark"/.test(html)]; };
  assert.deepEqual(await tab(""), ["Web address", 1, true]);
  assert.deepEqual(await tab("?by=manual"), ["Manually", 2, true]);
  assert.deepEqual(await tab("?from=nothing"), ["Manually", 2, true]);
  assert.deepEqual(await tab("?by=photo"), ["Photo", 1, true]);
  assert.deepEqual(await tab("?by=bookmark"), ["Bookmark", 1, true]);
  assert.deepEqual(await tab("?from=orders"), ["Bookmark", 1, true]);
  assert.deepEqual(await tab("?by=constructor"), ["Web address", 1, true]);
}
{
  // Changing one ingredient: beside the recipe, only on the list, then in the recipe.
  const say = `Swap ${tag}`;
  const added = (await go("/new", { form: { title: say, type: "Main", ingredients: "8 corn tortillas\n1 cup salsa", steps: "Warm the corn tortillas." } })).headers.get("location").split("?")[0];
  const id = added.slice(3);
  const base = { line: "0", was: "8 corn tortillas", variant: "", how: "mark" };
  const see = async (path = added) => (await go(path)).text();
  await go("/shopping/add", { form: { id } });
  await go(`${added}/change`, { form: { ...base, now: "10 flour tortillas", list: "1" } });
  assert.match(await see("/shopping"), /Flour tortillas, 10<small>In place of Corn tortillas, 8/);
  assert.doesNotMatch(await see(), /flour tortillas/, "a change on the list stays there");
  await go(`${added}/change`, { form: { ...base, now: "6 flour tortillas", back: `${added}?size=double` } });
  let page = await see(`${added}?size=double`);
  assert.match(page, /<del>16 corn tortillas<\/del> <ins>(?:<[^>]*>)*12(?:<[^>]*>)* flour tortillas/);
  assert.match(page, /"12 flour tortillas \(in place of corn tortillas\)"/, "HomeView is told");
  assert.doesNotMatch(page, /Warm the corn/);
  assert.match(await see("/shopping"), /Flour tortillas, 10/, "the list's own change wins there");
  await go("/shopping/remove", { form: { id } });
  await go("/shopping/add", { form: { id } });
  assert.match(await see("/shopping"), /Flour tortillas, 6/, "and goes when the recipe leaves the list");
  await go(`${added}/change`, { form: { ...base, now: "6 flour tortillas", how: "undo" } });
  assert.doesNotMatch(await see(), /flour tortillas/);
  await go(`${added}/change`, { form: { ...base, now: "6 flour tortillas", how: "save" } });
  page = await see();
  assert.match(page, /Version 2 of 2[^]*6(?:<[^>]*>)* flour tortillas/);
  assert.doesNotMatch(page, /<del>|corn/);
  assert.match(await see(`${added}?version=${/version=(\d+)/.exec(page)[1]}`), /8(?:<[^>]*>)* corn tortillas/);
  assert.equal((await go(`${added}/change`, { form: { ...base, now: "1 pita" } })).status, 409);
  // A photo from the recipe's own page
  assert.match(page, /class="photo add-photo"/);
  const photo = new FormData();
  photo.append("photo", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1])]), "a.jpg");
  assert.equal((await go(`${added}/photo`, { form: photo })).status, 303);
  assert.match(await see(), /<img src="\/photo\/[0-9a-f]{32}"/);
  // Settings
  assert.match(await see(), /Copy for Lose It!/);
  const boxes = await see("/settings");
  const before = Object.fromEntries([...boxes.matchAll(/name="(\w+)" checked/g)].map((m) => [m[1], "on"]));
  await go("/settings", { form: { cook_tip: "on" } });
  assert.doesNotMatch(await see(), /Lose It!/);
  await go("/settings", { form: { ...before, saved: "1" } });
  await go(`${added}/delete`, { form: { a: "1" } });
}
{
  const notPhoto = new FormData();
  notPhoto.append("pages", new Blob(["not a photo"]), "page.jpg");
  const res = await go("/add/photo", { form: notPhoto });
  assert.equal(res.status, 422);
  assert.match(await res.text(), /isn’t a photo/);

  // Making it a new version brings the pages along, and only pictures count as pages.
  const saved = (await go("/new", { form: { title: `Pages ${tag}`, type: "Main", ingredients: "1 cup rice", steps: "Boil the rice." } })).headers.get("location").split("?")[0];
  const carried = new FormData();
  const jpeg = "data:image/jpeg;base64,/9j/4AAB";
  for (const [k, v] of [["photo", "1"], ["text", `# Pages ${tag}\n## Ingredients\n- 1 cup rice\n## Steps\n1. Boil the rice.\n2. Serve it.`], ["page", jpeg], ["page", 'data:text/html,"><script>'], ["found", '[{"page":0,"box":[0,0,500,500],"step":2}]']]) carried.append(k, v);
  const draft = await (await go(`${saved}/version`, { form: carried })).text();
  assert.ok(draft.includes(jpeg) && draft.includes("data-cuts=") && draft.includes("/pictures.js"));
  assert.ok(!draft.includes("data:text/html"));
  const version = new FormData();
  for (const [k, v] of Object.entries({ keep: "1", title: `Pages ${tag}`, type: "Main", ingredients: "1 cup rice", steps: "Boil the rice.\nServe it.", read_steps: "Boil the rice.\nServe it." })) version.append(k, v);
  for (const use of ["main", "1"]) { version.append("page_use", use); version.append("page_photo", new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1])]), "picture.jpg"); }
  await go(`${saved}/edit`, { form: version });
  assert.equal(new Set((await (await go(saved)).text()).match(/\/photo\/[0-9a-f]{32}/g)).size, 2);
  await go(`${saved}/delete`, { form: { a: "1" } });
}
assert.match(await (await go("/shopping?by=choose")).text(), new RegExp(`name="size_${path.slice(3)}"(?:(?!</select>)[^])*value="double" selected`));
await go("/shopping/remove", { form: { id: path.slice(3) } });
assert.ok(!(await (await go("/shopping?by=choose")).text()).includes(`value="${path.slice(3)}" checked`));

// The backup has everything.
const backup = await go("/backup");
assert.match(backup.headers.get("content-disposition"), /attachment; filename="recipes-\d{4}-\d\d-\d\d\.json"/);
const saved$ = await backup.json();
assert.equal(saved$.recipes.find((r) => `/r/${r.id}` === path).notes, `Less salt ${tag}`);
assert.ok(saved$.versions.some((v) => `/r/${v.recipe_id}` === path && v.data.ingredients.length));

// Sizes change what HomeView reads, and an unknown one is ignored.
const read = async (q) => JSON.parse((await (await go(path + q)).text()).match(/ld\+json">([^<]*)</)[1]);
const [whole, half, odd] = [await read(""), await read("?size=half"), await read("?size=constructor")];
assert.match(half.name, /\(½×\)$/);
assert.match((await read("?size=quarter")).name, /\(¼×\)$/);
assert.notDeepEqual(half.recipeIngredient, whole.recipeIngredient);
assert.deepEqual(half.recipeInstructions, whole.recipeInstructions);
assert.deepEqual(odd, whole);
const both = await (await go(`${path}?size=half&units=weight`)).text();
assert.match(both, /name":"[^"]*\(½×\)/);

// Search (with % taken literally), type filter, sorting.
const has = async (query) => (await (await go(`/?${query}`)).text()).includes(path);
assert.equal(await has(`q=smoke+${tag}`), true);
assert.equal(await has("q=100%25+rye"), true);
assert.equal(await has("q=1%25egg"), false);
assert.equal(await has("type=Main"), true);
assert.equal(await has("type=Dessert"), false);
for (const s of ["added", "recent", "used", "title", "nonsense", "constructor", "oldest", "week"]) assert.equal((await go(`/?sort=${s}`)).status, 200, s);

// Favorites, and the date it was added.
assert.equal(await has("favorites=1"), false);
assert.equal((await go(`${path}/favorite`, { form: { on: "1" } })).status, 303);
assert.equal(await has("favorites=1"), true);
assert.equal(await has("favorites=1&type=Dessert"), false);
const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
assert.ok((await (await go(`${path}?from=saved`)).text()).includes(`>${today}</time>`));

// Edit, then delete.
res = await go(`${path}/edit`, { form: { title: "Edited", type: "Dessert", ingredients: "a\r\nb", steps: "# Mix\r\nStir.\r\nBake 5 min.", source_url: "" } });
assert.equal(res.status, 303);
assert.equal(await has("type=Dessert&favorites=1"), true, "editing keeps the favorite");
await go(`${path}/favorite`, { form: { on: "0" } });
assert.equal(await has("favorites=1"), false);
assert.equal((await go(`${path}/edit`, { form: { title: "" } })).status, 400);
await go(`${path}/delete`, { form: { a: "1" } });
assert.equal((await go(path)).status, 404);

// Refused imports explain themselves.
for (const url of ["not a url", "http://localhost:8787/", "https://example.com/"]) {
  assert.equal((await go("/add", { form: { url } })).status, 422, url);
}

// Signing out kills the session itself, not just the cookie.
const id = /name="id" value="(\w+)"[\s\S]*/.exec((await (await go("/devices")).text()).split("(this one)")[1])[1];
await go("/devices/sign-out", { form: { id } });
assert.equal((await go("/")).status, 302);
console.log("smoke: all passed");

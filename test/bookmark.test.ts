import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { bookmark, shortcutScript } from "../src/bookmark.ts";

const SITE = "https://recipes.example";

/** Runs the real bookmark on a pretend page and returns what it asked and where it went. */
async function run(url: string, answer: boolean, ld: string[] = []) {
  const { origin, hostname, pathname } = new URL(url);
  const location = { href: url, origin, hostname, pathname };
  const asked: string[] = [];
  const document = {
    querySelectorAll: (q: string) => (q.startsWith("script") ? ld.map((textContent) => ({ textContent })) : []),
    body: { textContent: "" },
  };
  vm.runInNewContext(decodeURIComponent(bookmark(SITE).slice("javascript:".length)), {
    location, document, confirm: (q: string) => (asked.push(q), answer), alert: (q: string) => asked.push(`ALERT ${q}`),
    Blob, CompressionStream, Response, Uint8Array, btoa,
  });
  for (let i = 0; i < 50 && location.href === url && ld.length; i++) await new Promise((r) => setTimeout(r, 5));
  return { asked, to: location.href };
}

test("offers the recipe site when there's nothing to add", async () => {
  const yes = await run("https://news.example/story", true);
  assert.match(yes.asked[0], /no recipe to add[^]*Go to your recipes\?/);
  assert.equal(yes.to, `${SITE}/`);
  assert.equal((await run("https://news.example/story", false)).to, "https://news.example/story");
  assert.equal((await run("https://www.blueapron.com/orders", true)).to, `${SITE}/`);
});

test("on the recipe site itself it goes home without asking", async () => {
  assert.deepEqual(await run(`${SITE}/r/1`, false, ['{"@type":"Recipe"}']), { asked: [], to: `${SITE}/` });
});

test("on Blue Apron's other pages it opens the orders page", async () => {
  const orders = "https://www.blueapron.com/orders";
  assert.deepEqual(await run("https://www.blueapron.com/", false), { asked: [], to: orders });
  assert.deepEqual(await run("https://www.blueapron.com/", false, ['{"@type":"Recipe"}']), { asked: [], to: orders });
  assert.deepEqual(await run("https://www.blueapron.com/menu", false), { asked: [], to: orders });
  assert.ok((await run("https://www.blueapron.com/cookbook/pie", false, ['{"@type":"Recipe"}'])).to.startsWith(`${SITE}/add#z`));
  assert.equal((await run("https://notblueapron.com/", false)).asked.length, 1);
});

test("a recipe page is sent on without asking", async () => {
  const { asked, to } = await run("https://food.example/pie", false, ['{"@type":"Recipe"}']);
  assert.deepEqual(asked, []);
  assert.ok(to.startsWith(`${SITE}/add#z`));
});

test("the iPhone shortcut hands over exactly one address", async () => {
  const share = async (url: string, ld: string[] = []) => {
    const { origin, hostname, pathname } = new URL(url);
    const got: string[] = [];
    vm.runInNewContext(shortcutScript(SITE), {
      location: { href: url, origin, hostname, pathname }, completion: (u: string) => got.push(u),
      document: { querySelectorAll: (q: string) => (q.startsWith("script") ? ld.map((textContent) => ({ textContent })) : []), body: { textContent: "" } },
      Blob, CompressionStream, Response, Uint8Array, btoa,
    });
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(got.length, 1);
    return got[0];
  };
  assert.ok((await share("https://food.example/pie", ['{"@type":"Recipe"}'])).startsWith(`${SITE}/add#z`));
  assert.equal(await share("https://news.example/story"), `${SITE}/add?from=nothing`);
  assert.equal(await share("https://www.blueapron.com/"), "https://www.blueapron.com/orders");
  assert.equal(await share(`${SITE}/r/1`), `${SITE}/`);
});

test("on the orders page the shortcut works from inside the page, where the orders are", () => {
  const share = (orders: object[]) => {
    const got: string[] = [], added: string[] = [];
    const location = { href: "https://www.blueapron.com/orders", origin: "https://www.blueapron.com", hostname: "www.blueapron.com", pathname: "/orders" };
    const root = { dataset: {} as Record<string, string>, append: (s: { textContent: string }) => vm.runInContext(s.textContent, page) };
    const button = () => ({ dataset: {}, style: {}, textContent: "" });
    // Only the page's own scripts see __reactFiber, as on an iPhone.
    const cards = orders.map((upcomingOrder) => ({
      closest: () => null, prepend: (b: { textContent: string }) => added.push(b.textContent), parentElement: { before: (b: { textContent: string }) => added.push(b.textContent) },
      querySelector: () => ({ __reactFiber$x: { memoizedProps: { upcomingOrder } } }),
    }));
    const page = vm.createContext({ location, document: { documentElement: root, createElement: button, querySelectorAll: (q: string) => (q.startsWith("main") ? cards : []) } });
    vm.runInNewContext(shortcutScript(SITE), {
      location, completion: (u: string) => got.push(u),
      document: { documentElement: root, createElement: () => ({ textContent: "", remove() {} }), querySelectorAll: () => [], body: { textContent: "" } },
    });
    return { got, added };
  };
  const order = { order: { cycle_id: "c1", delivery_date: "2027-01-05", status: "open", items: [{ product_name: "Pie", id: 1 }] } };
  assert.deepEqual(share([order]), { got: [""], added: ["Add recipes from this order", "Add or update all upcoming orders"] });
  assert.deepEqual(share([]), { got: [`${SITE}/add?from=orders`], added: [] });
});

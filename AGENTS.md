# Notes for agents

Read `README.md` first: it says what the site does and why. This file is what's easy to break.

**Setting up someone's own copy?** Follow `SETUP.md`, which has a section for you.

## What it is

A recipe library for one person, on Cloudflare Workers (Hono, server-rendered JSX) with a D1 database. There's no client framework and no build step beyond Wrangler's. `public/app.js` is plain JavaScript, and pages should stay usable without it.

| Where | What |
| --- | --- |
| `src/index.tsx` | Routes, security headers, the `email` handler |
| `src/pages.tsx` | Every page's HTML |
| `src/auth.ts` | Cloudflare Access check, session cookie |
| `src/recipe.ts` | Importing schema.org recipes, and the JSON-LD that HomeView reads |
| `src/bookmark.ts` | The script that runs on other sites, for the bookmark and the iPhone shortcut |
| `src/deliveries.ts`, `src/variants.ts`, `src/swaps.ts`, `src/weeks.ts` | Blue Apron |
| `src/shopping.ts`, `src/aisles.ts` | The shopping list |
| `src/amounts.ts` | Adds each ingredient's amount to the steps, as they're shown |
| `src/split.ts` | Finds the lists of ingredients in a step, to show one on each line when tapped |
| `src/convert.ts` | The weight or volume an amount changes to when it's tapped |
| `src/butter.ts` | Salted or unsalted butter, and the salt to go with it |
| `src/changes.ts` | Your own ingredient changes, on a recipe or the shopping list |
| `src/markdown.ts` | The Markdown a description may have. The JSON-LD gets it without its marks |
| `src/settings.ts` | What the Settings page turns on and off |
| `src/uploads.ts` | Photos you add yourself |
| `src/read-photo.ts`, `public/pictures.js` | Reads a recipe from photos, with Workers AI, and cuts out the pictures on the pages |
| `public/straighten.js`, `public/edges.js` | Flattens a tilted or curved page, and finds a printed picture's edges |
| `src/times.ts`, `src/timer-names.ts`, `public/cook.js`, `public/cook.css` | The Cook page and its timers |
| `src/nutrition.ts`, `src/loseit.ts` | Calories and the rest, and the Lose It! button |
| `demo/`, `scripts/demo.ts` | The demo: the same site, run by a service worker in the visitor's browser |
| `migrations/` | The database |
| `site.json`, `scripts/site.ts`, `scripts/config.ts` | One site's own values, and how they get into the deployed config |

## Checks

Run all of these before calling a change done:

    npm run typecheck
    npm test
    npm run dev               # in another terminal
    node test/smoke.mjs       # needs the dev server

The smoke test signs in, imports, edits and deletes against the local database. Add to it when you add a route, including its lists of paths that must refuse signed-out visitors.

## Don't weaken

- **Everything after `/login` needs a session.** The middleware in `src/index.tsx` covers every route registered after it, so add routes below it.
- **Writes check the `Origin` header.** Never change anything on a GET, apart from the use count.
- **The Content-Security-Policy allows no inline scripts or styles.** Put them in `public/app.js` and `public/style.css`.
- **Recipe text comes from strangers' websites.** JSX escapes it. The only recipe text that goes through `raw()` is the JSON-LD, where `toJsonLd` escapes `<`.
- **`DEV_LOGIN` skips signing in.** It belongs only in `.dev.vars`, never in `wrangler.jsonc` or a secret.
- Files in `public/` are served to anyone, signed in or not. Put nothing private there.

## One site's values

- The code is shared, so nothing in git may name a particular site: no address, account or database id, or email. Those go in `site.json`, which git ignores, and `test/site.test.ts` fails if they turn up elsewhere. Use `example.com` in tests and docs.
- `wrangler.jsonc` is the config to edit. Its `SITE_` places are filled in to make `wrangler.site.jsonc`, which is made afresh each time.
- Deploy with `npm run deploy`, not `wrangler deploy`, which would send the unfilled config. Run other remote Wrangler commands through `npm run wrangler --`.

## The demo

- It runs `src/index.tsx` unchanged. Don't add demo cases to the site: `demo/site.ts` moves addresses, and `demo/fetch-page.ts` replaces the one module that can't work.
- It moves `href`, `src`, `action` and `data-cook`. A page address in any other attribute, or built in `public/*.js`, needs adding there.
- Put what can't work there in a `<section class="real-site">`. The demo grays it out, turns it off with `inert`, and says why.
- `demo/database.ts` has only the parts of D1 the site uses.
- Samples and their pictures must be made up or drawn for it, never copied from a recipe site.
- `node scripts/demo.ts` builds it, and `test/demo.test.ts` checks it. After a change to the worker, try it in Safari too.

## Database

- Never edit a migration that's been applied. Add a numbered one, and apply it remotely (`npm run db:migrate:remote`) before deploying code that needs it.
- Cloudflare's free plan allows 50 D1 queries per request, so don't query in a loop. Use one statement or `batch`.
- A recipe's `source_url` is its identity. Adding one that's already there updates its date and count, and must not overwrite the owner's edits.

## Amounts in steps

- A wrong amount is worse than none. When a step is unclear, `withAmounts` should leave it alone; add the case to `test/amounts.test.ts`.
- After changing it, read what it does to every saved recipe and variant, at each size. Real wording varies more than the tests do.
- Do it before `applySwaps`, which is always last.
- `withChanges` goes first, before the size, since a change is written for the recipe's original size. It finds its line by the original text, so editing the recipe drops a change that no longer fits.
- `withButter` goes next, also before the size. Only the choice is saved (`butter` in `recipes`). A stick is taken to have ¼ teaspoon of salt, and what's worked out from it always says "about". Flavored butters and nut butters aren't butter there: add lookalikes to `test/butter.test.ts`.
- A changed name goes into the steps only where it clearly means that ingredient: not "cream the butter", nor "olive oil" for olives. Add lookalikes to `test/changes.test.ts`.

## Weight and volume

- `src/convert.ts` has what a cup of each ingredient weighs. A name has to end with an entry's words, so "sugar snap peas" isn't sugar. Add lookalikes above it with a 0, and to `test/convert.test.ts`.
- Take new weights from King Arthur Baking or the USDA. Leave out what varies a lot: kosher salt weighs twice as much from one brand as another.
- An estimate always says "about". When the recipe gives both measurements, its own is used instead.
- Estimates are only for tapping. They stay out of the JSON-LD, the shopping list and what's saved.

## The Cook page

- It must fit 448 × 364 points without scrolling, for all but the longest steps. Check that against every saved recipe after changing sizes.
- HomeView's screen has rounded corners that hide what's in the page's bottom corners, so put no buttons there.
- Only scrolling the page itself makes Safari put its address bar away. That's why the page is taller than the screen on phones and HomeView, with the slides fixed in front of it.
- `jobs` in `src/recipe.ts` gives each separate job in a step a bullet, here and on the recipe page. It isn't in the JSON-LD. `public/app.js` makes the bullets circles that mark your place in the whole recipe, so filling one fills those in earlier steps too. Bullets take more room than a paragraph, so check the fit with and without the timer bar.
- Several recipes are swapped in place by `change` in `public/cook.js`, never by loading a page: a new page is silent until it's tapped, and leaves full screen. So whatever a recipe's page needs doing by script goes in `readyRecipe` in `public/app.js`, or in `change`, and nothing may hold on to one recipe's elements.
- The tabs take 2.7rem of the width, so check the fit with them too. A recipe has one tab, whatever its size, and a color (`tint-0` to `tint-5`) that shows only while there's more than one, or while you pick another. The list to pick from (`.browse`) isn't a popover, since the tabs and timers around it have to keep working.
- `src/split.ts` must never take a string of things to do for a list of ingredients. Add lookalikes to `test/split.test.ts`, and after changing it, read what it does to every saved recipe. Its pieces only mark the sentence, which stays whole, so timers and amounts are found as before.
- It has no JSON-LD, so that HomeView doesn't put its own cooking view in front of it.
- A timer is only ever the time it ends. Never count down a number: pages are paused while Safari is in the background. They all count on the clock's whole seconds, so they change together.
- A timer is named after its food (`src/timer-names.ts`), in a word or two. A general name is better than a wrong one. After changing it, read the names it gives every saved recipe.
- Sound needs a tap first, and only with the player that will ring later. When it can't play, say so with the Turn On Sound button: a timer must never be silent without a sign of it. On HomeView, Web Audio played just after a tap but not when a timer ended, so the chime is a file (`public/chime.wav`). The sound test on the Devices page tries both.
- For a range such as "8 to 10 minutes", the timer is the shorter time.

## Nutrition

- It's for one serving, and for one variant. When it isn't known whose figures they are, show none.
- New figures never replace saved ones, except when the recipe itself is updated from its website. They alone never count as a change to a recipe.

## Photos

- `uploads` rows are found by their ID in `recipes` and `versions`. If photos are ever kept anywhere else, `tidyUploads` must look there too, or it will delete them.
- Go by a file's contents, not the type the browser claims.
- `whole` and `crop` in `uploads` are only for changing a crop later. They're optional: the browser drops them when a form would pass 5 MB, and `readFile` when a row would pass 2 MB.

## Reading photos

- Models misread small fractions, and nothing in the answer shows it. Always send the enlarged parts, and never save without the form that says to check. Both were needed when this was tested on a dense, dim page.
- `npm run dev` has no AI, so try changes with `npm run dev:photos`. Use made-up pages, and compare every amount.
- The free plan allows 10,000 neurons a day for the account. A page with its parts takes about 30, and finding its pictures about 7 more.
- The model's places for pictures are only near enough, and it often picks the wrong step. Always let them be adjusted. Ask about one page at a time: shown several, it gets the places wrong.
- Straightening a page that didn't need it is worse than leaving it, so `findShape` gives null unless enough of the text agrees. After changing it, try straight pages, tilted and curved ones, and photos with no text.
- Too loose a crop is better than too tight, since the rest can't be seen to be missing. `findEdges` leaves room on a side it can't tell.
- All the photos together must fit in the 5 MB a request may have. `prepare` in `public/pictures.js` has the sizes for six pages; check them against a dense, dim page before making them smaller.

## HomeView

- It reads the JSON-LD in the HTML as sent, so don't add that with a script.
- Its user agent says iPhone. `public/app.js` recognizes it by screen size: Apple lists 1088 × 1088 pixels, taken as 544 points, under the shortest iPhone's 568. The Devices page shows what a device reports.
- Leave out `prepTime` when there's no cooking time. Blue Apron's "active" time includes cooking, so passing it on as prep counts it twice.

## The bookmark script

- It's kept as text in `src/bookmark.ts` because the bundler would add helpers that don't exist on other sites. It must work alone, with no imports.
- `fill` swaps in the words LEAVE, OFFER, STAY (once each) and ORIGIN, so don't use those words for anything else in it.
- Blue Apron's orders page has no recipe links. The script reads the page's React data (`__reactFiber…`, `upcomingOrder`) and builds each address from the name and subtitle. If they redesign the page, this breaks first.
- It must only read Blue Apron's pages. Never have it click their buttons or change an order.
- Whoever uses it has to replace their bookmark or shortcut after a change. Say so.

## The iPhone shortcut

`scripts/shortcut.ts` writes Apple's undocumented format, and mistakes in it are silent: iOS 27 drops a value it doesn't like, and the step then shows up blank. Learned by testing:

- An If step's "contains" loses its text. "Has any value" survives, but counts empty text as a value.
- Text inputs need the `WFTextTokenString` form. Plain strings and `WFTextTokenAttachment` came through empty in "Get URLs", and plain strings did in "Text". The JavaScript step does take a plain string.
- Without the last Nothing step, the iPhone may ask whether the shortcut may output the address.
- A shortcut's JavaScript appears not to see what a page's own scripts attach to its elements. On the orders page it therefore adds a `<script>` to the page.
- `completion` must be called exactly once.
- A question asked while adding the shortcut (`WFWorkflowImportQuestions`) shows Reminders' lists, but the Add Shortcut button then does nothing. That's why the list is chosen by editing Send to Reminders.
- A shortcut is named after its file, and the shopping page runs Send to Reminders by name. Safari calls a second download "… 2".

After changing it, import it on an iPhone or simulator, look at every step for blanks, and run it on a recipe page and on the orders page.

## Choosing recipes to shop for

- `public/app.js` sends only the recipe that was changed, never the whole form, so a page left open can't undo another device's picks. The whole form is for when JavaScript is off.
- The size picked last (`shopping_size` in `settings`) is only for recipes not on the list yet.

## Style

- Solid pills are only for buttons that do something. Things to pick from (filters, sizes, versions of a dish) are squarer, with an outline on the one that's on.
- A row that could wrap on a phone gets `scroller`, which makes it one line that scrolls sideways.
- Plain words in the interface, and small functions. Comments say why, not what.
- Work out sizes, units, amounts in steps, convection and swaps as a page is shown. Never save the result over the recipe.

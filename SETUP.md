# Set up your own

This puts your own private copy of the site on Cloudflare. It fits in the free plans, for one person's use. Allow about half an hour, most of it in Cloudflare's dashboard.

You can do it yourself, or ask a coding agent such as Claude Code to "set this up by following SETUP.md". Steps marked **You** need a person either way, because they involve your account, payment details or email. If you're the agent, read [For an agent](#for-an-agent) first.

To look around before setting anything up, run `npm install` and `npm run demo`.

## What you need

- A [Cloudflare account](https://dash.cloudflare.com/sign-up), free.
- [Node.js](https://nodejs.org) 24 or later, and Git.
- An address for the site. Either:
  - **Free:** `recipes.<your-subdomain>.workers.dev`, which comes with the account.
  - **Your own domain**, if it's already on Cloudflare: something like `recipes.example.com`. Forwarding Blue Apron's emails to the site needs this one.
- A payment method. Cloudflare asks for one to turn on Zero Trust, which handles signing in, even though the free plan costs nothing.

## Steps

### 1. Get the code

    git clone <this repository's address> recipes
    cd recipes
    npm install
    cp site.example.json site.json

`site.json` is where everything about your own site goes. Git ignores it, so updating the code never touches it. Keep a copy somewhere safe.

### 2. Sign in to Cloudflare (**You**)

    npx wrangler login

It opens your browser and asks you to approve it.

### 3. Choose the address

In `site.json`, set `domain`, without `https://`.

For the free address, find your subdomain in the [dashboard](https://dash.cloudflare.com) under Workers & Pages, and put `recipes.` in front of it. It has to be `recipes.`, because that's the Worker's name.

### 4. Make the database

    npx wrangler d1 create recipes

Copy the `database_id` it shows into `databaseId` in `site.json`. If it offers to change `wrangler.jsonc`, say no.

### 5. Turn on Zero Trust (**You**)

In the dashboard, open Zero Trust, choose a team name, and pick the Free plan. Then:

1. Under Settings, find the team domain, such as `something.cloudflareaccess.com`. Put it in `accessTeamDomain`.
2. Under Integrations, then Identity providers, add One-time PIN. That's what emails you a code to sign in with.

### 6. Guard the sign-in page (**You**)

In Zero Trust, open Access controls, then Applications, and create a new application. Choose Self-hosted and private, then add a public hostname:

1. Enter your address, with the path `login`. If your address isn't in the list, as a `workers.dev` one may not be, switch to custom input and type it.
2. **Only `/login` should be guarded, not the whole site.** The site checks every other page itself, and stays signed in for over a year. With the whole site guarded, you'd have to sign in again at least once a month, on HomeView too.
3. Add one policy: action Allow, including Emails, with your own address.
4. Save it, then copy its Application Audience (AUD) tag into `accessAud`.

### 7. Publish

    npm run db:migrate:remote
    npm run deploy
    npm run wrangler -- secret put OWNER_EMAIL

The last one asks for the email address from step 6. Only that address can sign in, and until it's set nobody can.

### 8. Check it

Signed out, every page should send you to `/login`, and `/login` should go to Cloudflare:

    curl -sI https://YOUR-ADDRESS/ | grep -iE "^(HTTP|location)"
    curl -sI https://YOUR-ADDRESS/login | grep -iE "^(HTTP|location)"

The first shows a 302 to `/login`. The second shows a 302 to your `cloudflareaccess.com` team domain. If the second is a 403 instead, Access isn't guarding that address: check step 6 before going on.

Then open the site and sign in with the emailed code (**You**). On HomeView, do that once.

### 9. Optional

- **iPhone share menu:** on a Mac, `npm run shortcut` and then `npm run deploy`. The Add page has a link to it, under Bookmark. This also makes Send to Reminders, for the shopping list.
- **Blue Apron's emails about changed ingredients:** see Changed ingredients in the README. It needs your own domain.

## Later

- **Update:** `git pull`, `npm install`, `npm run db:migrate:remote`, `npm run deploy`, in that order.
- **Back up:** Settings, See signed-in devices, Download all recipes.
- **Remove everything:** delete the Worker and the database in Workers & Pages, and the application in Zero Trust.

## If something's wrong

| What you see | What to check |
| --- | --- |
| "Can't sign in" | `accessTeamDomain`, `accessAud` and `OWNER_EMAIL`. Run `npm run deploy` after changing `site.json`. |
| The code never arrives | The email in the policy from step 6. Access says it sent a code even to addresses that aren't allowed. |
| "Something went wrong" | The database's tables may be missing: `npm run db:migrate:remote`. `npm run wrangler -- tail` shows the error. |
| "Server not found" with your own domain | A new address can take a few minutes, and your router may remember the failure for longer. Try with Wi-Fi off. |
| `site.json needs:` | It lists what's missing or in the wrong form. |

## For an agent

You're setting this up for someone in their own Cloudflare account. Work through the steps in order, and don't start one until the last one's check passes.

**Ask first, and let them do it:** creating accounts, plans and payment details, `wrangler login`, anything in Zero Trust, and typing emailed codes. Never ask for their password, a payment number or a code in chat. Give them one step at a time, with the exact values to enter, and wait.

**You can do:** steps 1, 3, 4, 7 and 8, once they've agreed which Cloudflare account and address to use. Say what you're about to create before creating it.

| After step | Check | Expect |
| --- | --- | --- |
| 1 | `npm run typecheck && npm test` | No errors |
| 2 | `npx wrangler whoami` | The right account. If there are several, ask which, and set `CLOUDFLARE_ACCOUNT_ID` |
| 4 | `npx wrangler d1 list` | One database called `recipes`. If there was one already, ask before using it |
| 6 | `node scripts/config.ts` | No complaint about `site.json` |
| 7 | `npm run wrangler -- secret list` | `OWNER_EMAIL` |
| 8 | Both `curl` commands | A 302 to `/login`, then a 302 to the team domain |

**Don't:**

- Use plain `wrangler deploy`. `npm run deploy` fills in `site.json` first.
- Put anyone's address, ids or email in a file git tracks. They go in `site.json`, or in the `OWNER_EMAIL` secret.
- Set `DEV_LOGIN` anywhere but `.dev.vars`, or loosen `src/auth.ts`, to get past a sign-in problem. Fix the Access settings instead.
- Edit the zone's other DNS records, or delete a Worker or database you didn't make.

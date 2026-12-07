# Gloo download counter

Counts download starts and **unique downloaders per day** for gloostudy.com, with no cookies and no stored IPs.

## How it works
- Download links point at `GET /get/<mac|mac-intel|windows>?from=<source>`. The worker answers at once with a 302 to the newest release's file (`releases/latest/download/Gloo-mac-arm64.dmg`, `Gloo-mac-x64.dmg`, `Gloo-win-x64.exe`) and counts in the background (`waitUntil`), so a slow or broken database never delays or blocks a download.
- A request counts as a **person** only if it is a GET, looks like a real browser navigation (`Sec-Fetch-Mode: navigate` or `Sec-Fetch-User: ?1`), has no known bot / crawler / link-preview / scanner / script user agent, and Cloudflare hasn't flagged it as a verified bot. Everything else (HEAD, curl, Slackbot, Googlebot, ...) still gets the redirect and is counted as a **bot**, so nothing is dropped silently.
- `from` is kept from a fixed list (`site`, `readme`, `github`, `app`, `social`, `email`, `ad`, `test`); anything else is `other`, no `from` is `direct`. `test` rows are left out of the dashboard's real numbers.
- Totals live in table `dl` (day, platform, kind, source, hits, uniq); daily visitor codes in `get_seen`, deleted after 2 days.
- Put `rel="nofollow"` on every link to `/get/` (the site's download pages do). `/robots.txt` disallows `/get/` and `/hit`, and redirects carry `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`.
- The older `/hit?p=<page>` beacon still works (old cached download pages); its numbers show on the dashboard as the "old counter".
- The worker makes a visitor code = SHA-256(secret salt, day, IP, browser). The code changes every day and can't be reversed without the secret, and it's only used to tell "new today" from "repeat today".
- Codes are deleted after 2 days by a nightly cron. Only per-day totals (`hits`, `uniq`) are kept.
- Bots and link previews are ignored.
- `GET /stats` returns the per-day totals as JSON. These are aggregate numbers only, like the public GitHub download counts.

Limits: the same person on two networks, or on two different days, counts as two. Downloads straight from the GitHub releases page aren't counted.

## Deploy (one time)
Run these from `cloudflare/dl-counter/`. The founder signs in; nobody else handles the account.
```
npx wrangler login                              # founder: approve in the browser
npx wrangler d1 create gloo-dl                  # copy the database_id into wrangler.toml
npx wrangler d1 execute gloo-dl --remote --file=schema.sql
npx wrangler secret put SALT                    # paste a long random string, e.g. from: openssl rand -hex 32
npx wrangler deploy                             # prints https://gloo-dl.<account>.workers.dev
```
Then put that URL in `COUNTER` in `tools/build-web.js`. If PR #8's CSP has merged, also add it to `connect-src` on the download pages.

## Tests
`npm run test:dl-counter` (Node 22.5+, uses `node:sqlite` as a stand-in for D1).

## Live downloads page

The worker also serves a public, self-updating page at https://gloo-dl.gloostudy.workers.dev/ (also `/dashboard`).
- Every hour the cron (`7 * * * *`) copies GitHub's public installer download counts into D1 (tables `gh` and `gh_hourly`) and deletes visitor codes older than yesterday.
- `/data` returns the GitHub copy, the hourly totals, the old counter's per-day totals (`daily`) and the `/get/` per-day totals (`get`). If the copy is missing or more than 2 h old, it fetches a new one (at most once per 5 min).
- The page loads `/dash.js` and redraws every 5 minutes. Its CSP is strict: same-origin only, no cookies, no third parties.
- After changing `schema.sql`, run `npx wrangler d1 execute gloo-dl --remote --file schema.sql` (every statement is `IF NOT EXISTS`), then `npx wrangler deploy`.
- Optional: if GitHub ever rate-limits the worker, add a read-only token with `npx wrangler secret put GH_TOKEN`.

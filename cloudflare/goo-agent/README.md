# Goo's cloud brain

A small Cloudflare Worker between the Gloo app and the Claude API. Goo uses it only for **tasks it does for you** (several
steps in your apps). Talking, answering and step-by-step guides stay on the computer with the local AI.

## What it does
- `POST /v1/turn` takes `{device, history, memory}` from the app: the request, Goo's steps so far, their results and the
  screen as text. It asks Claude for the next steps and returns `{text}`.
- The worker owns the model, the system prompt (`core/agent.js`, shared with the app) and the token budget. The app can
  only send a capped conversation, so the endpoint can't be used as a free general-purpose Claude proxy.
- Daily limits, counted in D1 with codes that change every day and can't be reversed (SHA-256 of a secret salt, the day,
  and the device id or IP): `DEVICE_DAILY` per computer, `IP_DAILY` per network, `GLOBAL_DAILY` for everyone. Over a limit
  the app falls back to the local AI and says so. Nothing else is stored: no requests, answers, screens, ids or IPs.

## Cost
Default model `claude-haiku-5-5` (from $0.10 per million input tokens, $0.50 per million output). A typical task is
3-8 turns of a few thousand tokens each, so roughly a cent or less per task. `GLOBAL_DAILY` is your hard ceiling.
Also set a monthly spend limit in the Claude Console.

## Deploy (one time, founder only)
Run from `cloudflare/goo-agent/`:
```
npx wrangler login
npx wrangler d1 create goo-agent                 # copy database_id into wrangler.toml
npx wrangler d1 execute goo-agent --remote --file=schema.sql
npx wrangler secret put ANTHROPIC_API_KEY        # paste the key here, nowhere else (never in chat or the repo)
npx wrangler secret put SALT                     # e.g. openssl rand -hex 32
npx wrangler deploy                              # prints https://goo-agent.<account>.workers.dev
```
Then put `https://goo-agent.<account>.workers.dev/v1/turn` in `"gloo": { "agentUrl": ... }` in the root `package.json`.
Until then the app uses the local AI for everything.

## Tests
`npm run test:goo-agent`

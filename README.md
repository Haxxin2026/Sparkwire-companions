# Gloo (prototype v0.9)

**Try it:** https://gloostudy.com · **Downloads:** https://gloostudy.com/download

Gloo is a small study buddy that lives at the bottom of your screen (and in a little room on your phone). It plans focus sessions with you, notices when you're stuck and gets you a hint, keeps distractions away, and keeps your task list and daily routine.

As of v0.6 the pet-care side (feeding, tricks, treasures, friendship levels, outfits) is gone: testers found it distracting. You can still pet and drag Gloo, and pick its color.

This is a working prototype of **Experiment A (phone virtual pet)** and **Experiment B (desktop study partner)** from the product brief. Both run on one shared engine. They use the same saved-profile format, which is the starting point for **Experiment C (cross-device)**.

- `docs/PLAN.md` covers the architecture, UX design, what's built vs. planned, platform limits and how to test the three ideas with real users.

---

## Run the desktop app (Mac or Windows)

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
cd sparkwire-companions
npm install        # downloads Electron (~100 MB, first time only)
npm start
```

Gloo drops onto the bottom of your screen. A Gloo icon appears in your menu bar (Mac) or system tray (Windows). That icon is the control panel: show/hide, size, sounds, quiet mode, stay-on-top, open at login and quit.

**The focus flow (like the demo video)**
1. **Click Gloo.** A card asks *"What are we working on?"* Type something like `Finish the introduction by 11 AM` and press **Make a plan**.
2. Gloo turns it into a short checklist (for example *Open research notes → Finish the introduction*) and starts a timer. A **Focus session** pill appears, and Gloo puts on glasses and sits at a tiny desk.
3. Tick steps as you go, or press **Mark done**.
   - **Honesty check (on by default):** Gloo counts how long you actually spent on each step: active and on your work app, away from the computer, or on a distracting site. If you tick a step much faster than it could take, or spent most of the time away or distracted, Gloo asks *"That was quick! What did you get done?"* Write one line to keep the full reward, or go **Not yet, back to it**. Gloo never blocks you; skipping just gives less XP.
4. If you turned on **Focus guard** (Settings), Gloo notices when you open social media (Instagram, TikTok, X, Facebook, Reddit, Snapchat, Threads and more), video and streaming (YouTube, Netflix, Hulu, Twitch, Disney+, Prime Video, Max, Peacock, Paramount+, ESPN, Crunchyroll and more), games (Steam, Roblox, Minecraft, Fortnite, Valorant, browser game sites) or messaging (Discord, WhatsApp, Telegram, Messenger, iMessage) during a session. Apps are recognized by name and by their app ID, so renamed or wrapped apps are still caught. Music (Spotify, Apple Music, YouTube Music, SoundCloud, focus-music sites) stays allowed unless you turn that off. Each group can be switched off, and you can add your own sites. It also catches one that's open *next to* your work (split screen or a second window), and keeps it slimed until you close or minimize it. On a Mac, **Settings → Check permissions** shows a checklist of what's allowed. What happens next is set by **When I drift**:
   - **Gentle nudge:** a line from that window to Gloo with **"A quick detour?"**: take a 5-minute break, or go **Back to paper**.
   - **Strict (Gloo slimes it):** Gloo shoots goo darts at the distracting window, covers it with a slime wall that eats clicks, and makes your cursor sticky over it. A card counts down, closes the distracting tab (or hides the app) and takes you back to the **exact browser tab** you were working in (Chrome, Edge, Brave, Arc, Safari; other apps reopen the work app). The card has **Close it** and **Break (2 left)**, and no End: a strict session can only be ended from your work, after a 10-second wait (or not at all, if you turn off "Let me end strict sessions early"). Quitting Gloo from the tray still works, so nobody is ever trapped.
5. **When you're stuck** (on by default): if you've been still on your work for a few minutes, keep bouncing to Google/Stack Overflow/Chegg, or a step takes much longer than planned, Gloo asks *"Stuck on 'Gather notes & formulas'?"* with **I'm fine**, **Split it** (turns the step into three smaller ones) and **Get a hint** (opens your Claude or ChatGPT with the goal, the step, how long it's taken and which page you're on, and asks for a hint instead of the answer). Turn on *Include a screenshot when I ask for help* to also copy a screenshot of your work window, ready to paste.
6. Finish the last step and you get **"Introduction done"**.
7. **Study stats:** click Gloo's Dock icon (Mac), or choose **Open Study Stats** from the menu-bar/tray icon or *See your study stats* in the Focus tab. You'll see today, the last 7 days, your streak, how much of your session time you were actually working, a week/month chart, patterns (when you study most, what you spent the most time on) and every session with its goal, steps and focus %. On the phone it's the **Stats** tab.
8. When you're not focusing, Gloo sometimes checks in: *"Still working on your paper? [Start] [Later]"*. How often (or never) is set by "How often Gloo chats" and "Gentle check-ins".

**Talking to Goo (Mac)**

Click Goo, or press **Option+Space** anywhere, and say what you want. Goo listens until you pause, then:
- **Shows you how** for "how do I…", "where is…", "show me how…": a glowing ring around each thing to click, one step
  at a time, moving on when you click it (or say "next").
- **Does it with you** for things like "open my calculus notes", "find flights to Boston next Friday" or "reply to Sam
  that I'll be late": Goo reads the screen, then clicks, types and opens things in small steps. It asks "Okay to…?"
  before anything that sends, posts, buys, deletes or closes, and before any step in Terminal or System Settings.
  Answer by voice or with the card. Say "stop" or press Esc at any time.
- **Answers out loud** for questions ("what does this paragraph mean?").
- **Plans and reminders** go to Gloo's own tools: "I'm working on my history essay" opens a plan, "remind me to drink
  water in an hour" sets a reminder.

Talking needs Microphone and Speech Recognition permission (macOS asks the first time). Clicking and typing for you needs
Accessibility, and reading the screen needs Screen Recording. Where Goo can't listen yet (Windows), clicking Goo opens
the plan card as before, and **Type to Gloo…** in the tray works everywhere. The old menu is under **Gloo's menu…** in
the tray (right-click on Goo still works too).

Guides and answers use the local AI. Multi-step tasks use Goo's cloud brain if it's set up (`cloudflare/goo-agent`,
asked once before first use), otherwise the local AI.

**Playing with Gloo**
- **Wiggle your mouse** over Gloo to pet it.
- **Drag** Gloo to pick it up and throw it.
- **Double-click** for the full panel.
- **Right-click** for Gloo's menu: Focus, Ask Gloo, Tasks, Settings, Hide for 30 min.
- **Ask Gloo** works from the menu or the panel, for example: `remind me to drink water in an hour`, `add my physics problem set to my task list`, `show me what I need to do today`, `wake me up at 7:30`.

Clicks only stop at Gloo and its menus. Everywhere else they go straight through to your apps.

**Make an app you can double-click** (optional): `npm run pack:mac` or `npm run pack:win` builds an unsigned app in `dist/`. On a Mac the first time, right-click the app → Open (it isn't code-signed yet).

## Run the phone app

The phone version is an installable web app (PWA).

```bash
npm run phone
```

It prints a link like `http://192.168.1.23:8080/mobile/index.html`. Open it on your phone while it's on the same Wi-Fi. To keep it, use **Share → Add to Home Screen** on iPhone or **⋮ → Install app** on Android.

You can also open `mobile/index.html` straight from the hosted link I sent.

**Things to try:** tap, rub or long-press Gloo. Drag to carry it and fling it. Tap the bed (nap) or the lamp. Flick the ball. Use the dock for Care, Focus, Tasks, Style and More (settings). The window shows the real time of day.

## Gloo + your own Claude or ChatGPT (no API bill)

Gloo handles reminders, timers, plans and small talk itself, with local rules, so it costs nothing to run. For open-ended questions it uses the AI the person **already pays for**:

- **Ask Claude / Ask ChatGPT.** Ask Gloo something it can't handle, like *"how do I structure this essay?"*, and it offers to hand off. It opens Claude (the Claude desktop app if it's installed, otherwise claude.ai) or chatgpt.com in the user's own account. The question is prefilled, with the current plan and today's tasks attached as context. You can set a default in **Settings → AI helpers**.
- **Talk to Gloo from Claude (desktop).** The `Gloo for Claude` extension (`desktop/gloo-for-claude.mcpb`) lets the Claude desktop app control Gloo. To install it: Claude desktop → **Settings → Extensions → Advanced settings → Install Extension…** → pick the file. Gloo's **Settings → AI helpers → How to connect** reveals the file for you.
  - Keep Gloo running, then chat with Claude normally, e.g. *"have Gloo plan my essay intro for 30 minutes"* or *"what's on my list today? tell Gloo to cheer me on."*
  - Claude can read Gloo's status and tasks, add tasks and reminders, make focus plans, start/stop timers, make Gloo talk in a speech bubble, and trigger animations.
  - It runs on the user's Claude plan. The connection is local only (127.0.0.1 with a secret token).
  - Users can turn it off, or set it to "look & talk only", in Settings.
  - Source code: `claude-extension/`. Rebuild with `npm run pack:claude`.
- **ChatGPT:** for now it's only the hand-off above. ChatGPT can't connect to apps running on someone's own computer, and its custom connectors that can *change* things need a Business/Enterprise plan. See `docs/PLAN.md`.

## Website and downloads

- `npm run build:web` builds the public site into `_site/`: landing page, phone app (`/app/`), desktop demo (`/demo/`).
- Every push to `main` deploys the site to GitHub Pages (`.github/workflows/pages.yml`).
- Changing the version in `package.json` (and pushing to `main`) builds the Mac (.dmg, Apple Silicon and Intel) and Windows (.exe) apps on GitHub's machines and attaches them to a GitHub Release named after the version (`.github/workflows/release.yml`). The landing page's download buttons always point at the newest release.
- The builds aren't code-signed yet, so testers see a one-time security prompt; the landing page explains how to get past it.

## Moving Gloo between devices

**Desktop to phone:** Settings → **Send to my phone** shows a QR code. Point the phone's camera at it and the phone version opens with your tasks, plan and recent sessions.

**Anything else:** go to **Settings → Copy companion code** on one device, then **Paste a code** on the other. The same Gloo arrives with its name, outfit, friendship level, treasures, tasks and history. Accounts with automatic sync are planned (see the plan doc).

## Project layout

```
core/            shared engine (plain JavaScript, no build step)
  goo.js         soft-body character: physics, arms, puddle & ripples, 13 expressions, outfits, colors, props, particles
  art/           Gloo's painted body, lounge pose, arm and puddle (ChatGPT-generated PNGs). goo.js bends them with the
                 physics and draws the face on top; colors are made by hue-shifting the art, so only purple is needed
  brain.js       behaviour engine: mood/energy/curiosity state machine + personality lines (local rules, no AI calls)
  interact.js    tap / rub / pick up / throw handling for mouse and touch
  cards.js       the focus flow cards (plan, edit, check-in, detour, stuck, hint, rating) and the Claude/ChatGPT hand-off
  plans.js       turns a goal into steps, splits steps, picks hints (pure functions, tested)
  coach.js       when to ask "stuck?" and how it learns from your answers (tested)
  distract.js    which apps and sites count as distractions, and split-screen visibility (tested)
  vendor/        qrcode.js (MIT) for "Send to my phone"
  focus.js       focus timer (Pomodoro + custom), history, goals
  tasks.js       tasks, reminders, wake-up & bedtime, and the "Ask Gloo" language parser
  progression.js color list (levels and unlocks were removed in v0.6)
  store.js       local save + companion codes (export/import)
  analytics.js   local-only event log for user tests (exportable)
  sound.js       synthesized sounds (no audio files)
  ui.js, ui.css  the shared panel (Focus, Tasks, Settings), speech bubble, first-run adoption
desktop/         Electron shell: transparent overlay, tray menu, notifications, focus guard, updater.js,
                 local bridge for Claude (bridge.js) and the packaged Claude extension (.mcpb)
claude-extension/ source of the "Gloo for Claude" extension (tiny MCP server, no dependencies)
mobile/          phone room app + PWA manifest + offline service worker
tools/           local server for phone testing, parser tests
docs/PLAN.md     product & engineering plan
```

`npm test` runs every check: the "Ask Gloo" language parser, which windows count as distractions (including split screen), plans and the stuck coach, and update version handling. `LIVE=1 node tools/test-updater.js` also downloads the latest release and verifies it.

Code is formatted with Prettier (`.prettierrc.json`).

## Help from AI (local, private)

When you're stuck (or you ask Gloo anything that isn't a reminder or timer), Gloo can answer in the card using an open-weight model running on your own computer through [Ollama](https://ollama.com). Nothing leaves the device: Gloo talks to Ollama on localhost, and the screenshot it sends (only when you ask, and only if "Let it see my screen" is on) stays in memory. It picks a model that can read images first (e.g. `gemma3:4b`), otherwise a text model. Gloo is told to coach, not ghostwrite: ideas, questions, next steps and explanations, not finished essays or graded answers. It also knows what you're working on from the window in front (`core/context.js`), so it won't ask about a plan for something else. Code: `desktop/ai.js`, `core/helper.js`; tests: `tools/test-ai.js`.

## Updates and signing

Gloo checks GitHub for a newer release a little after it opens and every 6 hours (Settings → Privacy → Check for updates). When there is one, it offers to update between sessions: it downloads the file for your computer, checks its size and SHA-256 against the release, then replaces itself and reopens (Mac) or runs the installer quietly (Windows). If macOS won't let it replace itself, it opens the disk image and closes itself a few seconds later so the new version can be dragged into Applications. It saves your plans and streak before it closes, and it never closes in the middle of a focus session: it waits for the session to end.

The release workflow signs and notarizes automatically once the certificate secrets are added. Step-by-step instructions: `docs/SIGNING.md`.

## Privacy

Everything is stored on the device in local storage: tasks, focus history, settings and the test log. Gloo makes no network requests of its own except asking GitHub for new versions (turn it off in Settings): no accounts, no tracking, no AI calls.

- **Feedback:** after a session Gloo asks how it went (one tap), and if you end early, what got in the way. Answers stay in your stats. **Send feedback to the Gloo team** (bottom of the stats page) opens a GitHub page with only counts filled in, no goals, titles or sites, and nothing is sent unless you submit it.
- **Quitting mid-session:** Gloo asks first, and a session cut short by quitting or closing is saved as ended early. If Gloo was closed and the timer still has time left, the session carries on when it reopens.

- **Stuck coach:** uses only how long the current step has taken, how long you've been idle (from the OS, never which keys), and whether the page in front is a search or answer site. Screenshots are taken only when you click **Get a hint** with the screenshot option on, or when Claude calls `gloo_look_at_screen` and you've turned on *Let Claude see my screen*. They go to your clipboard or to your own Claude; nothing is saved.
- **AI hand-off:** text goes to Claude or ChatGPT only when you click "Ask Claude/ChatGPT". It goes into your own account, in your browser or app.
- **Honesty check:** stores only how many seconds each step took (working / away / distracted) and the optional one-line note you write. On desktop it reads the system idle time (seconds since your last keypress or mouse move, never which keys); on phone it only checks whether the Gloo page is visible.
- **Strict mode does not control your real mouse or keyboard.** The sticky cursor is drawn by Gloo inside its own see-through window over the distracting app, and the real cursor is hidden only there. Real cursor control would need extra OS permissions, could trap people, and is what malware does, so it's deliberately left out.
- **Focus guard:** off by default. When on, it reads only the name, title and web address of the app in front during a focus session. Nothing is stored. It never reads the screen, files, camera or microphone. **Settings → Start over** erases everything.

## Known limitations (short version)

- **Reminders and alarms:**
  - Desktop: they fire while the app is running. Turn on "Open when I log in" so they keep working after restarts.
  - Phone: the web version can only remind you while the page is open (and send a notification if you allow it). Reliable alarms with the app closed need the planned native app.
- **Focus guard** uses the optional `get-windows` package, falling back to AppleScript on Mac. macOS asks for Accessibility (and possibly Screen Recording) permission the first time. Tested on Linux only so far — please try it on your Mac. Jumping back to the exact tab uses AppleScript, so macOS also asks once for Automation permission for your browser. On Windows, strict mode covers the window but can only dismiss rather than switch tabs.
- **Desktop:** Gloo uses your main display only for now. On Mac it stays out of full-screen apps. On Windows it can still sit on top of full-screen windows unless you turn off "Stay on top".
- **Not code-signed yet.** Mac and Windows will warn the first time you open a packaged build. After that, Gloo updates itself. See `docs/SIGNING.md` to remove the warning.
- **Phone blocking:** a web app can't see or block other apps. The phone version keeps the screen awake during a session and notices when you leave and come back. Real blocking needs a native iPhone app using Apple's Screen Time API.
- **Split screen on Mac:** macOS doesn't say which windows are on top of which, so Gloo only counts a distraction as visible when no other window covers it.

More detail is in `docs/PLAN.md`.

# Gloo — Product & Engineering Plan (v0.4 prototype)

*"One companion. Everywhere you go."*

## 1. The short version

- **Build one character really well first: Gloo.** Make it delightful before it's useful. Productivity features are reasons to come back, not the product.
- **One shared engine, two thin shells.**
  - **Desktop:** an Electron app with a transparent overlay.
  - **Phone:** a web app you add to your home screen.
  - Both use the same character, behaviour, timer, tasks and save format. That makes the cross-device experiment (C) almost free to prototype.
- **Everything runs locally.**
  - No server, no accounts, no AI calls in v0.1.
  - Running cost per user is $0, which matters while you're learning what people want.
- **Test the three value propositions separately** with college students (section 7). Decide using retention and voluntary interactions, not downloads.

## 2. Recommended architecture

```
┌──────────────── shells (thin, platform-specific) ────────────────┐
│ desktop/ Electron: transparent always-on-top window, click-      │
│          through, tray menu, OS notifications, launch at login   │
│ mobile/  PWA: room scene, touch input, home-screen install,      │
│          offline cache                                           │
└───────────────────────────────┬───────────────────────────────────┘
                                │ same API
┌──────────────── core/ (shared, plain JS, no build) ──────────────┐
│ Rendering & animation   goo.js        soft body, expressions,    │
│                                       outfits, props, particles  │
│ Behaviour engine        brain.js      state machine + lines      │
│ Input                   interact.js   tap/rub/grab/throw         │
│ User interface          ui.js/.css    panel, bubble, adoption    │
│ Productivity            focus.js, tasks.js (+ language parser)   │
│ Reminder scheduling     tasks.check() timestamps, survives sleep │
│ Progression             progression.js                           │
│ Local storage           store.js      versioned profile, codes   │
│ Analytics               analytics.js  local event log            │
│ ── planned ──                                                    │
│ Account & cloud sync    sync.js (profile = one JSON document)    │
│ AI conversation         chat.js (optional, opt-in, server proxy) │
│ Hardware bridge         device.js (BLE/Wi-Fi → physical Gloo)     │
└───────────────────────────────────────────────────────────────────┘
```

**Why this stack (for a 2–3 person team testing fast)**

- **Plain JavaScript + Canvas 2D, no framework and no build step.** Anyone on the team can open a file and change Gloo's behaviour or jokes in minutes. The character is drawn in code, so its animation is smooth at any size and costs nothing per new expression.
- **Electron for desktop.** It's the most reliable way today to get a transparent, frameless, click-through, always-on-top window on both Mac and Windows from one codebase. The trade-off is download size (~100 MB). Once the concept is validated, **Tauri** cuts that to ~10 MB. The core moves over unchanged, because it only talks to the shell through `window.desk` (see `desktop/preload.js`).
- **PWA for phone.** It ships today with no app-store review, installs to the home screen and works offline. If Experiment A wins, wrap the same core in **Capacitor**. That gets you App Store/Play builds, reliable local notifications, home-screen and lock-screen widgets (WidgetKit / App Widgets need small native pieces) and in-app purchases. You've already shipped Capacitor apps.
- **Sync later = one JSON document.** The whole companion is a single versioned profile (`store.js`). Cloud sync can be a document store (Supabase or Firebase) with last-write-wins per field, plus an event log for history. Until then, "companion codes" carry the profile between devices.
- **AI only where it adds magic.** Every animation, behaviour and reaction is local rules (`brain.js`). An optional "talk to Gloo" mode should go through your own server proxy with a character prompt, a strict cost cap per user and a clear off switch. Memory should stay user-visible and deletable.
- **Hardware later.** Treat the physical Gloo as another shell. It would subscribe to the same events (`petted`, `focus_start`, `remind`, `celebrate`) over BLE or Wi-Fi from the desktop or phone app.

**Adding more characters (Rattigan, Imp, Orbit, Sprout, Mochi)**

What makes a character a character is: a renderer, a set of lines, behaviour weights, wake-up and focus styles, and its own unlockables. In v0.1 these live in `goo.js`, `brain.js` (`LINES`, the weights in `choose()`) and `progression.js`.

The next refactor pulls them into `characters/<name>.js` modules, which `store.data.character` already points to. For example:
- Rattigan: dramatic morning announcement, sarcastic reactions, `invent` instead of `explore`.
- Mochi: much more `sleep`/`loaf`, a cozy bedtime routine.

The behaviour engine and UI don't change.

## 2b. AI without an API bill

The goal is for Gloo to feel like a chatbot without Sparkwire paying for AI on every message. The honest constraints:

- **A third-party app can't legally borrow someone's ChatGPT Plus or Claude Pro subscription** to generate replies inside its own UI. Subscriptions cover the official apps; API use is billed separately, and scraping logged-in sessions breaks both companies' terms.
- **So Gloo uses the person's own AI where it already lives:**

| Route | Uses the user's plan? | Status | What it gives |
|---|---|---|---|
| Built-in rules (`brain.js`, `tasks.js`, `cards.js`) | n/a, free | **Built** | Reminders, timers, plans, check-ins, personality lines |
| "Ask Claude / Ask ChatGPT" hand-off with context | Yes | **Built** | Opens Claude Desktop or claude.ai / chatgpt.com with the question, plan and tasks prefilled |
| **Gloo for Claude** desktop extension (local MCP server, `.mcpb`) | Yes (Claude Desktop) | **Built** | Claude reads Gloo's status and tasks, adds tasks, makes plans, starts timers, speaks through Gloo and triggers animations |
| ChatGPT app / connector (MCP) | Yes | Planned | ChatGPT only connects to **remote HTTPS** MCP servers. Custom connectors with *write* actions currently need Business/Enterprise/Edu. Plus/Pro developer mode is read-only. This needs a small Sparkwire relay plus account linking, and is worth it once there's demand |
| On-device model (Apple Foundation Models on Apple Intelligence Macs; Windows Copilot+ local models) | Free, private | Planned | In-character small talk inside Gloo with no cloud at all. Needs a small native helper |
| Bring-your-own API key | User pays per use | Optional later | For power users only; most students won't have a key |

- **Privacy rules for all routes:**
  - Nothing is sent unless the user clicks, or connects Claude themselves.
  - Prompts include only the plan and today's tasks.
  - Claude's write access can be switched to "look & talk only".
  - The bridge listens on 127.0.0.1 only, uses a per-launch secret token stored in a user-only file, and refuses browser-origin requests.

## 3. User experience

**Tone rules**
- Gloo is friendly, curious, playful and a little clumsy.
- It never guilt-trips. Stats drift gently toward "cozy neutral" and never toward "dying". Coming back after days away gets "You're back! I kept your seat warm."
- Productivity talk is always optional and always encouraging.

**First run:** "A little jelly found you!" → name it → Gloo drops in, greets you and explains how to interact. It takes under 20 seconds and asks for no permissions up front. Notification permission is requested only the first time you set a reminder.

**The focus flow (matches the concept video)**

Click Gloo → *"What are we working on?"* → **Make a plan**. A rule-based plan builder turns "Finish the introduction by 11 AM" into a prep step plus the goal, and adds the deadline as a reminder. Then the timer starts, with a "Focus session" pill above the active window and a checklist card with **Mark done**.

If the optional **focus guard** sees a distracting app or site, a glowing line runs from that window to Gloo with *"A quick detour? [5-min break] [Back to paper]"*. Finishing the last step gives *"Introduction complete! Take a breather?"* with a sparkle ring.

Check-in nudges (*"Still working on your paper? 👀 [Start Focus] [Later]"*) only appear when:
- the user is present and not already focusing;
- at most every 20/35/60 minutes, depending on chattiness;
- they can be turned off entirely.

**Desktop (Experiment B)**
- Gloo lives along the bottom edge of the screen.
- It wanders, loafs, does tricks, explores (and sometimes finds treasure), chases the mouse when playful, flinches when the mouse rushes at it, and naps tucked against a screen edge.
- Clicks pass through everywhere except Gloo and its menus.
- **Click** = boop. **Hover-wiggle** = pet (hearts, purr). **Drag** = carry. **Throw** = it bounces, gets dizzy and says "I meant to do that."
- **Right-click** = quick menu. **Double-click** = full panel. **Tray icon** = all the system controls.
- **Focus session:** Gloo walks to a clear spot, puts on glasses and reads at a tiny desk lamp. A small timer floats over it. It stays silent (except for a gentle note every ~10 minutes if chattiness is high) and celebrates with confetti when you finish.
- **Interruption controls:** chattiness (Never / Rarely / Sometimes / Often), Quiet mode, Hide for 30 min, size, stay-on-top. Reminders and focus-complete messages always come through, because the user asked for them.

**Phone (Experiment A)**
- Gloo's room: wallpaper, window with a real-time sky (day/evening/night), poster, treasure shelf, bed, floor lamp, rug and plant.
- **Tap** = boop. **Rub** = pet. **Long-press** = pick up, then fling.
- Tap the bed to nap and the lamp to toggle it. Flick the ball. Treats drop in, and Gloo hops over and munches them.
- Dock: Care, Focus, Tasks, Style, More.
- Decorating (wallpaper, rug, plant, poster, lamp) and outfits unlock with friendship.

**Shared panel:** Care (mood, energy, treats, play, nap, snapshot, treasure shelf) · Focus (presets, custom length, ring timer, daily and weekly goals, history) · Tasks (quick add with natural times, reminders, wake-up alarm, bedtime reminder, morning checklist) · Style (colors, hats, face, neck, room) · Settings (name, sounds, quiet, chattiness, desktop options, privacy, companion code, test log).

**Progression without manipulation**
- Friendship XP comes from petting (capped per hour so it can't be farmed), treats, play, focus minutes, finished tasks and treasure.
- 10 levels unlock outfits, colors and room items. Focus milestones unlock study headphones (1 session) and the Midnight color (5 sessions).
- No streaks, no decay into sadness, no loot boxes, no daily-login pressure.

## 4. MVP scope — what's built vs. planned

| Area | In v0.1 | Planned |
|---|---|---|
| Character | Glossy gummy soft body (translucent shading, rim light, puddle + ripples, little arms that wave/point/cheer) with squash/stretch, breathing, jiggle and blinking; eyes follow cursor/finger; 13 expressions (neutral, happy, love, sleepy, sleep, surprised, focus, dizzy, wink, excited, oops, petted, eat); 7 hats, 2 face items, 2 neck items, 6 colors; props (book, desk and lamp, food); particles (hearts, notes, Zzz, confetti, sparkles, crumbs, ! and ?) | More characters; seasonal outfits; unlockable tricks |
| Behaviour | Weighted state machine: idle, wander, loaf, sleep, trick (bounce/spin/flip/dance), explore and find treasure, chase cursor, dodge, petted, eat, study, celebrate, dizzy; mood/energy that never punishes; time-of-day greetings; "welcome back" | Per-character behaviour packs; short story moments; seasonal events |
| Interaction | Boop, pet (hover or rub), pick up, throw, treats, ball toy, tricks, nap/wake, snapshot (PNG / phone share sheet) | GIF/clip capture for sharing |
| Desktop shell | Transparent always-on-top overlay, click-through except Gloo, tray menu, size, mute, quiet, hide-for-30, stay-on-top toggle, open at login, OS notifications, single instance, out of macOS full-screen Spaces | Multi-monitor walking; sitting on top of windows; Windows full-screen detection; code signing and auto-update |
| Phone shell | Room scene, decorating, touch interactions, installable PWA, offline cache, notifications while open | Capacitor native builds, background alarms, widgets, haptics |
| Study partner | Plan-from-a-sentence cards, checklist + timer, Mark done, completion card + break, check-in nudges, honesty check (per-step time split, "what did you get done?" card), optional distraction nudge or strict goo-wall mode with exact-tab return (desktop), Pomodoro presets + custom length, daily and weekly goals, history, rewards | Ambient study sounds, shared study rooms |
| Tasks & reminders | Tasks with due times, reminders, overdue marking, wake-up alarm, bedtime reminder, morning checklist, natural-language "Ask Gloo" (14 tested phrasings) | Recurring reminders, calendar integration (opt-in), habits |
| Data | Versioned local profile, companion codes for cross-device, local analytics log + export | Accounts and cloud sync, server analytics |
| AI | Local rules + hand-off to the user's own Claude/ChatGPT + Gloo for Claude desktop extension (MCP) | ChatGPT connector via hosted relay; on-device small talk; optional BYO key |

## 5. Platform limitations to know

- **Desktop click-through.** This relies on Electron's `setIgnoreMouseEvents(…, {forward:true})`. It works on macOS and Windows. Linux varies by window manager, and Gloo falls back to watching the cursor position, which the main process sends 20×/sec.
- **Full-screen apps.**
  - macOS: the overlay isn't shown over full-screen Spaces (games, videos, Keynote).
  - Windows: there's no reliable cross-app full-screen signal in Electron. Users can turn off "Stay on top" or hide Gloo. A native helper could detect full-screen windows later.
- **Alarms.**
  - Desktop alarms only ring while the app is running (it starts at login if enabled), and the computer must be awake.
  - Phone web apps can't ring with the app closed. iOS only allows web push for installed PWAs, and only through a push server. Guaranteed wake-up alarms need the native app, and even then iOS limits alarm sounds to notification sounds unless you use special entitlements. **Don't promise guaranteed alarms** until that's built and tested.
- **Focus guard.** It uses `get-windows` (optional dependency) or AppleScript on macOS, and needs the user to grant Accessibility (and for some browsers Screen Recording / Automation) permission. Wayland Linux can't see the active window. "Back to paper" (and strict mode's countdown) jumps to the exact work tab on macOS via AppleScript for Chrome, Edge, Brave, Arc, Chromium and Safari (needs Automation permission), else re-opens the work app; on Windows it just dismisses the card for now. Anti-cheat is a speed bump, not proof: someone can still wiggle the mouse on the right tab. The goal is making honesty the easy path.
- **Claude extension.** It needs the Claude desktop app (macOS/Windows), and the Gloo app has to be running. It's tested here with a scripted MCP client against the real app, but not yet inside Claude Desktop itself.
- **Storage.** Browsers can clear local storage under storage pressure. iOS also clears data for PWAs that haven't been opened in a long time. Cloud sync (or at least a backup prompt) fixes this.
- **Code signing.** Unsigned builds trigger Gatekeeper (Mac) and SmartScreen (Windows) warnings. You need an Apple Developer ID ($99/yr) and a Windows code-signing certificate before public distribution.

## 6. Privacy stance (also shown in Settings)

- All data stays on the device. There are no accounts and no third-party SDKs, and Gloo makes no network requests of its own (it uses the system font). The only text that leaves the device is a question the user chooses to send to their own Claude or ChatGPT.
- No screen reading, camera, microphone, file access or message access. The optional focus guard reads only the front app's name, window title and web address during focus sessions, and keeps nothing. The honesty check reads system idle seconds (desktop) or page visibility (phone) and stores only per-step seconds plus the user's optional one-line note.
- Strict mode never moves the real cursor or sends keystrokes. It blocks clicks with Gloo's own overlay window, draws a sticky stand-in cursor inside the blocked area, and always offers End / Break / Back now. Taking over input would need Accessibility control permission, risks trapping users, and would undermine trust, so it's out of scope.
- Memory is limited to what you see (tasks, focus history, treasures, settings) and can be turned off or erased.
- The test log contains only interaction events (no task text). It's exported by the tester, never collected silently.

## 7. Validating the three value propositions

Run them as **separate experiments with separate audiences and messaging**. Otherwise you can't tell which promise people are responding to.

| | A — Virtual pet | B — Desktop study partner | C — Follows you everywhere |
|---|---|---|---|
| Landing headline | "Adopt a jelly that's always happy to see you." | "A tiny study buddy that lives on your screen." | "One companion. Phone, laptop — and someday, your desk." |
| Demo | Phone room: petting, feeding, decorating | 20-sec clip: Gloo at its desk during a focus session, then confetti | Same Gloo moving from phone to laptop with a code |
| Primary CTA | "Adopt Gloo" (opens PWA) | "Download for Mac/Windows" | "Join the waitlist" + try both |
| Who | Cozy-game / virtual-pet fans | College students with exams and problem sets | People who'd use both, plus robot-curious fans |

**Steps**

1. **Smoke test (week 1).**
   - Three landing pages, same design and the same small ad/post budget each.
   - Measure click-to-signup or download conversion. Add a fake-door "Pro" button to sense willingness to pay.
2. **Prototype cohorts (weeks 2–4).**
   - 15–25 MIT students per experiment.
   - Give A the phone link and B the desktop app. C gets both plus companion codes.
   - Ask testers to export the **test log** (Settings → For user tests) on day 1, day 7 and day 14. These logs cover only the testers. They don't replace real analytics; add a tool like PostHog when you scale.
3. **Measure from the logs**
   - First interaction within 60 s (`adopt` → `poke`/`pet`).
   - First-session length (`session_end.sec`).
   - Day-1, day-7 and day-30 return (`session_start` dates).
   - Voluntary interactions per session: `poke`, `pet`, `feed`, `play`, `pickup`, `throw`.
   - Productivity use: `focus_complete`, `task_add`, `task_done`.
   - Customization (`customize`), sharing (`share`), settings that reduce Gloo (`quiet`, `chatty=0`, hide).
4. **Split users into two groups.**
   - **Entertainment-led:** most events are pet, feed or play.
   - **Productivity-led:** most events are focus or task.
   - Compare their retention separately. The brief is right that downloads alone mean nothing.
5. **Interview** 5 people per cohort on day 7.
   - "When did you last interact with Gloo without needing to?"
   - "Did Gloo ever annoy you? When?"
   - "What would you pay for: more characters, outfits, or the study features?"
   - "If you uninstalled, why?"
6. **Price tests.** Show the three pricing hypotheses as fake-door options inside the app (character pack, cosmetic pack, Pro subscription) and count taps. Don't charge until retention is proven.

**What counts as a signal** (rough starting bars for a free prototype)
- ≥ 35% of testers return on day 7.
- A median of ≥ 3 voluntary interactions per session.
- For B: ≥ 2 focus sessions per active user per week.
- A sliding "quiet/hide" rate is an early warning sign of annoyance.

## 8. Next 4–6 weeks (suggested)

1. Get 5 friends using v0.1 this week. Fix what annoys them.
2. Code-sign the Mac build. Add auto-update (electron-updater) so testers stay current.
3. Pull character data into `characters/goo.js`. Prototype Rattigan as the second personality to prove the system.
4. Capacitor phone build with real local notifications and a home-screen widget (Gloo's mood plus the next task).
5. Accounts and sync (Supabase), replacing companion codes for testers who opt in.
6. Measure how many testers connect Claude or use the hand-off, and whether those testers retain better. Only then build the ChatGPT relay or on-device chat.

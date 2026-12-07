Menus that close when you click away, smoother motion, and a sturdier, lighter Gloo.

**What's new**
- Gloo moves more smoothly, and rests when nothing is happening. While you're away and no session is running, Gloo stops redrawing every frame, so it uses much less battery.
- Fixed: Gloo's panel and menu sometimes stayed open after you clicked somewhere else. They now close when you click away.
- Updating on a Mac gets smoother. From the next update after this one, Gloo installs the new version and reopens on its own, with no "drag Gloo into Applications" step. (This version still needs one manual update on newer macOS.)
- New setting: Show Gloo in the Dock (Settings › General, Mac only, off by default). With it on, Gloo has a Dock icon but can't sit over other apps' full-screen windows.
- Update messages now say "Gloo" instead of your buddy's custom name.
- Faster start and a smaller download.
- Smoother, steadier motion everywhere: menus, cards and panels no longer jump in.
- Easier to use for everyone: Gloo follows your Mac's or PC's Reduce motion setting, works with the keyboard and screen readers, and its text has stronger contrast.
- Uses less CPU and battery in the background, especially while hidden.
- Sturdier: if part of Gloo crashes, it recovers on its own and never leaves the slime wall stuck or your mouse caught. Your plans are saved safely even if the app quits suddenly.
- Fixed: "tonight at 9" and "this evening at 7" were set for the morning. Impossible times like "at 25" are no longer turned into real ones, and reminders set near a daylight-saving change ring at the right hour.
- Security hardening across the app, the Claude extension and the website.

---

Shorter first run, and a menu that closes.

**What's new**
- The walkthrough is now 5 quick steps instead of 18: meet Gloo, open the menu, start your first session. The setup before it is shorter too (the slime demo and phone screen are gone; the phone option is still in Settings).
- Fixed: Gloo's two-finger-tap menu stayed open. It now closes when you click anywhere else, switch apps, press Esc, or move away from it for a couple of seconds.
- The "Still working on…?" check-in no longer pastes your whole task sentence into the question. Long task names are shown in quotes and trimmed.

---

Gloo knows what to say next, and the AI got a lot smarter.

**What's new**
- Next line: while you write in a focus session (Google Docs, Word, Pages, Notion, Notes and more), pause for a couple of seconds and Gloo shows how your sentence could go on, as faded text right after your words. Press Tab to keep it. Press Esc, or just keep typing, and it goes away. It reads the page on your computer and uses the AI on your computer, so nothing you write leaves it. If you skip a few in a row, Gloo backs off for a while. Turn it off in Settings → Help.
- Smarter AI help: Gloo now knows the exact lines you were just typing, so "give me ideas" starts where you are instead of the top of the page. It gets instructions for the kind of work you're doing (an essay, a problem set, slides or code, reading), the text from your screen is cleaned of menus and toolbars first, and it double-checks that every idea points at something actually in your work.
- Macs with 24 GB of memory or more now get the bigger, smarter model when setting up the AI.
- Notes, TextEdit, Bear, Obsidian, Ulysses and Scrivener now count as writing.

---

A much smarter AI, honest check-offs, and setup fixes.

**What's new**
- The AI now knows what you're looking at. When you ask, Gloo reads the text in your work window (on your computer, with macOS's own text recognition) and tells the AI which app, document and tab it is, so it can answer "what's this doc about?" or give ideas about your actual work. Turn on "Read my work when I ask for help" once.
- Smarter model: Gloo now sets up a model that can also look at your screen (gemma3), a bigger one on Macs with lots of memory. If you only have a small text-only model, the answer card offers "Get a smarter AI".
- Fixed: Safari showed as not allowed after you allowed it, and allowed browsers were forgotten after a restart.
- Fixed: if Gloo's switch in Accessibility is on but it still doesn't work (an entry left from an older Gloo), Gloo now offers "Fix it" to clear it and ask again.
- Fixed: the walkthrough got stuck on "Now open Focus" if the panel had closed. It reopens the panel now, and Focus from Gloo's menu counts too.
- When Gloo can't count a step yet, the only option is to keep working on it. The "check off without credit" button is gone.
- If you had Gloo before, the walkthrough now starts on its own the first time Gloo is free (setup tour first if you never did it). You can also open it any time: right-click (two-finger tap) Gloo → How Gloo works, or the menu bar icon → How Gloo works.
- Fixed: on some Macs the downloaded Gloo file did nothing when opened. The download is now signed and checked by Apple too, and every build test-opens it before release.
- "Show me around": after setup, an 18-step guided walkthrough on your real screen. It spotlights Gloo, the menu, Tasks, Focus, Settings and the menu bar icon, and waits for you to actually do each thing: drag Gloo, two-finger tap (or right-click) for the menu, add a task, start a session, check off a step, even open YouTube to see the slime. Skip any time; replay it from Settings → General.
- Permissions, click by click: when Gloo needs a Mac permission it opens the right page in System Settings and shows a small moving picture of exactly where to click (the switch, the password box, the Allow button), stays out of your way while you do it, and notices the moment it worked.
- Opened Gloo from the download instead of Applications? It offers to move itself there in one click.
- Checking off a step now has to add up. Gloo learns how long each kind of step usually takes you and compares it with how much you actually worked on it (typing and clicking in the right kind of window, not YouTube). If it doesn't add up, Gloo asks what you did; a specific answer can tip a close call, but a made-up one can't turn 2 minutes into a finished step. Steps checked off anyway earn nothing.
- Settings is now three short sections: Blocking, Help and General. Blocking is one choice (Off, Remind me, Lock me in) plus what to block; everything else is tucked under More options.
- Gloo is all about studying now: no starter morning checklist or alarms, and blocking is on from the start. The Tasks tab shows your one thing at the top with a Start button.
- Gloo shows up over full-screen apps, so a full-screen doc has company and a full-screen YouTube video still gets slimed. On Mac this makes Gloo a menu bar app (no Dock icon). Turn it off in Focus and blocking → More options.
- No more thud every time Gloo hops.
- Update reminders. When a new version is out you get a notification, a dot in the menu bar, and a card with the steps. Updating takes about a minute and keeps your plans, streak and settings.
- A welcome tour. The first time Gloo opens, a short walkthrough explains how it works and sets everything up: the Mac permissions, how strict to be and what to block, the free AI download and your phone. Settings → Take the tour shows it again.
- AI help sets itself up. Tap **Set it up** and Gloo downloads the free AI and installs it for you, with a progress bar. No Terminal, no commands. Smaller computers (under 8 GB of memory) get a lighter model automatically. The download is checked against Ollama's published checksums before it's used.
- One Mac app for every Mac. It runs natively on Apple Silicon and Intel, so nobody can download the wrong one (that was the "application can't be opened -10661" error).
- Bug reports and feedback now go by email to support@gloostudy.com instead of a public GitHub page.
- Gloo reads what's in front of you ("Common App supplement" in Google Docs), so it never asks about an old plan while you're on something else. If your plan doesn't match, it offers a new one.
- Stuck? Tap "Give me ideas", or ask Gloo anything ("give me some ideas for my intro"). It answers right in the card, using a free AI that runs on your computer (Ollama), so nothing goes online. It can look at your screen when you ask, to be specific. It coaches you with ideas and questions, and doesn't write your essay for you.
- No AI installed yet? Gloo shows the two steps to set it up, or hands the question to Claude.
- Many more blocked during focus: Hulu, Peacock, ESPN, Sling, Fubo, Vimeo, Rumble and other streaming; Fortnite, Valorant, League, Battle.net, Xbox, GeForce NOW and browser game sites; Discord, WhatsApp, Telegram, Messenger and iMessage (new "Messaging" switch).
- Apps like X, TikTok and Netflix are now recognized by their app ID too, so they're caught even when their window title says nothing.
- Music is allowed: Spotify, Apple Music, YouTube Music, SoundCloud and focus-music sites stay open (switch it off in Settings if you want).
- Strict mode really locks you in. The slime card no longer has an End button, and a strict session can't be ended or paused from YouTube or any other distraction. From your work, ending takes a 10-second wait and shows in your stats as ended early (or turn off "Let me end strict sessions early" and the session runs until the timer ends). Hiding Gloo and loosening the focus guard settings are locked until the session is over.
- "Close it" on the slime card closes the YouTube tab for you (or hides the app) and takes you back, so you never have to go back to YouTube to close it. The countdown does the same.
- Fixed: closing a blocked tab could slime the next, allowed tab because the browser was slow to report the change. Gloo now ignores looks that started before the tab closed, checks twice before sliming again, and looks faster while the slime is up so it clears the moment you leave.
- The slime card names what you're actually working on, not an old plan step.
- Settings → Focus guard shows the last window Gloo saw and whether it was blocked, so you can check it's working.

**Downloads** (or get them at gloostudy.com/download)
- Mac (any Mac, macOS 11 or newer): Gloo-mac-universal.dmg
- Windows: Gloo-win-x64.exe

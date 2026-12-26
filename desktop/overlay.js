/* Desktop overlay: Gloo lives along the bottom of your screen. Clicks pass through everywhere except Gloo and its menus. */
(function (SW) {
  const desk = window.desk || null; // null when opened in a normal browser (demo mode)
  const cv = document.getElementById('stage'),
    ctx = cv.getContext('2d'),
    menu = document.getElementById('menu');
  const store = SW.Store,
    d = store.load();
  SW.Sound.enabled = d.settings.sound;
  if (SW.A11y) SW.A11y.apply(d.settings); // reduced motion: the computer's setting or Settings → General
  SW.Analytics.start(desk ? 'desktop' : 'desktop-demo');
  let W = 0,
    H = 0,
    DPR = 1;
  const goo = new SW.Gloo({ scale: d.settings.size || 1 });
  goo.tint = d.tint;
  goo.wear = Object.assign({}, d.wear);
  const focus = new SW.Focus(store),
    tasks = new SW.Tasks(store);
  let ball = null,
    treat = null,
    playT = 0,
    interactive = false,
    panelOpen = false,
    lastMove = 0,
    workRect = null,
    lastPoll = 0;

  const EMBED = !desk && /[?&]embed\b/.test(location.search);
  if (EMBED && !d.adopted) {
    d.adopted = true;
    d.adoptedAt = Date.now();
  }
  if (!desk) {
    document.body.classList.add('demo');
    if (EMBED) document.body.classList.add('embed');
    document.body.insertAdjacentHTML(
      'afterbegin',
      `<div class="demo-note">Desktop app preview. In the app, Gloo sits on your real desktop.</div>
      <div class="fakewin cw" id="fakeessay" style="left:4%;top:6%;width:52%;height:64%">
        <div class="cw-tabs"><span class="cw-dots"><i></i><i></i><i></i></span><span class="cw-tab on"><svg class="fav" viewBox="0 0 18 24"><path d="M2 0h10l6 6v16a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2z" fill="#4285f4"/><path d="M12 0v6h6z" fill="#a1c2fa"/><path d="M4.5 11h9M4.5 14h9M4.5 17h6" stroke="#fff" stroke-width="1.6"/></svg><span class="tt">History essay - Google Docs</span><b>&times;</b></span><span class="cw-plus">+</span></div>
        <div class="cw-bar"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg><svg viewBox="0 0 24 24" class="dim"><path d="M9 6l6 6-6 6"/></svg><svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.1-5M19 4v4h-4"/></svg><span class="cw-url"><svg viewBox="0 0 24 24"><rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/></svg>docs.google.com/document/d/1c7mK2pA/edit</span><svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg><span class="cw-av">A</span></div>
        <div class="gd-head"><svg class="gd-ico" viewBox="0 0 18 24"><path d="M2 0h10l6 6v16a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2z" fill="#4285f4"/><path d="M12 0v6h6z" fill="#a1c2fa"/><path d="M4.5 11h9M4.5 14h9M4.5 17h6" stroke="#fff" stroke-width="1.6"/></svg><div class="gd-t"><div class="gd-name">History essay <svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg></div><div class="gd-menu"><span>File</span><span>Edit</span><span>View</span><span>Insert</span><span>Format</span><span>Tools</span><span>Extensions</span><span>Help</span></div></div><svg class="gd-cmt" viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4z"/></svg><span class="gd-share"><svg viewBox="0 0 24 24"><rect x="6" y="11" width="12" height="9" rx="2"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/></svg>Share</span><span class="cw-av gd-av">A</span></div>
        <div class="gd-tools"><svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg><svg viewBox="0 0 24 24"><path d="M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/></svg><svg viewBox="0 0 24 24"><path d="M7 9V4h10v5M7 17H5v-6h14v6h-2M8 14h8v6H8z"/></svg><i></i><span>100% &#9662;</span><i></i><span>Normal text &#9662;</span><i></i><span>Times New&hellip; &#9662;</span><i></i><span class="gd-sz">&minus; <u>12</u> +</span><i></i><b>B</b><em>I</em><span class="gd-ul">U</span></div>
        <div class="gd-canvas"><div class="gd-page"><div class="gd-run"><span>CAUSES OF WORLD WAR I</span><span>1</span></div><div class="gd-title">The Causes of World War I</div><p>When Archduke Franz Ferdinand was shot in Sarajevo in June 1914, one act of violence set off a chain of alliances that pulled most of Europe into war within weeks. Yet the deeper causes had been building for years: rival empires, an arms race, and a web of promises that turned a regional crisis into a world war.<span class="gd-caret"></span></p></div></div>
      </div>
      <div class="fakewin cw yt" id="fakeyt" style="left:46%;top:31%;width:46%;height:43%;cursor:pointer">
        <div class="cw-tabs"><span class="cw-dots"><i></i><i></i><i></i></span><span class="cw-tab on"><svg class="fav" viewBox="0 0 28 20"><rect width="28" height="20" rx="5" fill="#ff0033"/><path d="M11 5.5v9l8-4.5z" fill="#fff"/></svg><span class="tt">lofi music - YouTube</span><b>&times;</b></span><span class="cw-plus">+</span></div>
        <div class="cw-bar"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg><svg viewBox="0 0 24 24" class="dim"><path d="M9 6l6 6-6 6"/></svg><svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.1-5M19 4v4h-4"/></svg><span class="cw-url"><svg viewBox="0 0 24 24"><path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/></svg>youtube.com/results?search_query=lofi+music</span><svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg><span class="cw-av">A</span></div>
        <div class="yt-head"><svg class="yt-burger" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span class="yt-logo"><svg viewBox="0 0 28 20"><rect width="28" height="20" rx="5" fill="#ff0033"/><path d="M11 5.5v9l8-4.5z" fill="#fff"/></svg>YouTube</span><span class="yt-sp"></span><svg class="yt-i" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg><svg class="yt-i" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/></svg><span class="yt-create"><b>+</b> Create</span><svg class="yt-i" viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"/></svg><span class="yt-av"></span></div>
        <div class="yt-row">
          <div class="yt-th"><svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="ytsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2150"/><stop offset="1" stop-color="#43407e"/></linearGradient><radialGradient id="ytglow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffcf8a" stop-opacity=".75"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/></radialGradient></defs><rect width="320" height="180" fill="#2a2646"/><rect x="150" y="14" width="150" height="104" rx="4" fill="#3c3355"/><rect x="156" y="20" width="138" height="92" fill="url(#ytsky)"/><circle cx="266" cy="40" r="9" fill="#ffe9b5"/><g fill="#141832"><rect x="156" y="70" width="22" height="42"/><rect x="180" y="58" width="18" height="54"/><rect x="200" y="78" width="26" height="34"/><rect x="228" y="64" width="16" height="48"/><rect x="246" y="82" width="22" height="30"/><rect x="270" y="72" width="24" height="40"/></g><g fill="#ffd27a"><rect x="161" y="76" width="3" height="3"/><rect x="169" y="84" width="3" height="3"/><rect x="185" y="64" width="3" height="3"/><rect x="190" y="74" width="3" height="3"/><rect x="185" y="92" width="3" height="3"/><rect x="206" y="86" width="3" height="3"/><rect x="216" y="94" width="3" height="3"/><rect x="233" y="70" width="3" height="3"/><rect x="233" y="88" width="3" height="3"/><rect x="252" y="90" width="3" height="3"/><rect x="276" y="80" width="3" height="3"/><rect x="284" y="94" width="3" height="3"/></g><rect x="224" y="20" width="4" height="92" fill="#3c3355"/><rect x="156" y="64" width="138" height="3" fill="#3c3355"/><circle cx="84" cy="96" r="78" fill="url(#ytglow)"/><path d="M40 128L64 66l40-6" stroke="#2b2238" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M86 52l34 6-6 26-36-8z" fill="#c9734d"/><ellipse cx="96" cy="78" rx="12" ry="3" fill="#ffe2a8"/><rect x="0" y="126" width="320" height="54" fill="#5b3a2f"/><rect x="0" y="124" width="320" height="5" fill="#7a5040"/><rect x="26" y="98" width="44" height="28" rx="3" fill="#cfd6ea"/><rect x="29" y="101" width="38" height="22" rx="1" fill="#8ea0d4"/><rect x="20" y="124" width="56" height="4" rx="2" fill="#9aa3bd"/><rect x="118" y="104" width="16" height="20" rx="3" fill="#e8dccb"/><path d="M134 108a5 5 0 0 1 0 10" stroke="#e8dccb" stroke-width="3" fill="none"/><path d="M124 100c-3-5 3-7 0-12M129 100c-3-5 3-7 0-12" stroke="#fff" stroke-opacity=".5" stroke-width="1.6" fill="none"/><rect x="290" y="96" width="18" height="28" rx="3" fill="#b9644a"/><path d="M299 96c-12-10-8-26 0-30 8 4 12 20 0 30zM299 98c-16-4-22-16-18-22 8 0 18 10 18 22zM299 98c16-4 22-16 18-22-8 0-18 10-18 22z" fill="#5f9a6a"/><g transform="translate(206 112)"><ellipse cx="22" cy="10" rx="28" ry="12" fill="#e08a3f"/><circle cx="-2" cy="6" r="10" fill="#e08a3f"/><path d="M-10 0l2-10 6 6zM2 -1l5-9 3 8z" fill="#e08a3f"/><path d="M-6 6q2 2 4 0M0 6q2 2 4 0" stroke="#5b3a2f" stroke-width="1.2" fill="none"/><path d="M48 12q14 4 6 12" stroke="#e08a3f" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M14 2q4 4 8 0M26 2q4 4 8 0" stroke="#c46f2c" stroke-width="2" fill="none"/></g><rect x="150" y="116" width="40" height="8" rx="1" fill="#6d84c9"/><rect x="152" y="108" width="34" height="8" rx="1" fill="#c96d6d"/></svg><span class="yt-live">LIVE</span></div>
          <div class="yt-info"><div class="yt-title">lofi hip hop radio &middot; beats to study and relax to</div><div class="yt-meta">8.2K watching</div><div class="yt-ch"><span class="yt-chav"></span>Night Desk Radio<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#606060"/><path d="M8 12l3 3 5-6" stroke="#fff" stroke-width="2" fill="none"/></svg></div><div class="yt-desc">Chill beats for studying, working and late nights. New mixes every week.</div><span class="yt-badge"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2.5" fill="#fff"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9" stroke="#fff" stroke-width="2" fill="none"/></svg>LIVE</span><div class="yt-hint">Start a focus session, then click here</div></div>
        </div>
      </div>`,
    );
  }

  const host = {
    platform: 'desktop',
    say: (t, ms) => SW.UI.say(t, ms),
    sound: (n) => SW.Sound.play(n),
    cursor: () => inter.cursor(),
    bounds: () => ({ left: 0, right: W }),
    giveTreat,
    toy,
    snapshot,
    download,
    openStats: desk
      ? () => {
          desk.openStats();
          SW.UI.close();
        }
      : null,
    captureWork: () =>
      desk && desk.captureWork
        ? desk
            .captureWork()
            .then((r) => {
              if (r && r.ok) return true;
              if (r && r.need) {
                SW.UI.toast('Allow Screen Recording for Gloo to include screenshots');
                desk.openPrivacy('screen');
              }
              return false;
            })
            .catch(() => false)
        : Promise.resolve(false),
    hideFor: (m) => {
      if (strictActive()) return SW.UI.toast(`${d.name} stays on screen during a strict session`);
      SW.Analytics.track('hide', { min: m });
      desk ? desk.hideFor(m) : SW.UI.toast('In the app, Gloo hides for ' + m + ' minutes.');
    },
    panelChanged(open) {
      panelOpen = open;
      if (open) {
        placePanel();
        if (desk) desk.focus(true);
      } else if (desk && document.hasFocus()) desk.blur(); // closed by a click away: another app has the keyboard now
      refreshInteractive();
    },
    reminderNote:
      'Reminders and alarms work while the app is running (it lives in your menu bar / system tray). Turn on “Open when I log in” so they keep working after restarts.',
    styleChanged() {},
    checkUpdates: () => desk && desk.checkUpdates(),
    settingsChanged(k) {
      if (k === 'size') {
        goo.setScale(d.settings.size);
        goo.ground = H - Math.round(goo.r * 0.62);
        goo.y = goo.ground - goo.r;
      }
      if (k === 'guard' || k === 'stuck' || k === 'nextLine' || k === 'aiHelp') guardSync();
      if ((k === 'nextLine' || k === 'aiHelp') && lastSeenWin) nextArm(lastSeenWin);
      if (k === 'claudeBridge' && desk) desk.bridgeAllow(d.settings.claudeBridge !== false);
      if (k === 'reduceMotion' && SW.A11y) SW.A11y.apply(d.settings);
      syncState();
    },
    event() {},
    holdStill: () => panelOpen || menu.classList.contains('on') || SW.Cards.open || (SW.Guide && SW.Guide.open),
    cardChanged() {
      refreshInteractive();
    },
    focusInput() {
      if (desk) desk.focus();
    },
    openAI(provider, prompt) {
      if (desk && desk.openAI) desk.openAI(provider, prompt);
      else
        window.open(
          provider === 'claude'
            ? 'https://claude.ai/new?q=' + encodeURIComponent(prompt)
            : 'https://chatgpt.com/?q=' + encodeURIComponent(prompt),
          '_blank',
          'noopener',
        );
    },
    // a strict session: blocking is on and the session is running (or paused from focus)
    strictActive: () => strictActive(),
    // you're on a distraction right now (or it's slimed), so ending the session from here is not allowed
    strictClose: () => strictClose(),
    onDistraction: () => (Strict.on && Strict.phase !== 'melt') || (lastKind === 'distract' && Date.now() - lastKindAt < 4000),
    backToWork() {
      if (desk && desk.backToWork) desk.backToWork();
    },
    claudeHelp() {
      SW.UI.close();
      SW.Cards.show({
        k: 'claude',
        title: 'Talk to ' + d.name + ' from Claude',
        ol: [
          'Open the Claude desktop app \u2192 Settings \u2192 Extensions.',
          'Click \u201cAdvanced settings\u201d \u2192 \u201cInstall Extension\u2026\u201d and pick gloo-for-claude.mcpb.',
          'Keep this app open, then ask Claude: \u201cHave Gloo plan my essay intro.\u201d',
        ],
        buttons: [
          { label: 'Done', go: () => SW.Cards.hide() },
          {
            label: 'Show the file',
            primary: true,
            go: () => {
              if (desk) desk.revealExtension();
              else SW.UI.toast('In the desktop app this opens the extension file');
            },
          },
        ],
      });
    },
    permission() {},
  };
  const brain = new SW.Brain(goo, store, host);
  const inter = SW.Interact(cv, goo, brain, {
    touch: false,
    pick(x, y) {
      if (ball && Math.hypot(x - ball.x, y - ball.y) < ball.r * 1.8)
        return {
          move(px, py) {
            ball.x = px;
            ball.y = Math.min(py, H - ball.r);
            ball.vx = ball.vy = 0;
            ball.held = 1;
          },
          up(vx, vy) {
            ball.held = 0;
            ball.vx = vx * 0.7;
            ball.vy = vy * 0.7;
            playT = 12;
          },
        };
      return null;
    },
    onBackground(x, y) {
      hideMenu();
      if (panelOpen) SW.UI.close();
      const yt = document.getElementById('fakeyt');
      if (yt && !Strict.on) {
        const r = yt.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) yt.onclick();
      }
      if (Strict.on && inRect(x, y)) {
        Strict.pokes.push({ x, y, t: 0 });
        goo.zing();
        goo.setExpr('oops', 1);
        SW.Sound.play('boing');
      }
    },
    onGrab() {
      refreshInteractive();
    },
    onTap() {
      clearTimeout(tapTimer);
      // voice first: a click on Goo means "I want to talk" (desktop/agent-ui.js); the old card when Goo can't take it
      tapTimer = setTimeout(() => (SW.AgentUI && !SW.Cards.spec && SW.AgentUI.tap()) || SW.Cards.tap(), 260);
    },
  });
  let tapTimer = 0;
  // what desktop/agent-ui.js needs from this page
  SW.Overlay = { goo, d, W: () => W, H: () => H, refresh: () => refreshInteractive() };

  // the window follows the work area (Dock/taskbar moves, display changes, another monitor): keep Gloo where it was
  // relative to the new edges, standing on the new ground, instead of falling or bouncing off a wall
  function resize() {
    const dpr = window.devicePixelRatio || 1,
      w = innerWidth,
      h = innerHeight;
    if (w === W && h === H && dpr === DPR) return;
    const first = !W,
      onFloor = goo.onGround && !goo.held,
      oldGround = goo.ground;
    DPR = dpr;
    cv.width = Math.round(w * DPR);
    cv.height = Math.round(h * DPR);
    if (!first && w !== W) {
      const k = (goo.x - goo.r) / Math.max(1, W - 2 * goo.r); // same place along the bottom, in proportion
      goo.x = goo.r + SW.clamp(k, 0, 1) * Math.max(0, w - 2 * goo.r);
      if (goo.walkTarget != null) goo.walkTarget = SW.clamp(goo.walkTarget * (w / W), goo.r, w - goo.r);
      if (ball) ball.x = SW.clamp(ball.x * (w / W), ball.r, w - ball.r);
      if (treat) treat.x = SW.clamp(treat.x * (w / W), 40, w - 40);
    }
    W = w;
    H = h;
    goo.ground = H - Math.round(goo.r * 0.62);
    goo.minX = 0;
    goo.maxX = W;
    goo.ceil = 0;
    if (!first) {
      const dy = goo.ground - oldGround;
      if (onFloor || goo.y + goo.r > goo.ground) {
        goo.y = goo.ground - goo.r;
        goo.vy = 0;
      }
      if (ball) ball.y = Math.min(ball.y + dy, goo.ground - ball.r);
      if (treat) treat.y = Math.min(treat.y + dy, goo.ground - 12);
      if (Strict.on && Strict.rect) slimeLayout();
    }
    if (!goo._placed) {
      goo._placed = 1;
      goo.x = W - 180;
      goo.y = -60;
    }
    if (!first) wake(false); // redraws in this same frame: resize events run just before animation frame callbacks
  }
  addEventListener('resize', resize);
  // moving to a display with another pixel density changes devicePixelRatio without a resize event
  (function watchDPR() {
    if (!window.matchMedia) return;
    const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    const on = () => {
      mq.removeEventListener('change', on);
      resize();
      watchDPR();
    };
    mq.addEventListener('change', on);
  })();
  resize();

  /* ---------- click-through management ---------- */
  function overUI(x, y) {
    if (panelOpen) {
      const r = SW.UI.panel.getBoundingClientRect();
      if (x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6) return true;
    }
    if (menu.classList.contains('on')) {
      const r = menu.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
    }
    if (document.querySelector('.sw-adopt')) return true;
    // a note that has to stay clickable while the rest of the screen isn't (the guide, when you try something outside Gloo)
    for (const el of document.querySelectorAll('.sw-hit')) {
      const r = el.getBoundingClientRect();
      if (r.width && x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4) return true;
    }
    if (SW.Cards.contains(x, y)) return true;
    if (inRect(x, y)) return true;
    return false;
  }
  function wantInteractive(x, y) {
    return (
      inter.busy() || goo.held || overUI(x, y) || goo.contains(x, y, 1.3) || (ball && Math.hypot(x - ball.x, y - ball.y) < ball.r * 1.8)
    );
  }
  let px = -1,
    py = -1;
  function refreshInteractive() {
    const on = wantInteractive(px, py);
    if (on !== interactive) {
      interactive = on;
      if (desk) desk.interactive(on);
    }
  }
  addEventListener(
    'mousemove',
    (e) => {
      px = e.clientX;
      py = e.clientY;
      lastMove = performance.now();
      refreshInteractive();
    },
    true,
  );
  let lpx = 0,
    lpy = 0;
  if (desk)
    desk.on('cursor', (p) => {
      if (p.x !== lpx || p.y !== lpy) {
        lastPoll = performance.now();
        wake(true); // Gloo's eyes follow the pointer
        lpx = p.x;
        lpy = p.y;
      }
      if (performance.now() - lastMove > 120) {
        px = p.x;
        py = p.y;
        inter.setCursor(p.x, p.y);
        refreshInteractive();
      }
    });

  /* ---------- right-click menu & double-click ---------- */
  const MENU = [
    ['plan', 'Focus'],
    ['ask', 'Ask ' + d.name],
    ['tasks', 'Tasks'],
    ['-'],
    ['settings', 'Settings'],
    ['guide', 'How Gloo works'],
    ['hide', 'Hide for 30 min'],
  ];
  function showMenu(x, y) {
    menu.innerHTML = MENU.map(([k, l]) =>
      k === '-' ? '<hr role="separator">' : `<button data-k="${k}" role="menuitem" tabindex="-1">${l}</button>`,
    ).join('');
    menu.classList.add('on');
    const r = menu.getBoundingClientRect();
    menu.style.left = SW.clamp(x, 8, W - r.width - 8) + 'px';
    menu.style.top = SW.clamp(y - r.height, 8, H - r.height - 8) + 'px';
    refreshInteractive();
    // like a real menu: Gloo takes keyboard focus, so a click anywhere else (another app) or Esc closes it
    if (desk) desk.focus(true);
    // the menu itself takes focus: arrow keys then move through the items, Esc closes it
    menuBack = document.activeElement;
    menu.focus({ preventScroll: true });
    menuAt = performance.now();
    clearInterval(menuWatch);
    menuWatch = setInterval(() => {
      if (!menu.classList.contains('on')) return clearInterval(menuWatch);
      const r = menu.getBoundingClientRect(),
        near = px >= r.left - 60 && px <= r.right + 60 && py >= r.top - 60 && py <= r.bottom + 60;
      if (near || goo.contains(px, py, 1.4)) menuAt = performance.now();
      // the pointer wandered off and stayed away: close it
      else if (performance.now() - menuAt > 2500) hideMenu();
    }, 250);
  }
  let menuAt = 0,
    menuWatch = null,
    menuBack = null;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', d.name);
  menu.tabIndex = -1;
  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('button')],
      i = items.indexOf(document.activeElement);
    let j = -1;
    if (e.key === 'ArrowDown') j = i < 0 ? 0 : (i + 1) % items.length;
    else if (e.key === 'ArrowUp') j = i < 0 ? items.length - 1 : (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = items.length - 1;
    else if (e.key === 'Tab') {
      e.preventDefault(); // focus stays in the menu until it closes
      j = i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + items.length) % items.length;
    }
    if (j < 0) return;
    e.preventDefault();
    items[j].focus();
    menuAt = performance.now();
  });
  function hideMenu() {
    if (!menu.classList.contains('on')) return;
    if (menu.contains(document.activeElement)) {
      // hand focus back to where it was (still inside Gloo's window), not to nowhere
      if (menuBack && menuBack.isConnected && menuBack !== document.body) menuBack.focus({ preventScroll: true });
      else document.activeElement.blur();
    }
    menu.classList.remove('on');
    clearInterval(menuWatch);
    refreshInteractive();
    // give the keyboard back, unless something of Gloo's still needs it (or another app already has it)
    if (desk && document.hasFocus() && !panelOpen && !(SW.Cards.el && SW.Cards.el.contains(document.activeElement))) desk.blur();
  }
  /* Clicked another app, the desktop or another Space, or switched apps: Gloo's window lost the keyboard, so the menu
     and the panel close. The overlay lets those clicks through, so this is the only sign of them (desktop/clickaway.js). */
  const clickOff = SW.clickAway.watch({
    hasFocus: () => document.hasFocus(),
    close() {
      hideMenu();
      if (panelOpen) SW.UI.close();
    },
  });
  addEventListener('blur', () => clickOff.lost());
  addEventListener('focus', () => clickOff.back());
  // clicked on Gloo's own layer, outside the menu
  addEventListener(
    'mousedown',
    (e) => {
      if (menu.classList.contains('on') && !menu.contains(e.target)) hideMenu();
    },
    true,
  );
  menu.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const k = b.dataset.k;
    hideMenu();
    if (k === 'treat') giveTreat(SW.pick(Object.keys(SW.FOODS)));
    else if (k === 'ball') toy();
    else if (k === 'trick') brain.trick();
    else if (k === 'focus') focus.start(25, 5);
    else if (k === 'nap') brain.act === 'sleep' ? brain.wakeUp() : brain.sleepNow();
    else if (k === 'hide') host.hideFor(30);
    else if (k === 'guide') host.guide();
    else if (k === 'ask') SW.Cards.askChat();
    else if (k === 'plan') SW.Cards.askPlan();
    else SW.UI.open(k);
  };
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (goo.contains(e.clientX, e.clientY, 1.3)) showMenu(e.clientX, e.clientY);
  });
  cv.addEventListener('dblclick', (e) => {
    if (goo.contains(e.clientX, e.clientY, 1.3)) {
      clearTimeout(tapTimer);
      SW.Cards.hide();
      SW.UI.toggle('focus');
    }
  });
  // Esc closes the top thing: the menu, else the panel, else a card that has a close button
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (menu.classList.contains('on')) hideMenu();
    else if (panelOpen) SW.UI.close();
    else if (SW.Cards.open) SW.Cards.escape();
  });

  function placePanel() {
    const p = SW.UI.panel,
      w = 360,
      h = Math.min(560, H - 40);
    const left = goo.x > W / 2 ? goo.x - goo.r - w - 24 : goo.x + goo.r + 24;
    p.style.left = SW.clamp(left, 12, W - w - 12) + 'px';
    p.style.top = SW.clamp(H - h - 24, 12, H) + 'px';
    p.style.transformOrigin = goo.x > W / 2 ? 'bottom right' : 'bottom left';
  }

  /* ---------- treats, ball, snapshot ---------- */
  function giveTreat(item) {
    treat = { item, x: SW.clamp(goo.x + SW.rand(-120, 120), 40, W - 40), y: Math.max(40, H - 340), vy: 0, landed: false };
    SW.Sound.play('pop');
  }
  function toy() {
    if (!ball)
      ball = { x: SW.clamp(goo.x + (goo.x > W / 2 ? -160 : 160), 40, W - 40), y: H - 300, vx: 0, vy: 0, r: 15 * goo.scale, rot: 0 };
    else {
      ball.vy = -800;
      ball.vx = SW.rand(-300, 300);
    }
    playT = 14;
    brain.play();
  }
  function snapshot() {
    const pad = 70 * goo.scale,
      x0 = goo.x - goo.r - pad,
      y0 = goo.top - pad,
      w = (goo.r + pad) * 2,
      h = goo.ground - y0 + 10;
    const c2 = document.createElement('canvas');
    c2.width = w * 2;
    c2.height = h * 2;
    const g = c2.getContext('2d');
    g.scale(2, 2);
    g.translate(-x0, -y0);
    const bg = g.createLinearGradient(0, y0, 0, y0 + h);
    bg.addColorStop(0, '#efe8ff');
    bg.addColorStop(1, '#d8c8ff');
    g.fillStyle = bg;
    g.fillRect(x0, y0, w, h);
    goo.draw(g);
    goo.drawParts(g);
    c2.toBlob((b) => {
      download(`${d.name}-moment.png`, b);
      SW.UI.toast('Saved to Downloads');
      SW.Analytics.track('share');
    });
  }
  function download(name, data) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 500);
  }

  /* ---------- shell commands (tray menu) ---------- */
  function syncState() {
    if (desk)
      desk.state({
        sound: d.settings.sound,
        quiet: d.settings.quiet,
        size: d.settings.size,
        onTop: d.settings.onTop,
        onFull: d.settings.onFull !== false,
        startup: d.settings.startup,
        name: d.name,
        focusing: focus.mode === 'focus' || (focus.mode === 'paused' && focus.prevMode === 'focus'),
        updates: d.settings.updates !== false,
        showDock: !!d.settings.showDock,
        locked: strictActive(),
      });
  }
  focus.on('change', syncState);
  if (desk)
    desk.on('cmd', (m) => {
      if (m.a === 'panel') SW.UI.open(m.tab);
      if (m.a === 'away') clickOff.lost();
      if (m.a === 'plan') {
        SW.UI.close();
        SW.Cards.askPlan();
      }
      if (m.a === 'guide') host.guide();
      if (m.a === 'type-to-goo' && SW.AgentUI) SW.AgentUI.typeUI();
      if (m.a === 'menu') showMenu(goo.x, goo.top);
      if (m.a === 'locked') SW.UI.toast(`${d.name} stays on screen during a strict session`);
      if (m.a === 'treat') giveTreat(SW.pick(Object.keys(SW.FOODS)));
      if (m.a === 'focus') focus.start(m.min || 25, 5);
      // the tray's Quit during a session: count it as ending early, then let the app close
      if (m.a === 'quitting') {
        if (Strict.on) strictRelease();
        focus.stop('quit');
        store.save(true); // now, not in 300 ms: the app quits right after this
        desk.quitNow();
      }
      /* "Update now" is ready to install (desktop/updateflow.js): save everything now, then tell the app it can close.
         The app never asks during a focus session, so this only ends one if a session started at that very moment. */
      if (m.a === 'update-quit') {
        if (focus.mode === 'focus' || focus.mode === 'paused') {
          if (Strict.on) strictRelease();
          focus.stop('update');
        }
        d.lastSeen = Date.now();
        store.save(true); // localStorage, and the crash-safe copy in gloo-state.json
        desk.updateSaved();
      }
      // Gloo is hidden, so there are no animation frames: keep the session timer and reminders going
      if (m.a === 'tick') {
        focus.tick();
        tasks.check();
      }
      // the app's safety net (main.js): the guard stopped working, so the wall comes down
      if (m.a === 'unblock' && Strict.on && Strict.phase !== 'melt') strictRelease(true);
      if (m.a === 'set') {
        d.settings[m.k] = m.v;
        store.save();
        if (m.k === 'sound') SW.Sound.enabled = m.v;
        host.settingsChanged(m.k);
        if (panelOpen && SW.UI.tab === 'settings') SW.UI.render();
      }
    });
  syncState();

  /* ---------- wiring ---------- */
  SW.UI.init({ root: document.body, platform: 'desktop', store, brain, goo, focus, tasks, host });
  SW.Cards.init({ root: document.body, platform: 'desktop', store, brain, goo, focus, tasks, host });
  SW.Cards.toastFn = (t) => SW.UI.toast(t);
  const notify = (t, b) => {
    if (desk) desk.notify(t, b);
  };
  focus.on('start', (m) => brain.focusStart(m));
  focus.on('complete', (m) => {
    brain.focusEnd(true, m, true);
    notify('Focus session complete!', `${m} minutes done — ${d.name} is celebrating. Take a ${focus.brk}-minute break.`);
  });
  focus.on('stop', () => brain.focusEnd(false));
  focus.on('breakEnd', () => {
    brain.breakEnd();
    notify('Break is over', 'Ready for another round?');
  });
  tasks.on('remind', (t) => {
    brain.remind(t);
    notify(`${d.name}: reminder`, t.text);
  });
  tasks.on('done', () => brain.taskDone());
  tasks.on('wake', () => {
    brain.wakeRoutine();
    notify(`Good morning from ${d.name}!`, 'Your morning checklist is ready.');
  });
  tasks.on('bed', () => {
    brain.bedRoutine();
    notify(`${d.name} is getting sleepy`, 'Bedtime is coming up.');
  });

  /* ---------- focus guard (optional, desktop) ---------- */
  // what counts as a distraction lives in core/distract.js (social, video and streaming, games, plus the user's own list)
  const distractOpts = () => ({
    groups: {
      social: d.settings.blockSocial !== false,
      video: d.settings.blockVideo !== false,
      games: d.settings.blockGames !== false,
      chat: d.settings.blockChat !== false,
    },
    allowMusic: d.settings.allowMusic !== false,
    extra: d.settings.distract,
  });
  const distractHit = (w) => SW.Distract.match(w, distractOpts());
  // the other windows on screen (sent every few seconds during focus), for split screen and side-by-side windows
  let visible = { at: 0, z: false, list: [] };
  if (desk) desk.on('visible-windows', (v) => (visible = { at: (v && v.at) || Date.now(), z: !!(v && v.z), list: (v && v.list) || [] }));
  const bgHit = (w) =>
    // a list taken before the last block cleared may still show the tab you just closed
    d.settings.guard && focus.mode === 'focus' && Date.now() - visible.at < 8000 && visible.at > Strict.relAt
      ? SW.Distract.background(w, visible.list, Object.assign(distractOpts(), { zOrdered: visible.z }), { w: W, h: H })
      : null;
  let lastKind = 'work',
    lastKindAt = 0;
  const SEARCH = [
    'google.com/search',
    'bing.com/search',
    'duckduckgo.com',
    'stackoverflow.com',
    'stackexchange.com',
    'chegg.com',
    'quizlet.com',
    'coursehero.com',
    'khanacademy.org',
    'wikipedia.org',
    'wolframalpha.com',
    'symbolab.com',
    'mathway.com',
    'chatgpt.com',
    'claude.ai',
    'gemini.google.com',
    'perplexity.ai',
  ];
  // the window watcher runs during focus if either the distraction guard or the stuck coach wants it
  function strictActive() {
    return (
      d.settings.lock === 'strict' &&
      !!d.settings.guard &&
      (focus.mode === 'focus' || (focus.mode === 'paused' && focus.prevMode === 'focus'))
    );
  }
  function guardSync() {
    if (desk && desk.guard)
      desk.guard(focus.mode === 'focus' && (!!d.settings.guard || d.settings.stuck !== false || d.settings.nextLine !== false));
    if (focus.mode !== 'focus') nextArm(null);
    if (desk && desk.activity) desk.activity(focus.mode === 'focus');
    if (focus.mode === 'idle') workRect = null;
    if (focus.mode !== 'focus' && Strict.on) strictRelease();
  }
  // honesty check input: seconds since last input (from the OS) + whether the front app is a distraction
  if (desk)
    desk.on('activity', (a) => {
      SW.Cards.noteIdle(a.idle, lastKind === 'work');
      const kind = a.idle > 60 ? 'away' : lastKind === 'distract' && Date.now() - lastKindAt < 5000 ? 'distract' : 'work';
      SW.Cards.sample(kind, 2, a.idle < 20); // input in the last 20 s counts as actively working
    });
  else
    setInterval(() => {
      if (focus.mode === 'focus') SW.Cards.sample(Strict.on ? 'distract' : performance.now() - lastMove > 60000 ? 'away' : 'work', 1);
    }, 1000);
  focus.on('change', guardSync);
  // for Settings: "Last window Gloo saw", so it's easy to check why something was or wasn't blocked
  let seenText = '';
  host.lastSeen = () => seenText;
  var lastSeenWin = null;
  function seeWindow(w) {
    if (w.at && w.at < Strict.closedAt) return; // this look started before Gloo closed the tab
    lastSeenWin = w;
    nextArm(w);
    const front = d.settings.guard ? distractHit(w) : '',
      bg = front ? null : bgHit(w), // e.g. YouTube open next to your doc in split screen
      hit = front || (bg && bg.name) || '',
      search = !hit && SEARCH.some((k) => (w.url || '').toLowerCase().includes(k));
    SW.Cards.noteWindow(w, front ? 'distract' : search ? 'search' : 'work');
    lastKind = hit ? 'distract' : search ? 'search' : 'work';
    lastKindAt = Date.now();
    if (hit) SW.Cards.lastDistract = hit;
    if (w.app && !/^(gloo|electron|sparkwire companions)$/i.test(w.app))
      seenText = `${w.app}${SW.Distract.hostOf(w.url) ? ' · ' + SW.Distract.hostOf(w.url) : w.title ? ' · ' + String(w.title).slice(0, 40) : ''} → ${
        hit ? 'blocked (' + hit + ')' : !d.settings.guard ? 'not checked (focus guard is off)' : 'allowed'
      }`;
    if (bg && desk) desk.markWork(); // the window in front is still your work
    if (hit) {
      Strict.hits++;
      if (focus.mode === 'focus') {
        const b = front ? w.bounds : bg.bounds;
        if (d.settings.lock === 'strict') {
          // Right after a block clears (or for a window off to the side), one look isn't enough: the browser can
          // still report the tab you just closed. A second look in a row has to agree before the slime comes back.
          const settle = !front || Date.now() - Strict.relAt < 20000;
          if (!Strict.on && settle && Strict.hits < 2) return;
          if (Strict.on && Strict.phase === 'melt') {
            Strict.on = false;
            Strict.phase = '';
            slime.style.display = 'none';
          }
          strictEngage(b, hit, !front, front ? { app: w.app, url: w.url } : { app: bg.app, url: bg.url });
          // still slimed but its card was closed (another card took its place): bring the card back
          if (Strict.on && Strict.phase === 'wall' && !SW.Cards.spec) strictWall();
        } else {
          const pt = b ? { x: SW.clamp(b.x + 40, 24, W - 24), y: SW.clamp(b.y + b.h - 40, 24, H - 24) } : { x: W * 0.4, y: H * 0.55 };
          SW.Cards.detour({ point: pt, kind: hit, bg: !front });
        }
      }
    } else {
      Strict.hits = 0;
      SW.Cards._lastDetour = 0;
      Strict.workAt = Date.now();
      workRect = w.bounds && w.bounds.w > 240 ? w.bounds : null;
      if (desk) desk.markWork();
      if (SW.Cards.spec && SW.Cards.spec.k === 'detour') SW.Cards.hide();
      if (Strict.on && Strict.phase !== 'melt') strictRelease(true);
    }
  }
  if (desk) desk.on('active-window', (w) => seeWindow(w));
  // a session that was running when Gloo closed: carry on, or count what was done
  /* ---------- updates: offered when you're not in a session; one tap downloads, installs and reopens Gloo ---------- */
  let pendingUpdate = null,
    snoozeUntil = 0,
    retry = 0;
  function showUpdate(force) {
    const u = pendingUpdate;
    clearTimeout(retry);
    if (!u || (!force && Date.now() < snoozeUntil)) return;
    // never in the middle of a session or over another card: try again in a minute
    if (focus.mode !== 'idle' || (SW.Cards.spec && !['update', 'checkin', 'tourask'].includes(SW.Cards.spec.k))) {
      if (!force || focus.mode !== 'idle') return (retry = setTimeout(() => showUpdate(), 60000));
    }
    // the first real lines of the release notes, short: no headings, no markdown, first sentence only
    const what = (u.notes || [])
      .map((n) =>
        String(n)
          .replace(/\*\*|`/g, '')
          .trim(),
      )
      .filter((n) => n && !/^(gloo\s*v?\d|what.?s new|downloads?\b)/i.test(n))
      .map((n) => {
        if (n.length <= 110) return n;
        const first = (n.match(/^.*?[.!?](\s|$)/) || [''])[0].trim();
        return first.length >= 30 && first.length <= 110 ? first : n.slice(0, 106).replace(/\s+\S*$/, '') + '…';
      })
      .slice(0, 2);
    goo.setExpr('happy', 1.5);
    SW.Cards.show({
      k: 'update',
      title: `Update ready: Gloo ${u.version}`,
      html:
        (what.length ? `<div class="up-new"><b>New</b><ul>${what.map((n) => `<li>${SW.esc(n)}</li>`).join('')}</ul></div>` : '') +
        `<ol class="up-steps"><li>Tap <b>Update now</b>.</li><li>Gloo closes for a few seconds while it installs.</li><li>It opens again by itself. Your plans, streak and settings stay.</li></ol>`,
      buttons: [
        {
          label: 'Remind me later',
          go: () => {
            snoozeUntil = Date.now() + 3 * 3600e3; // asks again in a few hours (and the menu bar keeps a dot)
            retry = setTimeout(() => showUpdate(), 3 * 3600e3 + 1000);
            SW.Cards.hide();
            SW.UI.toast('OK. You can also update from the menu bar any time.');
          },
        },
        {
          label: 'Update now',
          primary: true,
          go: () => {
            desk.updateNow();
            SW.Cards.show({
              k: 'updating',
              close: false,
              title: 'Updating',
              html: '<div class="sw-bar ai-bar"><i style="--p:0"></i></div>',
              text: 'Downloading…',
              buttons: [],
            });
          },
        },
      ],
    });
  }
  if (desk) {
    desk.on('update', (u) => {
      pendingUpdate = u;
      showUpdate(!!(u.open || u.manual)); // from the notification, the menu or "Check now": show it now
    });
    desk.on('update-progress', (p) => {
      if (SW.Cards.spec && SW.Cards.spec.k === 'updating') {
        const el = SW.Cards.el.querySelector('p');
        if (el) el.textContent = p.pct >= 100 ? 'Installing… Gloo will reopen in a moment.' : `Downloading… ${p.pct}%`;
        const bar = SW.Cards.el.querySelector('.sw-bar i');
        if (bar) bar.style.setProperty('--p', Math.min(100, p.pct || 0)); // ui.css eases it with a transform
      }
    });
    desk.on('update-status', (s) => {
      if (s.none) return SW.UI.toast(s.dev ? 'Updates only work in the installed app' : 'You have the newest Gloo');
      // the new version is installing: Gloo closes now and opens again by itself
      if (s.closing) {
        if (SW.Cards.spec && SW.Cards.spec.k === 'updating') {
          const el = SW.Cards.el.querySelector('p');
          if (el) el.textContent = 'Installing… Gloo closes for a moment and opens again by itself.';
        }
        return;
      }
      // downloaded, but a focus session is running: it waits for the end of the session, and says so
      if (s.waiting)
        return SW.Cards.show({
          k: 'update',
          bubble: true,
          title: 'Update ready',
          text: s.locked
            ? 'Gloo will close to finish updating when this strict session ends. Your plans and streak are kept.'
            : 'Gloo will close to finish updating when this focus session ends. Your plans and streak are kept.',
          buttons: [{ label: 'OK', primary: true, fit: true, go: () => SW.Cards.hide() }],
        });
      // Mac, when Gloo can't replace itself: the disk image is open; Gloo closes so it can be replaced
      if (s.opened)
        return SW.Cards.show({
          k: 'update',
          bubble: true,
          close: false,
          title: 'Almost done',
          text:
            'Gloo will close in a few seconds so you can drag the new version into Applications. Your plans and streak are kept. ' +
            'In the window that opened, drag Gloo onto Applications, choose Replace, then open Gloo again.',
          buttons: [],
        });
      SW.Cards.show({
        k: 'update',
        bubble: true,
        title: s.check ? 'Couldn’t check for updates' : 'The update didn’t finish',
        text: s.err || 'Something went wrong.',
        buttons: [
          { label: 'Close', go: () => SW.Cards.hide() },
          {
            label: 'Get it from the website',
            primary: true,
            go: () => {
              desk.openRelease();
              SW.Cards.hide();
            },
          },
        ],
      });
    });
    focus.on('change', () => setTimeout(() => showUpdate(), 4000));
  }
  const recovered = focus.recover(); // right away, before anything can start a new session
  setTimeout(() => {
    const r = recovered;
    if (!r) return;
    SW.Analytics.track('session_recovered', r);
    if (r.kind === 'resumed')
      SW.Cards.show({
        k: 'recovered',
        bubble: true,
        title: 'Your session is still on',
        text: `${r.leftMin} minute${r.leftMin === 1 ? '' : 's'} left.${r.awayMin >= 1 ? ` ${d.name} was closed for ${r.awayMin} minute${r.awayMin === 1 ? '' : 's'}.` : ''}`,
        buttons: [
          {
            label: 'End it',
            go: () => {
              focus.stop('closed');
              SW.Cards.hide();
            },
          },
          { label: 'Keep going', primary: true, go: () => (SW.Cards.plan ? SW.Cards.showPlan() : SW.Cards.hide()) },
        ],
      });
    else if (r.kind === 'ended')
      SW.Cards.show({
        k: 'recovered',
        bubble: true,
        title: 'Your last session ended early',
        text:
          r.mins >= 1
            ? `${d.name} was closed before the timer finished. ${r.mins} minute${r.mins === 1 ? '' : 's'} counted.`
            : `${d.name} was closed before the timer finished.`,
        buttons: [{ label: 'Start again', primary: true, fit: true, go: () => SW.Cards.askPlan() }],
        ttl: 30000,
      });
  }, 1200);
  // if macOS hasn't given permission yet, say so once per session instead of failing silently
  /* ---------- guided permission setup (macOS): a checklist that fills in as you allow things ---------- */
  let permPoll = null;
  async function permSetup(after) {
    if (!desk || !desk.permStatus || desk.platform !== 'darwin') return after && after();
    const st = await desk.permStatus();
    if (st.ok && !SW.Cards.spec) return after && after();
    const render = (st) => {
      const items = st.items.map((i) => ({
        t:
          i.id === 'accessibility'
            ? 'See which window is in front'
            : `${i.label}: see which tab is open${!i.ok && !i.running ? ' (open it first)' : ''}`,
        done: i.ok,
      }));
      SW.Cards.show({
        k: 'perms',
        title: st.ok ? 'All set' : 'Let Gloo see what’s in front',
        text: st.ok
          ? 'Gloo can now spot distractions in every browser you use.'
          : 'Tap each one to allow it. Gloo only checks the app and tab in front, during focus. Nothing is saved.',
        list: items,
        onTick: async (k) => {
          const it = st.items[k];
          if (!it || it.ok) return;
          stopPoll();
          SW.PermCoach.run(it, { name: d.name, refresh: refreshInteractive, done: () => permSetup(after) });
        },
        buttons: [
          {
            label: st.ok ? 'Done' : 'Later',
            primary: st.ok,
            fit: true,
            go: () => {
              stopPoll();
              SW.Cards.hide();
              after && after();
            },
          },
        ],
        onClose: () => stopPoll(),
      });
    };
    const stopPoll = () => {
      clearInterval(permPoll);
      permPoll = null;
    };
    let last = JSON.stringify(st);
    const refresh = async () => {
      if (!SW.Cards.spec || SW.Cards.spec.k !== 'perms') return stopPoll();
      const now = await desk.permStatus(),
        key = JSON.stringify(now);
      if (key !== last) {
        last = key;
        render(now);
      }
    };
    render(st);
    stopPoll();
    permPoll = setInterval(refresh, 2000);
  }
  if (desk && desk.platform === 'darwin') {
    host.permSetup = () => permSetup();
    host.perms = { status: () => desk.permStatus(), request: (id) => desk.permRequest(id) };
  }
  // help from the AI on this computer (Ollama): see desktop/ai.js
  if (desk && desk.aiAsk) {
    const listeners = {};
    desk.on('ai-text', (m) => listeners[m.id] && listeners[m.id](m.text));
    host.ai = {
      status: (fresh) => desk.aiStatus(d.settings.aiModel || '', fresh),
      ask: (req) => desk.aiAsk(req),
      onText: (id, fn) => {
        listeners[id] = fn;
        return () => delete listeners[id];
      },
      openOllama: () => desk.openOllama(),
      setup: desk.aiSetup ? () => desk.aiSetup() : null,
      onSetup: (fn) => setupFns.add(fn),
      offSetup: (fn) => setupFns.delete(fn),
    };
    const setupFns = new Set();
    desk.on('ai-setup', (p) => setupFns.forEach((fn) => fn(p)));
  }
  /* ---------- the next line: faded text after your words while you write (desktop/nextline.js does the work) ----------
     On while a focus session runs, the window in front is something you write in, and the setting is on. */
  // var: guardSync can run before this line on startup
  var nextOn = false,
    nextCtx = '';
  function nextArm(w) {
    if (!desk || !desk.nextlineArm) return;
    const work = w && SW.Context.workFrom(w),
      on =
        !!w &&
        !!host.ai &&
        d.settings.nextLine !== false &&
        d.settings.aiHelp !== false &&
        focus.mode === 'focus' &&
        !Strict.on &&
        !!work &&
        work.kind === 'writing';
    const P = SW.Cards.plan,
      step = P && P.steps.find((x) => !x.done),
      ctx = on ? { doc: work.label, kind: work.kind, goal: P ? P.goal : '', step: step ? step.t : '' } : {},
      key = JSON.stringify([on, ctx]);
    if (key === nextCtx) return;
    nextCtx = key;
    nextOn = on;
    desk.nextlineArm(on, ctx);
  }
  const ghost = document.createElement('div');
  ghost.className = 'sw-ghost';
  ghost.style.cssText =
    'position:fixed;z-index:30;pointer-events:none;opacity:0;transition:opacity .25s ease;color:rgba(40,36,60,.42);font-family:Arial,Helvetica,sans-serif;white-space:normal;word-wrap:break-word';
  document.body.appendChild(ghost);
  function ghostKey(k) {
    return k
      ? `<span style="display:inline-block;margin-left:.45em;padding:0 .45em;border-radius:.35em;border:1.5px solid #8b6cff;color:#6a48f0;background:rgba(255,255,255,.92);font:600 max(11px,.62em) -apple-system,system-ui,sans-serif;line-height:1.55;vertical-align:.12em;box-shadow:0 2px 0 #d9d1ff">${k}</span>`
      : '';
  }
  if (desk && desk.nextlineArm)
    desk.on('nextline', (m) => {
      if (m.need) {
        if (SW.Cards.spec) return;
        return SW.Cards.show({
          k: 'nextneed',
          title: 'Want help with the next line?',
          text: 'When you pause while writing, I can suggest how your sentence could go on. I need to see your screen for that. It stays on this computer.',
          buttons: [
            { label: 'Not now', go: () => ((d.settings.nextLine = false), store.save(), nextArm(lastSeenWin), SW.Cards.hide()) },
            { label: 'Allow', primary: true, go: () => (host.permScreen ? host.permScreen() : desk.openPrivacy('screen')) },
          ],
        });
      }
      if (!m.show) {
        ghost.style.opacity = 0;
        if (SW.Cards.spec && SW.Cards.spec.k === 'nextline') SW.Cards.hide();
        if (m.why === 'accept') {
          goo.setExpr('happy', 1.4);
          goo.impulse(1.4);
          SW.Sound.play('pop');
        }
        SW.Analytics.track('nextline', { a: m.why });
        return;
      }
      const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
      goo.setExpr('curious', 1.6);
      if (m.place) {
        // right after your last word, wrapping inside your column like the real text
        const P = m.place;
        Object.assign(ghost.style, {
          left: P.colX + 'px',
          top: P.top + 'px',
          width: P.colW + 'px',
          fontSize: P.font + 'px',
          lineHeight: P.lineH + 'px',
        });
        ghost.innerHTML = `<span style="display:inline-block;width:${P.indent}px"></span>${esc(m.text)}${ghostKey(m.key)}`;
        requestAnimationFrame(() => (ghost.style.opacity = 1));
        goo.look = { x: P.colX + P.indent, y: P.top + P.lineH / 2 };
        setTimeout(() => (goo.look = null), 1600);
      } else
        SW.Cards.show({
          k: 'nextline',
          bubble: true,
          title: 'Next line?',
          html: `<p style="opacity:.62;font-style:italic">${esc(m.text)}</p>`,
          buttons: [
            { label: 'Skip', go: () => desk.nextlineSkip() },
            { label: m.key ? `Keep (${m.key})` : 'Keep', primary: true, fit: true, go: () => desk.nextlineAccept() },
          ],
        });
      SW.Analytics.track('nextline', { a: 'show', inline: !!m.place });
    });

  // "Send to my phone": a QR code that opens the phone version with your tasks, plan and recent sessions
  const PHONE_APP = 'https://gloostudy.com/app/';
  if (window.qrcode)
    host.phoneQRTag = async () => {
      const url = PHONE_APP + '#import=' + (await store.exportCompact(720)); // small enough for any phone camera to read off a screen
      const q = qrcode(0, 'L');
      q.addData(url);
      q.make();
      SW.Analytics.track('phone_qr', { len: url.length });
      return q.createImgTag(3, 8); // whole pixels per square, so it stays sharp
    };
  if (window.qrcode)
    host.phoneQR = async () => {
      const tag = await host.phoneQRTag();
      SW.Cards.show({
        k: 'qr',
        title: 'Point your phone’s camera here',
        text: 'It opens Gloo on your phone with your tasks, plan and recent sessions.',
        html: `<div class="sw-qr">${tag}</div>`,
        buttons: [{ label: 'Done', primary: true, fit: true, go: () => SW.Cards.hide() }],
      });
    };
  let permShown = false;
  if (desk)
    desk.on('guard-status', (s) => {
      // something isn't allowed yet: show the setup checklist once per session
      if (!s || !s.need || s.need === 'unknown' || permShown || focus.mode !== 'focus') return;
      if (s.need === 'accessibility' && s.ok) return; // browsers still work through their own permission; only bounds are missing
      if (SW.Cards.spec && !['plan', 'checkin'].includes(SW.Cards.spec.k)) return;
      permShown = true;
      permSetup(() => SW.Cards.showPlan());
    });
  // first focus session on desktop: offer the guard right there instead of hiding it in settings
  focus.on('start', () => {
    if (!desk || d.settings.guard || d.settings.guardAsked) return;
    setTimeout(() => {
      if (focus.mode !== 'focus') return;
      d.settings.guardAsked = true;
      store.save();
      const pick = (lock) => {
        if (lock) {
          d.settings.guard = true;
          d.settings.lock = lock;
        }
        store.save();
        guardSync();
        if (lock) permSetup(() => SW.Cards.showPlan());
        else SW.Cards.showPlan();
      };
      SW.Cards.show({
        k: 'guardask',
        title: 'Block distractions?',
        text: 'During focus, I’ll watch for YouTube, TikTok, Instagram, X and streaming sites. I only check which app or tab is in front.',
        buttons: [
          { label: 'No', go: () => pick(null) },
          { label: 'Nudge me', go: () => pick('nudge') },
          { label: 'Block', primary: true, go: () => pick('strict') },
        ],
      });
    }, 900);
  });
  // browser preview: the fake YouTube window shows how the guard works
  const yt = document.getElementById('fakeyt');
  if (yt) {
    yt.style.pointerEvents = 'auto';
    if (!d.settings.lockSet) {
      d.settings.lock = 'strict';
      d.settings.lockSet = true;
    }
    yt.onclick = () => {
      const r = yt.getBoundingClientRect();
      if (focus.mode !== 'focus') {
        SW.UI.toast('Start a focus session first (click Gloo), then try this');
        return;
      }
      SW.Cards._lastDetour = 0;
      Strict.cool = 0;
      SW.Cards.lastDistract = 'YouTube';
      if (d.settings.lock === 'strict') strictEngage({ x: r.left, y: r.top, w: r.width, h: r.height }, 'youtube');
      else SW.Cards.detour({ point: { x: r.left + 30, y: r.bottom - 26 }, kind: 'youtube' });
    };
    const essay = document.getElementById('fakeessay');
    if (essay) {
      const r = essay.getBoundingClientRect();
      workRect = { x: r.left, y: r.top, w: r.width, h: r.height };
    }
  }

  /* ---------- strict mode (opt-in): Gloo slimes the distraction, blocks clicks on it, and takes you back ---------- */
  const Strict = {
    on: false,
    rect: null,
    kind: '',
    t: 0,
    phase: '',
    darts: [],
    splats: [],
    drips: [],
    drops: [],
    bits: [],
    pokes: [],
    pour: 0,
    wallT: 0,
    tokens: 2,
    cur: { x: 0, y: 0, lx: 0, ly: 0, vx: 0, vy: 0, in: false },
    melt: 0,
    cool: 0,
    timer: 0,
    hits: 0,
    closedAt: 0,
    win: null,
  };
  focus.on('start', () => {
    Strict.tokens = 2;
  });
  // bg: the distraction is a window next to your work (split screen), so there's no tab to switch back to
  function strictEngage(rect, kind, bg, win) {
    if (Strict.on || Date.now() < Strict.cool || focus.mode !== 'focus') return;
    const r = rect
      ? {
          x: Math.max(0, rect.x),
          y: Math.max(0, rect.y),
          w: Math.min(W, rect.x + rect.w) - Math.max(0, rect.x),
          h: Math.min(goo.ground - goo.r * 2.4, rect.y + rect.h) - Math.max(0, rect.y),
        }
      : { x: 0, y: 0, w: W, h: goo.ground - goo.r * 2.4 };
    if (r.w < 80 || r.h < 80) return;
    Object.assign(Strict, {
      win: win || null,
      bg: !!bg,
      on: true,
      rect: r,
      kind,
      t: 0,
      phase: 'darts',
      darts: [],
      splats: [],
      drips: [],
      drops: [],
      bits: [],
      pokes: [],
      pour: 0,
      wallT: 0,
      melt: 0,
    });
    Object.assign(Strict.cur, { lx: px, ly: py, vx: 0, vy: 0 });
    slimeLayout();
    brain.set('idle', 8);
    goo.walkTarget = null;
    goo.setExpr('excited', 3);
    goo.pose('up', 1.2);
    goo.hop(0, -520);
    SW.Sound.play('whoosh');
    for (let i = 0; i < 6; i++) setTimeout(fireDart, 300 + i * 140 + Math.random() * 40);
    setTimeout(strictWall, 1500);
    SW.Analytics.track('strict_block', { app: kind });
    if (desk && desk.blocking) desk.blocking(true);
    syncState();
    refreshInteractive();
  }
  function fireDart() {
    if (!Strict.on || Strict.phase === 'melt') return;
    const r = Strict.rect;
    const x1 = r.x + r.w * (0.12 + Math.random() * 0.76),
      y1 = r.y + r.h * (0.14 + Math.random() * 0.62);
    Strict.darts.push({
      x0: goo.x + (x1 > goo.x ? 1 : -1) * goo.r * 0.5,
      y0: goo.top + goo.r * 0.4,
      x1,
      y1,
      arc: 120 + Math.random() * 90,
      t: 0,
      dur: 0.46 + Math.random() * 0.12,
    });
    goo.impulse(1.6);
    goo.zing();
    goo.pose('point', 0.5, goo.x > r.x + r.w / 2 ? -1 : 1);
    SW.Sound.play('pop');
  }
  // what you should be doing: the plan's next step if the plan is about the work in front of you, otherwise that work
  function waitingFor() {
    const P = SW.Cards.plan,
      work = SW.Cards.currentWork(),
      step = P && (P.steps.find((s) => !s.done) || P.steps[0]);
    if (step && SW.Context.planFits(P, work)) return step.t;
    return work && work.label && work.label !== 'your work' ? work.label : step ? step.t : 'Your work';
  }
  const breakBtn = () => ({
    label: Strict.tokens ? `Break (${Strict.tokens} left)` : 'No breaks left',
    go: () => {
      if (!Strict.tokens) return SW.UI.toast('No breaks left this session');
      Strict.tokens--;
      strictRelease();
      focus.pause();
      focus.startBreak(5);
      SW.Cards.hide();
    },
  });
  function strictWall() {
    if (!Strict.on || Strict.phase === 'melt') return;
    Strict.phase = 'wall';
    Strict.wallT = 0;
    let n = 6;
    SW.Sound.play('whoosh');
    const step = waitingFor(),
      what = SW.Cards.lastDistract || 'it';
    // no End button here: a strict session can only be ended from your work (see Cards.leave)
    if (Strict.bg) {
      // stays slimed until the window is closed, minimized or covered by your work
      SW.Cards.show({
        k: 'lock',
        close: false,
        title: `${SW.Cards.lastDistract || 'That'} is next to your work`,
        text: `Close or minimize it and the slime goes away. “${step}” is waiting.`,
        tether: { x: Strict.rect.x + Strict.rect.w / 2, y: Strict.rect.y + Strict.rect.h * 0.84 },
        buttons: [breakBtn(), { label: 'Close it', primary: true, go: () => strictClose() }],
      });
      return;
    }
    const txt = () => `“${step}” is waiting. Closing ${what} in ${n}…`;
    SW.Cards.show({
      k: 'lock',
      close: false,
      title: 'Back to work',
      text: txt(),
      tether: { x: Strict.rect.x + Strict.rect.w / 2, y: Strict.rect.y + Strict.rect.h * 0.84 },
      buttons: [breakBtn(), { label: 'Close it', primary: true, go: () => strictClose() }],
    });
    const p0 = SW.Cards.el.querySelector('p');
    if (p0) {
      const bar = document.createElement('div'),
        fill = document.createElement('i');
      bar.className = 'cd';
      bar.appendChild(fill);
      p0.after(bar);
      // reduced motion: no long sliding bar, it steps down once a second instead (see the timer below)
      if (!SW.reduceMotion)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            fill.style.transition = `transform ${n}s linear`;
            fill.style.transform = 'scaleX(0)';
          }),
        );
    }
    const n0 = n;
    clearInterval(Strict.timer);
    Strict.timer = setInterval(() => {
      if (!Strict.on || Strict.phase !== 'wall') return clearInterval(Strict.timer);
      n--;
      if (n <= 0) {
        clearInterval(Strict.timer);
        strictClose();
      } else if (SW.Cards.spec && SW.Cards.spec.k === 'lock') {
        const p = SW.Cards.el.querySelector('p');
        if (p) p.textContent = txt();
        const f = SW.reduceMotion && SW.Cards.el.querySelector('.cd i');
        if (f) f.style.transform = `scaleX(${n / n0})`;
      }
    }, 1000);
  }
  // close the blocked tab (or hide the blocked app) and go back to work, so there's nothing to go back and close
  function strictClose() {
    const win = Strict.win,
      bg = Strict.bg;
    Strict.closedAt = Date.now();
    Strict.cool = Date.now() + 1500; // the browser needs a moment to show the next tab
    if (desk && desk.closeDistraction && win && win.app) desk.closeDistraction({ app: win.app, url: win.url, bg });
    else if (!bg) host.backToWork();
    if (!desk) SW.UI.toast('In the app, this closes the tab and switches you back to your work');
    strictRelease();
    goo.setExpr('happy', 2);
    goo.pose('wave', 1.5);
    SW.Cards.show({ k: 'back', bubble: true, title: 'Nice', ttl: 2600, buttons: [] });
  }
  // crashguard.js: after an error, let go of the screen (no wall, mouse back to your apps)
  SW.release = () => {
    if (Strict.on && Strict.phase !== 'melt') strictRelease(true);
    if (interactive) {
      interactive = false;
      if (desk) desk.interactive(false);
    }
  };
  function strictRelease(quiet) {
    if (!Strict.on) return;
    Strict.hits = 0;
    if (desk && desk.blocking) desk.blocking(false);
    clearInterval(Strict.timer);
    Strict.relAt = Date.now();
    Strict.phase = 'melt';
    Strict.melt = 0;
    Strict.darts = [];
    const bot = Strict.rect.y + Strict.rect.h;
    for (const q of Strict.drips) if (q.L > 6) Strict.drops.push({ x: q.x, y: bot - 6 + q.L, vy: 60, r: q.w * 0.85 });
    for (let x = Strict.rect.x + 30; x < Strict.rect.x + Strict.rect.w - 20; x += 48 + Math.random() * 40)
      Strict.drops.push({ x, y: bot - 4, vy: -Math.random() * 120, r: 8 + Math.random() * 6 });
    if (SW.Cards.spec && SW.Cards.spec.k === 'lock') SW.Cards.hide();
    if (quiet) {
      goo.setExpr('happy', 1.5);
    }
    document.body.style.cursor = '';
    refreshInteractive();
  }
  function inRect(x, y) {
    const r = Strict.rect;
    return Strict.on && Strict.phase !== 'melt' && r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }
  addEventListener(
    'mousemove',
    (e) => {
      const k = Strict.cur;
      k.x = e.clientX;
      k.y = e.clientY;
      const was = k.in;
      k.in = inRect(k.x, k.y) && Strict.phase === 'wall';
      if (k.in && !was) {
        k.lx = k.x;
        k.ly = k.y;
        k.vx = k.vy = 0;
      }
      if (k.in !== was) document.body.style.cursor = k.in ? 'none' : '';
    },
    true,
  );
  /* ---------- slime layer: its own canvas, run through an SVG filter that melts the shapes together (metaballs) and lights them like wet, glossy goo ---------- */
  const slime = document.createElement('canvas'),
    sx = slime.getContext('2d'),
    SL = { ox: 0, oy: 0, w: 0, h: 0 };
  Object.assign(slime.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '1',
    pointerEvents: 'none',
    display: 'none',
    filter: 'url(#sw-slime) drop-shadow(0 14px 22px rgba(40,10,90,.3))',
    willChange: 'opacity',
  });
  cv.before(slime);
  (() => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('width', '0');
    s.setAttribute('height', '0');
    s.setAttribute('aria-hidden', 'true');
    s.style.position = 'absolute';
    s.innerHTML =
      '<defs><filter id="sw-slime" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">' +
      '<feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b"/>' +
      '<feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 30 -10" result="goo"/>' +
      '<feGaussianBlur in="b" stdDeviation="2.5" result="h"/>' +
      '<feDiffuseLighting in="h" surfaceScale="7" diffuseConstant="1.05" lighting-color="#fff" result="dif"><feDistantLight azimuth="235" elevation="60"/></feDiffuseLighting>' +
      '<feComposite in="goo" in2="dif" operator="arithmetic" k1="0.6" k2="0.45" result="shade"/>' +
      '<feSpecularLighting in="h" surfaceScale="7" specularConstant="1.25" specularExponent="34" lighting-color="#fff" result="sp"><feDistantLight azimuth="235" elevation="40"/></feSpecularLighting>' +
      '<feComposite in="sp" in2="goo" operator="in" result="gl"/>' +
      '<feComposite in="shade" in2="gl" operator="arithmetic" k2="1" k3="0.95"/>' +
      '</filter></defs>';
    document.body.appendChild(s);
  })();
  function slimeLayout() {
    const r = Strict.rect,
      x0 = Math.floor(Math.max(0, r.x - 40)),
      y0 = Math.floor(Math.max(0, r.y - 30)),
      x1 = Math.ceil(Math.min(W, r.x + r.w + 40)),
      y1 = Math.ceil(Math.min(H, r.y + r.h + 240));
    Object.assign(SL, { ox: x0, oy: y0, w: x1 - x0, h: y1 - y0 });
    slime.width = SL.w;
    slime.height = SL.h;
    Object.assign(slime.style, {
      display: 'block',
      width: SL.w + 'px',
      height: SL.h + 'px',
      transform: `translate(${x0}px,${y0}px)`,
      opacity: '1',
    });
  }
  const eOut = (k) => 1 - Math.pow(1 - SW.clamp(k, 0, 1), 3),
    eIn = (k) => Math.pow(SW.clamp(k, 0, 1), 2.2),
    eInOut = (k) => {
      k = SW.clamp(k, 0, 1);
      return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    };
  const spring = (t, f, z) => (t <= 0 ? 0 : 1 - Math.exp(-z * t) * (Math.cos(f * t) + (z / f) * Math.sin(f * t))); // underdamped step: overshoots, wobbles, settles
  const hexA = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
  function blob(c, x, y, r) {
    if (r <= 0.3) return;
    c.moveTo(x + r, y);
    c.arc(x, y, r, 0, SW.TAU);
  }
  function addSplat(x, y, vx, vy) {
    const R = 30 + Math.random() * 18,
      dir = Math.atan2(vy, vx),
      n = 6 + ((Math.random() * 3) | 0),
      sats = [],
      dots = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * SW.TAU + Math.random() * 0.6;
      sats.push({
        a,
        D: R * (0.8 + Math.random() * 0.5) * (1 + 0.6 * Math.cos(a - dir)),
        r: R * (0.3 + Math.random() * 0.18),
        f: 14 + Math.random() * 6,
      });
    }
    for (let i = 0; i < 5; i++)
      dots.push({
        a: dir + (Math.random() - 0.5) * 2.2,
        D: R * (1.8 + Math.random() * 0.9),
        r: 6 + Math.random() * 3.5,
        d: 0.02 + Math.random() * 0.07,
      });
    Strict.splats.push({ x, y, R, t: 0, sats, dots, L: 0, Lmax: R * (0.7 + Math.random() * 1.3), v: 16 + Math.random() * 18 });
  }
  function drip(c, x, y0, L, w) {
    // a hanging drip: wide at the root, a thin neck, a heavy bead at the tip
    if (L < 1) return;
    const n = Math.max(2, Math.ceil(L / 3));
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      blob(c, x, y0 + L * f, w * (1 - 0.52 * Math.sin(Math.min(1, f * 1.15) * Math.PI * 0.5)));
    }
    blob(c, x, y0 + L, w * (0.62 + 0.25 * Math.min(1, L / 40)));
  }
  function slimeUpdate(dt) {
    const r = Strict.rect,
      bot = r.y + r.h,
      melting = Strict.phase === 'melt';
    if (Strict.phase === 'wall') {
      Strict.wallT += dt;
      Strict.pour = eInOut(Strict.wallT / 0.75);
    }
    if (Strict.phase === 'wall' && Strict.wallT > 0.7 && !Strict.drips.length)
      for (let x = r.x + 18 + Math.random() * 20; x < r.x + r.w - 14; x += 30 + Math.random() * 34)
        Strict.drips.push({
          x,
          L: 0,
          max: 26 + Math.random() * 90,
          v: 10 + Math.random() * 22,
          w: 8 + Math.random() * 5,
          delay: Math.random() * 1.4,
          snap: 0,
        });
    for (const d of Strict.drips) {
      if (d.delay > 0) {
        d.delay -= dt;
        continue;
      }
      if (d.snap > 0) {
        d.snap -= dt;
        d.L += (4 - d.L) * Math.min(1, dt * 14);
        continue;
      }
      d.L += d.v * dt * (0.45 + 1.3 * (d.L / d.max) * (d.L / d.max));
      if (d.L >= d.max) {
        Strict.drops.push({ x: d.x, y: bot - 6 + d.L, vy: d.v * 2, r: d.w * 0.85 });
        d.snap = 0.3;
        d.max = 26 + Math.random() * 90;
        d.delay = 0.2 + Math.random() * 1.2;
      }
    }
    for (const p of Strict.drops) {
      p.vy += 1500 * dt;
      p.y += p.vy * dt;
    }
    Strict.drops = Strict.drops.filter((p) => p.y - p.r * 3 < SL.oy + SL.h);
    for (const s of Strict.splats) {
      s.t += dt;
      if (s.t > 0.28) s.L = Math.min(s.Lmax, s.L + s.v * dt * (1 - (0.7 * s.L) / s.Lmax));
      if (melting) {
        s.vy = (s.vy || 0) + 900 * dt;
        s.y += s.vy * dt;
      } else if (Strict.pour > 0 && r.y + r.h * Strict.pour > s.y + s.R) s.soak = (s.soak || 0) + dt;
    }
    Strict.splats = Strict.splats.filter((s) => (s.soak || 0) < 0.6);
    for (const p of Strict.pokes) p.t += dt;
    Strict.pokes = Strict.pokes.filter((p) => p.t < 0.9);
  }
  function slimeDraw(T) {
    const c = sx,
      r = Strict.rect,
      bot = r.y + r.h,
      t = Strict.t,
      m = Strict.phase === 'melt' ? Strict.melt / 0.85 : 0;
    c.setTransform(1, 0, 0, 1, -SL.ox, -SL.oy);
    c.clearRect(SL.ox, SL.oy, SL.w, SL.h);
    // the wall: pours down from the top edge with a lumpy leading edge, then drains away downwards when released
    const pour = Strict.pour,
      top = r.y + r.h * eIn(m) * 0.96,
      front = r.y + r.h * pour;
    if (front - top > 4) {
      const g = c.createLinearGradient(0, r.y, 0, bot);
      g.addColorStop(0, hexA(T.c[1], 0.62));
      g.addColorStop(0.5, hexA(T.c[2], 0.62));
      g.addColorStop(1, hexA(T.c[3], 0.62));
      c.fillStyle = g;
      c.fillRect(r.x + 2, top, r.w - 4, Math.max(0, front - top - 10));
      c.beginPath();
      const loose = 1 - pour;
      for (let x = r.x + 9; x <= r.x + r.w - 8; x += 16) {
        const ph = x * 0.071,
          lead = (0.5 + 0.5 * Math.sin(ph * 1.7 + 1)) * 46 * loose + Math.sin(ph + t * 2.6) * 2.5;
        const span = front - top,
          g0 = Math.min(1, span / 50);
        blob(c, x, top + Math.max(6, span - 12 + lead * g0), (12 + 3 * Math.sin(ph * 2.3 + t)) * Math.min(1, 0.4 + span / 30));
      }
      if (m) for (let x = r.x + 9; x <= r.x + r.w - 8; x += 16) blob(c, x, top + 6 + Math.sin(x * 0.09 + t * 3) * 6 * m, 11);
      c.fill();
      // slow lumps under the surface: they only change the height map, so the light rolls over them like wet slime
      c.beginPath();
      c.fillStyle = hexA(T.c[2], 0.26);
      for (let i = 0; i < 9; i++) {
        const lx = r.x + r.w * ((i * 0.618 + 0.13) % 1),
          ly = r.y + r.h * ((i * 0.377 + 0.21 + Math.sin(t * 0.25 + i) * 0.04) % 1);
        if (ly > top + 20 && ly < front - 24) blob(c, lx + Math.sin(t * 0.4 + i * 2) * 10, ly, 18 + 10 * Math.sin(i * 1.9));
      }
      c.fill();
      if (Strict.pokes.length) {
        c.save();
        for (const p of Strict.pokes) {
          const k = p.t / 0.9;
          c.strokeStyle = hexA(T.c[2], 0.5 * (1 - k));
          c.lineWidth = 16 * (1 - k) + 4;
          c.beginPath();
          c.arc(p.x, p.y, 6 + 70 * eOut(k), 0, SW.TAU);
          c.stroke();
          c.fillStyle = hexA(T.c[2], 0.5 * (1 - k));
          c.beginPath();
          blob(c, p.x, p.y, 16 * (1 - k));
          c.fill();
        }
        c.restore();
      }
    }
    c.fillStyle = hexA(T.c[3], 0.95);
    c.beginPath();
    if (!m) for (const d of Strict.drips) if (d.delay <= 0 || d.L > 1) drip(c, d.x, bot - 10, d.L + 4, d.w);
    for (const p of Strict.drops) {
      const st = Math.min(p.r * 1.8, p.vy * 0.018);
      blob(c, p.x, p.y, p.r);
      blob(c, p.x, p.y - st * 0.55, p.r * 0.78);
      blob(c, p.x, p.y - st, p.r * 0.5);
    }
    c.fill();
    // splats: a core that punches out with a springy overshoot, arms that splash in the travel direction, flecks, and a slow drip
    c.fillStyle = hexA(T.c[2], 0.95);
    c.beginPath();
    for (const s of Strict.splats) {
      const k = s.t,
        sc = (1 - eIn(m)) * (1 - eInOut((s.soak || 0) / 0.6)),
        core = s.R * spring(k, 22, 9) * sc;
      blob(c, s.x, s.y, core * 0.82);
      for (const a of s.sats) {
        const d = a.D * spring(k - 0.015, a.f, 7) * sc;
        blob(c, s.x + Math.cos(a.a) * d, s.y + Math.sin(a.a) * d * 0.92, a.r * Math.min(1, k * 9) * sc);
      }
      for (const a of s.dots) {
        const kk = k - a.d;
        if (kk > 0) {
          const d = a.D * eOut(kk * 6) * sc;
          blob(c, s.x + Math.cos(a.a) * d, s.y + Math.sin(a.a) * d, a.r * sc);
        }
      }
      if (s.L > 1 && sc > 0.3) drip(c, s.x + Math.sin(s.R) * s.R * 0.25, s.y + core * 0.45, s.L, s.R * 0.36 * sc);
    }
    c.fill();
    const op = m > 0.55 ? String(Math.max(0, 1 - (m - 0.55) / 0.45)) : '1';
    if (slime.style.opacity !== op) slime.style.opacity = op;
  }
  // darts are drawn on the main canvas: a glossy stretched teardrop on a ballistic arc, shedding a few droplets
  const dartAt = (a, k) => {
    const mx = (a.x0 + a.x1) / 2,
      my = Math.min(a.y0, a.y1) - a.arc,
      u = 1 - k;
    return [u * u * a.x0 + 2 * u * k * mx + k * k * a.x1, u * u * a.y0 + 2 * u * k * my + k * k * a.y1];
  };
  function gooDrop(c, x, y, r, T) {
    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.15);
    g.addColorStop(0, T.c[0]);
    g.addColorStop(0.35, T.c[2]);
    g.addColorStop(1, T.c[3]);
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, SW.TAU);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.beginPath();
    c.ellipse(x - r * 0.32, y - r * 0.38, r * 0.32, r * 0.17, -0.6, 0, SW.TAU);
    c.fill();
  }
  function drawDart(c, a, T) {
    const k = Math.min(1, a.t / a.dur),
      [x, y] = dartAt(a, k),
      [x2, y2] = dartAt(a, Math.max(0, k - 0.03)),
      ang = Math.atan2(y - y2, x - x2),
      sp = Math.hypot(x - x2, y - y2) / (0.03 * a.dur);
    const R = 9.5,
      L = R * (1.6 + Math.min(1.6, sp / 900));
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    const gl = c.createRadialGradient(0, 0, 2, 0, 0, 30);
    gl.addColorStop(0, `rgba(${T.glow},.38)`);
    gl.addColorStop(1, `rgba(${T.glow},0)`);
    c.fillStyle = gl;
    c.beginPath();
    c.ellipse(-L * 0.3, 0, 30 + L * 0.4, 26, 0, 0, SW.TAU);
    c.fill();
    c.beginPath();
    c.moveTo(0, -R);
    c.arc(0, 0, R, -Math.PI / 2, Math.PI / 2);
    c.bezierCurveTo(-R * 0.9, R, -L * 0.7, R * 0.28, -L - R, 0);
    c.bezierCurveTo(-L * 0.7, -R * 0.28, -R * 0.9, -R, 0, -R);
    c.closePath();
    const g = c.createLinearGradient(-L - R, 0, R, 0);
    g.addColorStop(0, hexA(T.c[2], 0.15));
    g.addColorStop(0.55, T.c[2]);
    g.addColorStop(1, T.c[3]);
    c.fillStyle = g;
    c.fill();
    const g2 = c.createRadialGradient(R * 0.1, -R * 0.35, 0.5, 0, 0, R * 1.1);
    g2.addColorStop(0, hexA(T.c[0], 0.95));
    g2.addColorStop(0.5, hexA(T.c[1], 0.35));
    g2.addColorStop(1, hexA(T.c[1], 0));
    c.fillStyle = g2;
    c.beginPath();
    c.arc(0, 0, R, 0, SW.TAU);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.9)';
    c.beginPath();
    c.ellipse(-R * 0.1, -R * 0.48, R * 0.5, R * 0.17, 0, 0, SW.TAU);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,.45)';
    c.lineWidth = 1.6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-R * 0.9, -R * 0.55);
    c.quadraticCurveTo(-L * 0.6, -R * 0.2, -L * 0.9, -R * 0.05);
    c.stroke();
    c.restore();
    if (Math.random() < 0.55)
      Strict.bits.push({
        x: x - Math.cos(ang) * L * 0.6,
        y: y - Math.sin(ang) * L * 0.6,
        vx: Math.cos(ang) * sp * 0.08 + (Math.random() - 0.5) * 60,
        vy: Math.sin(ang) * sp * 0.08 - 30,
        r: 2 + Math.random() * 2.6,
        life: 0.45 + Math.random() * 0.3,
        t: 0,
      });
  }
  function drawStickyCursor(c, dt, T) {
    // your pointer is caught in the goo: the arrow follows on a heavy, wobbly spring, tied to where you really are by a stretchy strand
    const K = Strict.cur;
    K.vx = (K.vx || 0) + ((K.x - K.lx) * 32 - K.vx * 8.6) * dt;
    K.vy = (K.vy || 0) + ((K.y - K.ly) * 32 - K.vy * 8.6) * dt;
    K.lx += K.vx * dt;
    K.ly += K.vy * dt;
    const R0 = Strict.rect;
    if (K.lx < R0.x + 4 || K.lx > R0.x + R0.w - 16) {
      K.lx = SW.clamp(K.lx, R0.x + 4, R0.x + R0.w - 16);
      K.vx *= -0.3;
    }
    if (K.ly < R0.y + 4 || K.ly > R0.y + R0.h - 26) {
      K.ly = SW.clamp(K.ly, R0.y + 4, R0.y + R0.h - 26);
      K.vy *= -0.3;
    }
    if (!K.in) return;
    const dx = K.x - K.lx,
      dy = K.y - K.ly,
      dist = Math.hypot(dx, dy),
      ax = K.lx + 5,
      ay = K.ly + 9;
    if (dist > 6) {
      const sag = Math.min(46, dist * 0.28),
        cx = (K.x + ax) / 2,
        cy = (K.y + ay) / 2 + sag,
        w0 = 6.5,
        wm = Math.max(1.3, 5.5 - dist * 0.022),
        N = 18,
        P = [],
        Q = [];
      for (let i = 0; i <= N; i++) {
        const f = i / N,
          u = 1 - f,
          px2 = u * u * ax + 2 * u * f * cx + f * f * K.x,
          py2 = u * u * ay + 2 * u * f * cy + f * f * K.y,
          tx = 2 * u * (cx - ax) + 2 * f * (K.x - cx),
          ty = 2 * u * (cy - ay) + 2 * f * (K.y - cy),
          tl = Math.hypot(tx, ty) || 1,
          w = wm + (w0 - wm) * Math.pow(Math.abs(f - 0.5) * 2, 2.2);
        P.push([px2 - (ty / tl) * w, py2 + (tx / tl) * w]);
        Q.push([px2 + (ty / tl) * w, py2 - (tx / tl) * w]);
      }
      c.save();
      c.beginPath();
      c.moveTo(P[0][0], P[0][1]);
      for (const p of P) c.lineTo(p[0], p[1]);
      for (let i = Q.length - 1; i >= 0; i--) c.lineTo(Q[i][0], Q[i][1]);
      c.closePath();
      const g = c.createLinearGradient(ax, ay, K.x, K.y);
      g.addColorStop(0, hexA(T.c[2], 0.92));
      g.addColorStop(0.5, hexA(T.c[1], 0.75));
      g.addColorStop(1, hexA(T.c[2], 0.92));
      c.fillStyle = g;
      c.shadowColor = `rgba(${T.glow},.5)`;
      c.shadowBlur = 8;
      c.fill();
      c.shadowBlur = 0;
      c.strokeStyle = 'rgba(255,255,255,.55)';
      c.lineWidth = 1.4;
      c.beginPath();
      for (let i = 2; i < N - 1; i++) {
        const p = P[i];
        i === 2 ? c.moveTo(p[0], p[1] - 1) : c.lineTo(p[0], p[1] - 1);
      }
      c.stroke();
      c.restore();
    }
    gooDrop(c, K.x, K.y, 6.5, T);
    c.save();
    c.translate(K.lx, K.ly);
    c.rotate(SW.clamp(K.vx * 0.0009, -0.35, 0.35));
    c.shadowColor = 'rgba(30,10,70,.35)';
    c.shadowBlur = 6;
    c.shadowOffsetY = 2;
    c.fillStyle = '#fff';
    c.strokeStyle = '#1d1640';
    c.lineWidth = 1.5;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, 20);
    c.lineTo(5, 15.5);
    c.lineTo(9, 24);
    c.lineTo(12, 22.5);
    c.lineTo(8.2, 14);
    c.lineTo(14.5, 14);
    c.closePath();
    c.fill();
    c.shadowColor = 'transparent';
    c.stroke();
    const wob = Math.sin(Strict.t * 7) * 0.6;
    gooDrop(c, 5, 9, 7 + wob, T);
    c.fillStyle = T.c[2];
    c.beginPath();
    c.moveTo(1.5, 12);
    c.quadraticCurveTo(3, 19 + wob * 2, 4.5, 21 + wob * 3);
    c.arc(4.5, 21 + wob * 3, 2.4, 0, SW.TAU);
    c.quadraticCurveTo(7, 17, 8, 12);
    c.fill();
    c.restore();
  }
  function drawStrict(c, dt) {
    if (!Strict.on) return;
    const T = SW.TINTS[d.tint] || SW.TINTS.classic;
    Strict.t += dt;
    if (Strict.phase === 'melt') {
      Strict.melt += dt;
      if (Strict.melt > 0.85) {
        Strict.on = false;
        Strict.phase = '';
        Strict.splats = [];
        Strict.drops = [];
        Strict.drips = [];
        Strict.bits = [];
        slime.style.display = 'none';
        Strict.cool = Date.now() + 1000;
        document.body.style.cursor = '';
        refreshInteractive();
        return;
      }
    }
    slimeUpdate(dt);
    slimeDraw(T);
    // label on the wall, springing in once it has poured
    const la = Strict.phase === 'wall' ? eOut((Strict.wallT - 0.5) / 0.35) : Strict.phase === 'melt' ? Math.max(0, 1 - Strict.melt * 4) : 0;
    if (la > 0.01) {
      const r = Strict.rect,
        s = 0.85 + 0.15 * spring(Strict.wallT - 0.5, 14, 6);
      c.save();
      c.globalAlpha = la;
      c.translate(r.x + r.w / 2, r.y + r.h * 0.48);
      c.scale(s, s);
      c.textAlign = 'center';
      c.fillStyle = '#fff';
      c.shadowColor = 'rgba(40,10,90,.45)';
      c.shadowBlur = 14;
      c.shadowOffsetY = 2;
      c.font = '700 26px -apple-system, "SF Pro Rounded", "Segoe UI", system-ui, sans-serif';
      c.fillText('Not now', 0, 0);
      c.globalAlpha = la * 0.92;
      c.font = '600 15px -apple-system, "Segoe UI", system-ui, sans-serif';
      c.fillText('This can wait until your break', 0, 28);
      c.restore();
    }
    for (const a of Strict.darts) {
      a.t += dt;
      if (a.t >= a.dur) {
        const [x, y] = dartAt(a, 1),
          [x2, y2] = dartAt(a, 0.97);
        a.hit = 1;
        addSplat(x, y, x - x2, y - y2);
        SW.Sound.play('land');
        continue;
      }
      drawDart(c, a, T);
    }
    Strict.darts = Strict.darts.filter((a) => !a.hit);
    for (const b of Strict.bits) {
      b.t += dt;
      b.vy += 700 * dt;
      b.vx *= 1 - 3 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const k = 1 - b.t / b.life;
      if (k > 0) {
        c.globalAlpha = Math.min(1, k * 1.6);
        gooDrop(c, b.x, b.y, b.r * (0.5 + 0.5 * k), T);
      }
    }
    c.globalAlpha = 1;
    Strict.bits = Strict.bits.filter((b) => b.t < b.life);
    if (Strict.phase === 'wall') drawStickyCursor(c, dt, T);
  }

  /* ---------- requests from the "Gloo for Claude" extension (via the local bridge) ---------- */
  const MOODS = {
    happy: 'happy',
    excited: 'excited',
    love: 'love',
    surprised: 'surprised',
    sleepy: 'sleepy',
    focus: 'focus',
    oops: 'oops',
    neutral: 'neutral',
  };
  const WRITE = ['add_task', 'complete_task', 'make_plan', 'start_focus', 'stop_focus'];
  function words(v, a) {
    return a[Math.min(a.length - 1, Math.floor(v * a.length))];
  }
  function taskOut(t) {
    return {
      id: t.id,
      text: t.text,
      due: t.due ? new Date(t.due).toISOString() : null,
      due_local: t.due ? SW.fmtDay(t.due) + ' ' + SW.fmtTime(t.due) : null,
      done: t.done,
    };
  }
  function parseDue(s) {
    if (!s) return null;
    const iso = Date.parse(s);
    if (!isNaN(iso) && /\d{4}-\d{2}-\d{2}/.test(s)) return iso;
    const x = SW.extractTime(
      ' ' +
        (/^(at|in|on|by|tomorrow|tonight|today|this|next|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(s.trim())
          ? s
          : 'at ' + s),
    );
    return x.due;
  }
  async function rpc(method, p) {
    if (!d.settings.claude) {
      d.settings.claude = true;
      store.save();
    }
    d.settings.claudeLast = Date.now();
    if (WRITE.includes(method) && d.settings.aiWrite === false)
      throw new Error('The user has set Gloo so Claude can look and talk, but not change tasks or timers (Settings → AI helpers).');
    switch (method) {
      case 'look_at_screen': {
        if (!d.settings.claudeSee)
          return { error: `The user hasn't allowed this. They can turn on "Let Claude see my screen" in ${d.name}'s settings.` };
        const r = await desk.captureWork({ data: true });
        if (!r || !r.ok) return { error: 'Couldn’t take a screenshot. On a Mac, the user needs to allow Screen Recording for Gloo.' };
        goo.setExpr('surprised', 1);
        return { image: r.data, mime: r.mime, title: r.title };
      }
      case 'get_status': {
        const S = SW.Cards._stk(),
          P = d.plan;
        return {
          name: d.name,
          current_step:
            P && P.cur
              ? { step: (P.steps.find((x) => !x.done) || {}).t || null, minutes_on_it: Math.round((Date.now() - P.cur.start) / 60000) }
              : null,
          working_in: S.work ? S.work.title || S.work.app : null,
          doing: brain.act,
          focus: {
            mode: focus.mode,
            minutes_left: focus.mode === 'idle' ? 0 : Math.ceil(focus.left / 60),
            minutes_today: focus.minutesOn(0),
          },
          plan: d.plan ? { goal: d.plan.goal, steps: d.plan.steps.map((s) => (s.done ? '[x] ' : '[ ] ') + s.t) } : null,
          tasks_today: tasks.today().map(taskOut),
          local_time: new Date().toString(),
        };
      }
      case 'list_tasks': {
        const sc = p.scope || 'open';
        const L = sc === 'today' ? tasks.today() : sc === 'all' ? tasks.sorted() : tasks.sorted().filter((t) => !t.done);
        return L.map(taskOut);
      }
      case 'add_task': {
        const text = String(p.text || '')
          .trim()
          .slice(0, 140);
        if (!text) throw new Error('text is required');
        const due = parseDue(p.due);
        const t = tasks.add(text[0].toUpperCase() + text.slice(1), due);
        goo.setExpr('happy', 1.2);
        SW.UI.toast(`Claude added: ${t.text}`);
        return taskOut(t);
      }
      case 'complete_task': {
        const t = tasks.list.find(
          (x) => !x.done && (x.id === p.id || (p.text && x.text.toLowerCase().includes(String(p.text).toLowerCase()))),
        );
        if (!t) throw new Error('No matching open task.');
        tasks.toggle(t.id);
        return taskOut(t);
      }
      case 'make_plan': {
        const goal = String(p.goal || '')
          .trim()
          .slice(0, 200);
        if (!goal) throw new Error('goal is required');
        const base = SW.Cards.planFrom(goal, p.minutes || d.focus.preset);
        if (Array.isArray(p.steps) && p.steps.length)
          base.steps = p.steps.slice(0, 6).map((s) => ({ t: String(s).slice(0, 80), done: false }));
        if (p.minutes) base.min = SW.clamp(+p.minutes, 5, 180);
        base.cur = { work: 0, away: 0, distract: 0, start: Date.now() };
        base.sess = { work: 0, away: 0, distract: 0 };
        d.plan = base;
        store.save();
        if (!tasks.list.some((t) => !t.done && t.text === base.goal)) tasks.add(base.goal, base.due);
        if (p.start !== false) focus.start(base.min, base.min >= 45 ? 10 : 5, base.goal);
        SW.Cards.showPlan();
        return { ok: true, goal: base.goal, steps: base.steps.map((s) => s.t), minutes: base.min, started: p.start !== false };
      }
      case 'start_focus': {
        const m = SW.clamp(+p.minutes || d.focus.preset, 1, 180);
        focus.start(m, m >= 45 ? 10 : 5);
        return { ok: true, minutes: m };
      }
      case 'stop_focus': {
        if (strictActive()) throw new Error('This is a strict session. It can only be ended from Gloo, while you are on your work.');
        focus.stop();
        return { ok: true };
      }
      case 'say': {
        const msg = String(p.message || '').slice(0, 240);
        if (!msg) throw new Error('message is required');
        SW.Cards.hide();
        goo.setExpr(MOODS[p.mood] || 'happy', Math.min(8, 2 + msg.length / 25));
        goo.pose('wave', 1.2, goo.x > W / 2 ? -1 : 1);
        SW.UI.say(msg, Math.min(14000, 3500 + msg.length * 60));
        SW.Sound.play('pop');
        return { ok: true, shown: true };
      }
      case 'react': {
        const a = p.action;
        if (a === 'wave') {
          goo.pose('wave', 2.4, 1);
          goo.setExpr('happy', 2);
        } else if (a === 'celebrate') brain.celebrate();
        else if (a === 'nap') brain.sleepNow();
        else if (a === 'wake') brain.wakeUp();
        else if (a === 'love') {
          goo.setExpr('love', 2.5);
          goo.emit('heart', 6);
        } else brain.trick(a);
        return { ok: true };
      }
      default:
        throw new Error('Unknown request');
    }
  }
  if (desk) {
    desk.on('rpc', async (req) => {
      if (!d.settings.claudeSeen) {
        d.settings.claudeSeen = true; // Claude is connected: offer "Plan with Claude" from now on
        store.save();
      }
      try {
        const result = await rpc(req.method, req.params || {});
        desk.rpcResult({ id: req.id, result });
      } catch (e) {
        desk.rpcResult({ id: req.id, error: e.message || String(e) });
      }
    });
    desk.bridgeAllow(d.settings.claudeBridge !== false);
  }

  /* ---------- Gloo's sprite canvas ---------- */
  const gcv = document.createElement('canvas'),
    gctx = gcv.getContext('2d');
  Object.assign(gcv.style, { position: 'fixed', left: '0', top: '0', zIndex: '1', pointerEvents: 'none', willChange: 'transform' });
  gcv.setAttribute('aria-hidden', 'true');
  cv.after(gcv);
  const Sprite = { w: 0, h: 0, r: 0, dpr: 0, dirty: false };
  let stageDirty = true;
  const snap = (v) => Math.round(v * DPR) / DPR; // whole device pixels: the sprite lands on the same pixel grid as the stage
  // where Gloo's box goes this frame, or null when something reaches outside it (or must be drawn over Gloo)
  function spriteBox() {
    const r = goo.r,
      s = goo.scale;
    if (Sprite.r !== r || Sprite.dpr !== DPR) {
      Sprite.r = r;
      Sprite.dpr = DPR;
      Sprite.w = Math.ceil(r * 10.8);
      Sprite.h = Math.ceil(r * 6);
      gcv.width = Math.ceil(Sprite.w * DPR);
      gcv.height = Math.ceil(Sprite.h * DPR);
      gcv.style.width = Sprite.w + 'px';
      gcv.style.height = Sprite.h + 'px';
      Sprite.dirty = false;
    }
    if (Strict.on || (SW.Cards.tether && SW.Cards.spec)) return null;
    const x0 = snap(goo.x - Sprite.w / 2),
      y0 = snap(goo.y - r * 3.4),
      x1 = x0 + Sprite.w,
      y1 = y0 + Sprite.h;
    const inside = (x, y, m) => x - m >= x0 && x + m <= x1 && y - m >= y0 && y + m <= y1;
    if (!inside(goo.x, goo.y, r * 2.2)) return null;
    const pm = 26 * s;
    for (const p of goo.parts) if (!inside(p.x, p.y, pm)) return null;
    if (!goo.held && goo.ground - goo.bottom < 160) {
      // the puddle and its ripples, flat on the ground
      let rr = r * 2.3;
      for (const q of goo.ripples) rr = Math.max(rr, r * 2.2 * (1.4 + q.s));
      if (goo.x - rr < x0 || goo.x + rr > x1 || goo.ground + rr * 0.2 + 3 > y1) return null;
    }
    if (goo.desk && (goo.x - 80 * s < x0 || goo.x + 104 * s > x1 || goo.ground - 124 * s < y0)) return null;
    return { x: x0, y: y0 };
  }
  /* ---------- simulation ---------- */
  function step(dt) {
    focus.tick();
    // naps happen tucked against a screen edge
    if (brain.act === 'sleep' && !goo.held && goo.onGround && goo.walkTarget == null) {
      const edge = goo.x < W / 2 ? goo.r + 8 : W - goo.r - 8;
      if (Math.abs(goo.x - edge) > 14) goo.walkTo(edge, 90);
    }
    // the study desk needs room, so step away from the screen edge first
    if (
      brain.studying &&
      brain.act === 'study' &&
      !goo.held &&
      goo.onGround &&
      goo.walkTarget == null &&
      (goo.x < 110 * goo.scale || goo.x > W - 110 * goo.scale)
    )
      goo.walkTo(SW.clamp(goo.x, 130 * goo.scale, W - 130 * goo.scale), 140);
    if (treat) {
      if (!treat.landed) {
        treat.vy += 1500 * dt;
        treat.y += treat.vy * dt;
        if (treat.y > goo.ground - 12) {
          treat.y = goo.ground - 12;
          treat.landed = true;
          if (brain.act === 'sleep') brain.wakeUp(false);
        }
      } else if (!goo.held && brain.act !== 'eat') {
        if (Math.abs(goo.x - treat.x) > goo.r * 0.6) goo.walkTo(treat.x, 220);
        else {
          brain.feed(treat.item);
          treat = null;
        }
      }
    }
    if (ball && !ball.held) {
      ball.vy += 1700 * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.rot += (ball.vx * dt) / ball.r;
      if (ball.y > goo.ground - ball.r) {
        ball.y = goo.ground - ball.r;
        ball.vy = Math.abs(ball.vy) > 140 ? -ball.vy * 0.55 : 0;
        ball.vx *= 0.985;
      }
      if (ball.x < ball.r) {
        ball.x = ball.r;
        ball.vx = Math.abs(ball.vx) * 0.7;
      }
      if (ball.x > W - ball.r) {
        ball.x = W - ball.r;
        ball.vx = -Math.abs(ball.vx) * 0.7;
      }
      const dx = ball.x - goo.x,
        dy = ball.y - goo.y,
        dist = Math.hypot(dx, dy);
      if (dist < goo.r + ball.r) {
        const nx = dx / (dist || 1);
        ball.x = goo.x + nx * (goo.r + ball.r);
        ball.vx = nx * 460 + goo.vx * 0.6;
        ball.vy = Math.min(ball.vy, -280);
        goo.impulse(0.8);
        SW.Sound.play('boing');
      }
      if (playT > 0 && !goo.held && !['eat', 'sleep'].includes(brain.act) && !brain.studying) {
        playT -= dt;
        goo.look = { x: ball.x, y: ball.y };
        if (Math.abs(dx) > 20) goo.walkTo(ball.x - Math.sign(dx) * 6, 240);
      }
      if (playT <= -25) ball = null;
      else if (playT <= 0) playT -= dt;
    }
    goo.update(dt);
    brain.update(dt);
    if (goo.held && SW.Guide && SW.Guide.open) guideDragged = true;
  }
  /* ---------- the frame loop ----------
     Driven by requestAnimationFrame with real delta time, simulated in equal sub-steps of at most 1/120 s (so the
     springs feel the same at 60, 120 or 144 Hz and nothing judders when frames come unevenly). Three paces:
       hot   something moves (a hop, a drag, a throw, darts, slime, the cursor in reach): every display frame;
       calm  Gloo only breathes, glances about and ripples its puddle: CALM_FPS, sub-pixel steps you can't see;
       rest  nobody has touched anything for SETTLE_MS (or reduced motion is on): Gloo's idle life eases out and the
             loop stops drawing. The simulation still ticks every REST_MS (Gloo can still decide to wander off), and
             draws only when what you'd see changes (a blink, a new expression).
     Any input wakes it on the very next frame. A hidden window gets no frames at all. Bookkeeping (reminders,
     saving) runs on its own timer, not per frame. */
  const CALM_FPS = 30,
    SETTLE_MS = 30000,
    REST_MS = 250,
    MAX_DT = 0.1, // a hitch is simulated as at most this much time: no teleporting, no spiral of extra steps
    RESUME_DT = 0.6; // a longer gap means the loop was asleep (hidden window, system sleep): pick up as if no time passed
  const Loop = { raf: 0, timer: 0, last: 0, mode: 'hot', vsync: 1000 / 60, inputAt: performance.now(), fp: '', perf: null };
  function simulate(now) {
    const gap = (now - Loop.last) / 1000;
    const dt = !Loop.last || gap > RESUME_DT ? 1 / 60 : Math.min(Loop.mode === 'rest' ? RESUME_DT : MAX_DT, Math.max(0, gap));
    if (Loop.last && gap > 0 && gap < 0.05 && Loop.mode === 'hot') Loop.vsync += (Math.min(gap * 1000, 34) - Loop.vsync) * 0.05;
    Loop.last = now;
    if (dt > 0) {
      const n = Math.ceil(dt * 120 - 1e-6),
        h = dt / n;
      for (let i = 0; i < n; i++) step(h);
    }
    return dt;
  }
  function schedule() {
    if (Loop.raf || Loop.timer || document.hidden) return; // hidden (Hide for 30 min): no frames at all
    if (Loop.mode === 'hot') Loop.raf = requestAnimationFrame(frame);
    else if (Loop.mode === 'calm') {
      // wake half a display frame before the calm frame is due, then let rAF line it up with the display
      const wait = Math.max(0, 1000 / CALM_FPS - Loop.vsync / 2 - (performance.now() - Loop.last));
      Loop.timer = setTimeout(() => {
        Loop.timer = 0;
        Loop.raf = requestAnimationFrame(frame);
      }, wait);
    } else Loop.timer = setTimeout(restTick, REST_MS);
  }
  // resting: keep Gloo's mind and body ticking without drawing, until something visible changes
  function restTick() {
    Loop.timer = 0;
    try {
      simulate(performance.now());
      if (restless() || !restOK() || goo.fingerprint() !== Loop.fp) Loop.mode = 'calm';
    } finally {
      if (Loop.mode === 'rest' || document.hidden) schedule();
      else Loop.raf = requestAnimationFrame(frame); // draw the change right away
    }
  }
  // present: the call comes from your input (not just from something Gloo did), so idle life comes back
  function wake(present) {
    if (present) {
      Loop.inputAt = performance.now();
      if (!SW.reduceMotion) goo.ambientTarget = 1;
    }
    if (Loop.timer) {
      clearTimeout(Loop.timer);
      Loop.timer = 0;
      // a calm frame or rest tick was pending: catch the simulation up first, so the next frame starts from now
      if (!Loop.raf) simulate(performance.now());
    }
    Loop.mode = 'hot';
    schedule();
  }
  host.wake = () => wake(false);
  // reduced motion switched (Settings or the computer's setting): settle or bring idle life back now, not at the next touch
  if (SW.A11y) SW.A11y.onChange(() => wake(false));
  // backgroundThrottling is off for the overlay, so Chromium won't stop the loop for us when the window hides
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return wake(false);
    cancelAnimationFrame(Loop.raf);
    clearTimeout(Loop.timer);
    Loop.raf = Loop.timer = 0;
  });
  // a new speech bubble goes straight to Gloo, before it fades in
  host.bubbleChanged = () => {
    bubbleUntil = performance.now() + 600;
    SW.UI.placeBubble(goo.x, goo.top - 6, W);
    wake(false);
  };
  // anything you do can start motion: answer it on the very next frame, not the next calm one
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'focus'])
    addEventListener(ev, () => wake(true), { capture: true, passive: true });
  function restless() {
    return (
      goo.restless() ||
      !!ball ||
      !!treat ||
      Strict.on ||
      inter.busy() ||
      playT > 0 ||
      !ART_READY() ||
      (SW.Guide && SW.Guide.open) ||
      (SW.Tour && SW.Tour.open)
    );
  }
  const ART_READY = () => !SW.GooArt || SW.GooArt.ready;
  // the overlay can rest: nothing on screen keeps counting (session timer pill, a card's countdown) and Gloo is still
  const restOK = () =>
    focus.mode === 'idle' && !SW.Cards.spec && !(SW.UI.bubbleEl && SW.UI.bubbleEl.classList.contains('on')) && goo.still();
  // DOM writes only when the value changes, so a calm frame never dirties style or layout
  const domCache = new WeakMap();
  function setIf(el, key, val, fn) {
    let m = domCache.get(el);
    if (!m) domCache.set(el, (m = {}));
    if (m[key] === val) return;
    m[key] = val;
    fn(val);
  }
  let bubbleUntil = 0;
  function frame(now) {
    Loop.raf = 0;
    try {
      draw(now);
    } finally {
      schedule(); // even after an error, so one bad frame can't stop Gloo for good (crashguard.js logs it)
    }
  }
  function draw(now) {
    const t0 = Loop.perf ? performance.now() : 0;
    const dt = simulate(now);
    // Gloo alone changes on most frames: then it goes on its own small canvas that follows it by transform, and the
    // full-screen canvas is only repainted when something else is on it (treat, ball, slime wall, a card's tether)
    const box = spriteBox(),
      c = ctx;
    if (stageDirty || !box || treat || ball || Strict.on) {
      c.setTransform(DPR, 0, 0, DPR, 0, 0);
      c.clearRect(0, 0, W, H);
      stageDirty = false;
    }
    if (treat || ball || Strict.on) stageDirty = true;
    if (treat) SW.drawFood(c, treat.item, treat.x, treat.y, 13 * goo.scale);
    if (ball) {
      c.save();
      c.translate(ball.x, ball.y);
      c.rotate(ball.rot);
      c.fillStyle = '#ff5d6a';
      c.beginPath();
      c.arc(0, 0, ball.r, 0, SW.TAU);
      c.fill();
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(0, 0, ball.r, -0.5, 0.9);
      c.lineTo(0, 0);
      c.fill();
      c.fillStyle = '#ffd23f';
      c.beginPath();
      c.arc(0, 0, ball.r, 2.2, 3.4);
      c.lineTo(0, 0);
      c.fill();
      c.strokeStyle = '#2a1b5c';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, ball.r, 0, SW.TAU);
      c.stroke();
      c.restore();
    }
    drawStrict(c, dt);
    if (box) {
      const g = gctx;
      g.setTransform(DPR, 0, 0, DPR, -box.x * DPR, -box.y * DPR);
      g.clearRect(box.x, box.y, Sprite.w, Sprite.h);
      goo.draw(g);
      goo.drawParts(g);
      Sprite.dirty = true;
    } else {
      if (Sprite.dirty) {
        gctx.setTransform(1, 0, 0, 1, 0, 0);
        gctx.clearRect(0, 0, gcv.width, gcv.height);
        Sprite.dirty = false;
      }
      stageDirty = true;
      goo.draw(c);
      goo.drawParts(c);
      SW.Cards.drawTether(c);
    }
    // DOM that follows Gloo: reads (sizes) happen inside place/placeBubble before their writes; nothing else writes first
    SW.Cards.place();
    const bub = SW.UI.bubbleEl;
    if (SW.Cards.open && bub.classList.contains('on')) bub.classList.remove('on');
    if (bub.classList.contains('on')) bubbleUntil = now + 600; // keep it following Gloo while it fades out
    if (now < bubbleUntil) SW.UI.placeBubble(goo.x, goo.top - 6, W);
    // writes only from here on
    if (box) setIf(gcv, 'tf', `translate(${box.x}px,${box.y}px)`, (v) => (gcv.style.transform = v));
    const pill = SW.Cards.pill,
      foc = focus.mode !== 'idle';
    setIf(pill, 'on', foc, (v) => pill.classList.toggle('on', v));
    if (foc) {
      setIf(
        pill,
        'text',
        (focus.mode === 'break' ? 'Break · ' : focus.mode === 'paused' ? 'Paused · ' : 'Focus session · ') + SW.fmtMMSS(focus.left),
        (v) => (pill.lastChild.textContent = v),
      );
      const pp = workRect ? { x: Math.max(8, workRect.x + 4), y: workRect.y > 34 ? workRect.y - 30 : workRect.y + 6 } : { x: 14, y: 12 };
      setIf(pill, 'tf', `translate(${pp.x}px,${pp.y}px)`, (v) => (pill.style.transform = v));
    }
    // idle life eases out only where it buys a resting loop: no session running, nothing on screen counting down
    const settle =
      SW.reduceMotion || (performance.now() - Loop.inputAt > SETTLE_MS && focus.mode === 'idle' && !SW.Cards.spec);
    goo.ambientTarget = settle ? 0 : 1;
    Loop.mode = restless() ? 'hot' : restOK() ? 'rest' : 'calm';
    if (Loop.mode === 'rest') Loop.fp = goo.fingerprint();
    if (Loop.perf) Loop.perf.push({ t: now, work: performance.now() - t0, mode: Loop.mode });
  }
  // bookkeeping: reminders, the check-in card and saving don't need frames (and keep working while Gloo is hidden)
  let ticks = 0;
  setInterval(() => {
    focus.tick();
    ticks++;
    if (ticks % 2 === 0) {
      tasks.check();
      d.lastSeen = Date.now();
    }
    if (ticks % 20 === 0) store.save();
    if (ticks >= 20 && ticks % 5 === 0)
      SW.Cards.maybeCheckIn(performance.now() - lastMove < 90000 || (desk && performance.now() - lastPoll < 90000));
  }, 1000);
  addEventListener('beforeunload', () => {
    d.lastSeen = Date.now();
    store.save(true);
  });
  Loop.raf = requestAnimationFrame(frame);
  const away = Date.now() - (d.lastSeen || Date.now());
  // the hands-on guide: spotlights the real Gloo, menu and panel, and waits for you to try each part
  host.refreshInteractive = () => refreshInteractive();
  // "Let me read your screen" (from an AI answer): the screen permission, step by step
  if (desk && desk.platform === 'darwin')
    host.permScreen = () =>
      SW.PermCoach.run({ id: 'screen', label: 'Screen Recording' }, { name: d.name, refresh: refreshInteractive, done: () => {} });
  let guideDragged = false;

  host.guide = () =>
    (guideDragged = false) ||
    SW.Guide.start({
      d,
      store,
      goo,
      focus,
      platform: desk ? desk.platform : /Mac/.test(navigator.platform) ? 'darwin' : '',
      menuOpen: () => menu.classList.contains('on'),
      showMenu: () => showMenu(goo.x - goo.r * 0.5, goo.y - goo.r * 0.6),
      hideMenu: () => hideMenu(),
      dragged: () => guideDragged,
      plan: () => SW.Cards.plan,
      strict: () => !!d.settings.guard && d.settings.lock === 'strict' && !!desk,
      strictOn: () => Strict.on && Strict.phase !== 'melt',
      trayPos: desk && desk.trayPos ? () => desk.trayPos() : null,
      refresh: () => refreshInteractive(),
      done: () => refreshInteractive(),
    });
  // the welcome tour: first run, from Settings, and offered once to people who had Gloo before it existed
  host.tour = (again) =>
    SW.Tour.start({
      host,
      d,
      store,
      again: !!again,
      done: (next) => {
        syncState();
        guardSync();
        if (next === 'guide') return setTimeout(() => host.guide(), 500);
        if (next === 'plan') return setTimeout(() => SW.Cards.askPlan(), 400);
        if (!again) setTimeout(() => SW.UI.say(`Click me to plan a session. Right-click for more.`, 6000), 1200);
      },
    });
  if (!d.adopted) {
    brain.greet(0);
    setTimeout(() => host.tour(false), 600);
  } else {
    setTimeout(() => brain.greet(away), 900);
    // Had Gloo before the tour and guide existed: run them once, as soon as Gloo is idle with nothing else on screen.
    // Setup tour first if it was never done (it ends with "Show me around"), otherwise straight into the guide.
    if (!d.guideDone && !EMBED) {
      const tryStart = (n) => {
        if (d.guideDone || SW.Tour.open || SW.Guide.open) return;
        if (
          focus.mode !== 'idle' ||
          panelOpen ||
          (SW.Cards.spec && !['update', 'checkin'].includes(SW.Cards.spec.k)) ||
          !document.hasFocus
        ) {
          if (n < 60) setTimeout(() => tryStart(n + 1), 5000);
          return;
        }
        SW.Cards.hide();
        if (!d.tourDone) host.tour(true);
        else host.guide();
      };
      setTimeout(() => tryStart(0), 4000);
    }
  }
  window.__sw = { goo, brain, focus, tasks, store, showMenu, Strict, strictEngage, strictRelease, loop: Loop };
})(window.SW);

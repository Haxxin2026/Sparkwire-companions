/* Phone app: Gloo's room. Pet, feed, play, decorate, focus and plan — all saved on the device. */
(function (SW) {
  const cv = document.getElementById('room'),
    ctx = cv.getContext('2d');
  const store = SW.Store,
    d = store.load();
  SW.Sound.enabled = d.settings.sound;
  SW.Analytics.start('mobile');
  let W = 0,
    H = 0,
    DPR = 1,
    L = {};
  const goo = new SW.Gloo({ x: 200, y: 300 });
  goo.tint = d.tint;
  goo.wear = Object.assign({}, d.wear);
  const focus = new SW.Focus(store),
    tasks = new SW.Tasks(store);
  let ball = null,
    treat = null,
    playT = 0;
  const host = {
    platform: 'mobile',
    say: (t, ms) => SW.UI.say(t, ms),
    sound: (n) => SW.Sound.play(n),
    cursor: () => inter && inter.cursor(),
    bounds: () => ({ left: 0, right: W }),
    giveTreat,
    toy,
    snapshot,
    download,
    hideFor() {},
    event(kind) {
      if (kind === 'levelUp' || kind === 'find') hud();
    },
    permission() {
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    },
    reminderNote:
      'On phones, reminders pop up while this page is open (and as notifications if you allow them). Alarms that ring with the app closed need the planned native app.',
    styleChanged() {
      hud();
    },
    settingsChanged() {},
    holdStill: () => SW.Cards.open || SW.UI.isOpen(),
    openAI(provider, prompt) {
      window.open(
        provider === 'claude'
          ? 'https://claude.ai/new?q=' + encodeURIComponent(prompt)
          : 'https://chatgpt.com/?q=' + encodeURIComponent(prompt),
        '_blank',
        'noopener',
      );
    },
  };
  const brain = new SW.Brain(goo, store, host);
  let inter = null;

  /* ---------- layout ---------- */
  function resize() {
    DPR = Math.min(2.5, window.devicePixelRatio || 1);
    W = innerWidth;
    H = innerHeight;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    const s = SW.clamp(Math.min(W, H * 0.62) / 390, 0.8, 1.5);
    goo.setScale(s * 1.0);
    const ground = Math.round(Math.min(H * 0.8, H - 112));
    L = {
      s,
      wallB: Math.round(H * 0.6),
      ground,
      win: { x: W * 0.07, y: H * 0.12, w: Math.min(W * 0.38, 220), h: Math.min(H * 0.2, 170) },
      poster: { x: W * 0.62, y: H * 0.13, w: Math.min(W * 0.26, 150), h: Math.min(H * 0.16, 130) },
      shelf: { x: W * 0.52, y: H * 0.38, w: W * 0.42 },
      bed: { x: W * 0.2, y: ground },
      plant: { x: W * 0.9, y: ground - 4 },
      lamp: { x: W * 0.07, y: ground - 2 },
      rug: { x: W * 0.56, y: ground + 6 },
    };
    goo.ground = ground;
    goo.minX = 0;
    goo.maxX = W;
    goo.ceil = 60;
    if (!goo._placed) {
      goo.x = W * 0.55;
      goo.y = ground - goo.r;
      goo._placed = 1;
    }
  }
  addEventListener('resize', resize);
  resize();

  /* ---------- treats, ball, snapshot ---------- */
  function giveTreat(item) {
    treat = { item, x: SW.clamp(goo.x + SW.rand(-90, 90), 40, W - 40), y: 90, vy: 0, landed: false };
    SW.Sound.play('pop');
  }
  function toy() {
    if (!ball) ball = { x: SW.clamp(goo.x + 120, 40, W - 40), y: 100, vx: SW.rand(-120, 120), vy: 0, r: 16 * L.s, rot: 0 };
    else {
      ball.vy = -700;
      ball.vx = SW.rand(-300, 300);
    }
    playT = 14;
    brain.play();
    SW.Sound.play('boing');
  }
  function snapshot() {
    try {
      cv.toBlob(async (blob) => {
        const file = new File([blob], `${d.name}-moment.png`, { type: 'image/png' });
        SW.Analytics.track('share');
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: d.name });
            return;
          } catch (e) {}
        }
        download(file.name, blob);
        SW.UI.toast('Snapshot saved!');
      });
    } catch (e) {
      SW.UI.toast('Could not take a snapshot here.');
    }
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

  /* ---------- input ---------- */
  inter = SW.Interact(cv, goo, brain, {
    touch: true,
    onTap() {
      SW.Cards.tap();
    },
    pick(x, y) {
      if (ball && Math.hypot(x - ball.x, y - ball.y) < ball.r * 2.2)
        return {
          move(px, py) {
            ball.x = px;
            ball.y = Math.min(py, L.ground - ball.r);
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
      const b = L.bed;
      if (Math.abs(x - b.x) < 70 * L.s && Math.abs(y - b.y + 20 * L.s) < 40 * L.s) {
        brain.sleepNow();
        return;
      }
      const lp = L.lamp;
      if (Math.abs(x - lp.x) < 30 * L.s && y > lp.y - 190 * L.s && y < lp.y) {
        d.room.lamp = !d.room.lamp;
        store.save();
        SW.Sound.play('click');
        return;
      }
      const w = L.win;
      if (x > w.x && x < w.x + w.w && y > w.y && y < w.y + w.h) {
        goo.look = { x, y };
        brain.say('idleMobile');
        return;
      }

      if (y > L.wallB && !goo.held) {
        goo.walkTo(x, 160);
        goo.look = { x, y };
      }
    },
  });

  /* ---------- UI ---------- */
  const root = document.body;
  SW.UI.init({ root, platform: 'mobile', store, brain, goo, focus, tasks, host });
  SW.Cards.init({ root, platform: 'mobile', store, brain, goo, focus, tasks, host });
  SW.Cards.toastFn = (t) => SW.UI.toast(t);
  document.getElementById('dock').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) SW.UI.toggle(b.dataset.t);
  };
  document.getElementById('pill').onclick = () => SW.UI.toggle('focus');
  const timerEl = document.getElementById('timer');
  timerEl.onclick = () => SW.UI.open('focus');
  function hud() {
    document.getElementById('pname').textContent = d.name;
    document.getElementById('plvl').textContent = `${focus.minutesOn(0)} min focused today`;
    const av = document.querySelector('.pill .av');
    const T = SW.TINTS[d.tint];
    av.style.background = `radial-gradient(circle at 35% 30%,#fff,${T.c[1]} 35%,${T.c[2]} 70%,${T.c[3]})`;
  }
  hud();
  focus.on('change', hud);
  focus.on('start', (m) => brain.focusStart(m));
  focus.on('complete', (m) => {
    brain.focusEnd(true, m, true);
    notify('Focus session complete!', `${m} minutes done. ${d.name} is celebrating!`);
    hud();
  });
  focus.on('stop', () => brain.focusEnd(false));
  /* The phone can't block other apps, so Gloo does the next best things during a session:
     keeps the screen awake, and notices when you leave and come back. */
  let wake = null,
    leftAt = 0;
  async function wakeSync() {
    const want = focus.mode === 'focus' && !document.hidden;
    try {
      if (want && !wake && navigator.wakeLock) {
        wake = await navigator.wakeLock.request('screen');
        wake.addEventListener('release', () => (wake = null));
      } else if (!want && wake) {
        await wake.release();
        wake = null;
      }
    } catch (e) {
      wake = null;
    }
  }
  focus.on('change', wakeSync);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      leftAt = focus.mode === 'focus' ? Date.now() : 0;
      wakeSync();
      return;
    }
    wakeSync();
    const gone = leftAt ? (Date.now() - leftAt) / 1000 : 0;
    leftAt = 0;
    if (focus.mode !== 'focus' || gone < 20) return;
    const P = SW.Cards.plan;
    if (P && P.sess) P.sess.leaves = (P.sess.leaves || 0) + 1;
    store.save();
    const m = Math.max(1, Math.round(gone / 60));
    SW.Analytics.track('left_app', { min: m });
    goo.setExpr('surprised', 1.2);
    SW.Cards.show({
      k: 'welcomeback',
      bubble: true,
      title: 'Welcome back',
      text: `You left for ${gone < 60 ? 'under a minute' : m + ' minute' + (m === 1 ? '' : 's')} during your session.`,
      buttons: [
        {
          label: '5-min break',
          go: () => {
            focus.pause();
            focus.startBreak(5);
            SW.Cards.hide();
          },
        },
        { label: 'Back to it', primary: true, go: () => (P ? SW.Cards.showPlan() : SW.Cards.hide()) },
      ],
    });
  });
  // opened from the "Send to my phone" QR code on the computer
  if (/^#import=/.test(location.hash)) {
    const code = decodeURIComponent(location.hash.slice(8));
    history.replaceState(null, '', location.pathname + location.search);
    setTimeout(() => {
      SW.Cards.show({
        k: 'import',
        bubble: true,
        title: 'Bring Gloo from your computer?',
        text: 'Adds your tasks, plan and recent sessions to this phone. Your phone’s own settings stay the same.',
        buttons: [
          { label: 'Not now', go: () => SW.Cards.hide() },
          {
            label: 'Bring it over',
            primary: true,
            go: async () => {
              try {
                const r = await store.importCompact(code);
                SW.Cards.show({
                  k: 'import',
                  bubble: true,
                  title: 'Done',
                  text: `${r.sessions} sessions and ${r.tasks} tasks came over. Add this page to your Home Screen to keep Gloo handy.`,
                  buttons: [{ label: 'OK', primary: true, fit: true, go: () => location.reload() }],
                });
              } catch (e) {
                SW.Cards.show({
                  k: 'import',
                  bubble: true,
                  title: 'That didn’t work',
                  text: e.message,
                  buttons: [{ label: 'OK', primary: true, fit: true, go: () => SW.Cards.hide() }],
                });
              }
            },
          },
        ],
      });
    }, 1200);
  }
  const recovered = focus.recover(); // right away, before anything can start a new session
  setTimeout(() => {
    const r = recovered;
    if (r && r.kind === 'ended')
      SW.Cards.show({
        k: 'recovered',
        bubble: true,
        title: 'Your last session ended early',
        text: r.mins >= 1 ? `${r.mins} minute${r.mins === 1 ? '' : 's'} counted.` : 'The app was closed before the timer finished.',
        buttons: [{ label: 'OK', primary: true, fit: true, go: () => SW.Cards.hide() }],
        ttl: 20000,
      });
  }, 900);
  focus.on('breakEnd', () => {
    brain.breakEnd();
    notify('Break is over', 'Ready for another round?');
  });
  tasks.on('remind', (t) => {
    brain.remind(t);
    notify(`${d.name}: reminder`, t.text);
  });
  tasks.on('done', () => {
    brain.taskDone();
    hud();
  });
  tasks.on('wake', () => {
    brain.wakeRoutine();
    notify(`Good morning from ${d.name}!`, 'Time to get up.');
  });
  tasks.on('bed', () => {
    brain.bedRoutine();
    notify(`${d.name} is getting sleepy`, 'Bedtime soon.');
  });
  function notify(title, body) {
    try {
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted')
        new Notification(title, { body, icon: 'icon-192.png' });
    } catch (e) {}
  }

  /* ---------- drawing ---------- */
  const WALLS = {
    lavender: ['#efe8ff', '#e2d6ff'],
    mint: ['#e4faf1', '#cdf1e2'],
    peach: ['#fff0e6', '#ffdcc8'],
    night: ['#34316e', '#26245a'],
  };
  function sky() {
    const p = SW.partOfDay();
    return {
      morning: ['#bfe6ff', '#fff3c4'],
      afternoon: ['#8fd3ff', '#d9f1ff'],
      evening: ['#ff9a8b', '#ffd59e'],
      night: ['#1b1d4a', '#3a2f6e'],
    }[p];
  }
  function drawRoom(c) {
    const s = L.s,
      wl = WALLS[d.room.wall] || WALLS.lavender,
      night = SW.partOfDay() === 'night';
    let g = c.createLinearGradient(0, 0, 0, L.wallB);
    g.addColorStop(0, wl[0]);
    g.addColorStop(1, wl[1]);
    c.fillStyle = g;
    c.fillRect(0, 0, W, L.wallB);
    // wallpaper pattern
    c.save();
    c.globalAlpha = d.room.wall === 'night' ? 0.5 : 0.18;
    if (d.room.wall === 'mint') {
      c.fillStyle = '#7fd8b6';
      for (let x = 0; x < W; x += 34 * s) c.fillRect(x, 0, 10 * s, L.wallB);
    } else if (d.room.wall === 'night') {
      c.fillStyle = '#fff6c4';
      for (let i = 0; i < 40; i++) {
        const x = (((i * 97) % 100) / 100) * W,
          y = (((i * 53) % 100) / 100) * L.wallB;
        c.beginPath();
        c.arc(x, y, ((i % 3) + 1) * s, 0, SW.TAU);
        c.fill();
      }
    } else {
      c.fillStyle = d.room.wall === 'peach' ? '#ff9f7a' : '#9b7cff';
      for (let y = 16 * s; y < L.wallB; y += 36 * s)
        for (let x = ((y / (36 * s)) % 2) * 18 * s; x < W; x += 36 * s) {
          c.beginPath();
          c.arc(x, y, 3 * s, 0, SW.TAU);
          c.fill();
        }
    }
    c.restore();
    // window
    const w = L.win;
    const sk = sky();
    g = c.createLinearGradient(0, w.y, 0, w.y + w.h);
    g.addColorStop(0, sk[0]);
    g.addColorStop(1, sk[1]);
    c.fillStyle = '#fff';
    rr(c, w.x - 8 * s, w.y - 8 * s, w.w + 16 * s, w.h + 16 * s, 14 * s);
    c.fill();
    c.strokeStyle = '#2a1b5c';
    c.lineWidth = 2.5;
    c.stroke();
    c.fillStyle = g;
    rr(c, w.x, w.y, w.w, w.h, 8 * s);
    c.fill();
    if (night) {
      c.fillStyle = '#fff6c4';
      c.beginPath();
      c.arc(w.x + w.w * 0.72, w.y + w.h * 0.3, 14 * s, 0, SW.TAU);
      c.fill();
      c.fillStyle = sk[0];
      c.beginPath();
      c.arc(w.x + w.w * 0.68, w.y + w.h * 0.26, 12 * s, 0, SW.TAU);
      c.fill();
      c.fillStyle = '#fff';
      for (let i = 0; i < 7; i++) c.fillRect(w.x + (((i * 37) % 90) / 100) * w.w + 6, w.y + (((i * 23) % 60) / 100) * w.h + 6, 2, 2);
    } else {
      c.fillStyle = 'rgba(255,255,255,.9)';
      const cx = w.x + ((Date.now() / 400) % (w.w + 80)) - 40;
      cloud(c, cx, w.y + w.h * 0.35, 14 * s);
      cloud(c, cx - w.w * 0.55, w.y + w.h * 0.62, 10 * s);
      if (SW.partOfDay() !== 'evening') {
        c.fillStyle = '#ffd23f';
        c.beginPath();
        c.arc(w.x + w.w * 0.8, w.y + w.h * 0.25, 11 * s, 0, SW.TAU);
        c.fill();
      }
    }
    c.fillStyle = '#fff';
    c.fillRect(w.x + w.w / 2 - 3 * s, w.y, 6 * s, w.h);
    c.fillRect(w.x, w.y + w.h / 2 - 3 * s, w.w, 6 * s);
    c.fillStyle = '#ff9fc8';
    for (const sd of [0, 1]) {
      c.beginPath();
      const x0 = sd ? w.x + w.w + 10 * s : w.x - 10 * s;
      c.moveTo(x0, w.y - 12 * s);
      c.quadraticCurveTo(x0 + (sd ? -22 : 22) * s, w.y + w.h * 0.5, x0, w.y + w.h + 14 * s);
      c.lineTo(x0 + (sd ? 8 : -8) * s, w.y + w.h + 14 * s);
      c.lineTo(x0 + (sd ? 8 : -8) * s, w.y - 12 * s);
      c.fill();
    }
    c.fillStyle = '#c08a5a';
    c.fillRect(w.x - 18 * s, w.y - 16 * s, w.w + 36 * s, 5 * s);
    // poster
    const p = L.poster;
    c.save();
    c.translate(p.x + p.w / 2, p.y + p.h / 2);
    c.rotate(0.03);
    c.translate(-p.w / 2, -p.h / 2);
    c.fillStyle = d.room.poster === 'ratlab' ? '#2f2766' : d.room.poster === 'wave' ? '#dff4ff' : '#2a2a6a';
    rr(c, 0, 0, p.w, p.h, 6 * s);
    c.fill();
    c.strokeStyle = '#2a1b5c';
    c.lineWidth = 2.5;
    c.stroke();
    if (d.room.poster === 'stars') {
      c.fillStyle = '#ffd23f';
      for (let i = 0; i < 9; i++)
        star(c, ((((i * 37) % 90) + 5) / 100) * p.w, ((((i * 61) % 80) + 10) / 100) * p.h, (2 + (i % 3) * 1.6) * s);
      c.fillStyle = '#fff';
      c.font = `800 ${13 * s}px -apple-system,"Segoe UI",system-ui,sans-serif`;
      c.textAlign = 'center';
      c.fillText('DREAM BIG', p.w / 2, p.h - 10 * s);
    }
    if (d.room.poster === 'ratlab') {
      c.fillStyle = '#7dff9a';
      c.font = `800 ${17 * s}px -apple-system,"Segoe UI",system-ui,sans-serif`;
      c.textAlign = 'center';
      c.fillText('RAT LAB', p.w / 2, p.h * 0.85);
      c.fillStyle = '#c9bfff';
      c.beginPath();
      c.ellipse(p.w / 2, p.h * 0.45, p.w * 0.2, p.h * 0.17, 0, 0, SW.TAU);
      c.fill();
      c.beginPath();
      c.arc(p.w / 2 - p.w * 0.13, p.h * 0.27, p.w * 0.07, 0, SW.TAU);
      c.arc(p.w / 2 + p.w * 0.13, p.h * 0.27, p.w * 0.07, 0, SW.TAU);
      c.fill();
    }
    if (d.room.poster === 'wave') {
      c.fillStyle = '#4f8ef7';
      c.beginPath();
      c.moveTo(0, p.h);
      for (let x = 0; x <= p.w; x += 4) c.lineTo(x, p.h * 0.6 + Math.sin((x / p.w) * 7) * p.h * 0.12);
      c.lineTo(p.w, p.h);
      c.fill();
      c.fillStyle = '#ff9a5a';
      c.beginPath();
      c.arc(p.w * 0.7, p.h * 0.32, p.w * 0.12, 0, SW.TAU);
      c.fill();
    }
    c.restore();
    c.textBaseline = 'alphabetic';
    // floor
    g = c.createLinearGradient(0, L.wallB, 0, H);
    g.addColorStop(0, '#d9a877');
    g.addColorStop(1, '#b77f4f');
    c.fillStyle = g;
    c.fillRect(0, L.wallB, W, H - L.wallB);
    c.fillStyle = '#9b6a3e';
    c.fillRect(0, L.wallB, W, 6 * s);
    c.strokeStyle = 'rgba(120,70,30,.25)';
    c.lineWidth = 1.5;
    for (let y = L.wallB + 22 * s, k = 0; y < H; y += 26 * s, k++) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(W, y);
      c.stroke();
      for (let x = (k % 2) * 60 * s; x < W; x += 120 * s) {
        c.beginPath();
        c.moveTo(x, y - 26 * s);
        c.lineTo(x, y);
        c.stroke();
      }
    }
    // rug
    const r = L.rug;
    c.save();
    c.translate(r.x, r.y);
    if (d.room.rug === 'stripe') {
      c.fillStyle = '#7c5cff';
      rr(c, -W * 0.28, -14 * s, W * 0.56, 34 * s, 10 * s);
      c.fill();
      c.fillStyle = '#ffd23f';
      for (let k = -3; k <= 3; k++) c.fillRect(k * W * 0.07 - 4 * s, -14 * s, 8 * s, 34 * s);
    } else if (d.room.rug === 'cloud') {
      c.fillStyle = '#fff';
      for (const [x, rr2] of [
        [-0.18, 26],
        [0, 32],
        [0.18, 26],
        [-0.08, 22],
        [0.09, 22],
      ]) {
        c.beginPath();
        c.ellipse(x * W, 4 * s, rr2 * 1.6 * s, rr2 * 0.6 * s, 0, 0, SW.TAU);
        c.fill();
      }
    } else {
      c.fillStyle = '#ff9fc8';
      c.beginPath();
      c.ellipse(0, 4 * s, W * 0.27, 22 * s, 0, 0, SW.TAU);
      c.fill();
      c.strokeStyle = '#fff';
      c.lineWidth = 3 * s;
      c.setLineDash([8 * s, 6 * s]);
      c.beginPath();
      c.ellipse(0, 4 * s, W * 0.22, 15 * s, 0, 0, SW.TAU);
      c.stroke();
      c.setLineDash([]);
    }
    c.restore();
    // lamp
    const lp = L.lamp;
    c.fillStyle = '#4a3f8a';
    c.fillRect(lp.x - 2.5 * s, lp.y - 170 * s, 5 * s, 170 * s);
    c.beginPath();
    c.ellipse(lp.x, lp.y, 18 * s, 5 * s, 0, 0, SW.TAU);
    c.fill();
    c.fillStyle = d.room.lamp ? '#ffe28a' : '#d8cfa8';
    c.beginPath();
    c.moveTo(lp.x - 12 * s, lp.y - 196 * s);
    c.lineTo(lp.x + 12 * s, lp.y - 196 * s);
    c.lineTo(lp.x + 24 * s, lp.y - 166 * s);
    c.lineTo(lp.x - 24 * s, lp.y - 166 * s);
    c.closePath();
    c.fill();
    c.strokeStyle = '#2a1b5c';
    c.lineWidth = 2;
    c.stroke();
    // bed
    const b = L.bed;
    c.fillStyle = '#7c5cff';
    c.beginPath();
    c.ellipse(b.x, b.y - 8 * s, 62 * s, 22 * s, 0, 0, SW.TAU);
    c.fill();
    c.fillStyle = '#a78bff';
    c.beginPath();
    c.ellipse(b.x, b.y - 12 * s, 52 * s, 15 * s, 0, 0, SW.TAU);
    c.fill();
    c.fillStyle = '#fff';
    c.beginPath();
    c.ellipse(b.x - 34 * s, b.y - 20 * s, 18 * s, 9 * s, -0.2, 0, SW.TAU);
    c.fill();
    // plant
    const pl = L.plant;
    c.fillStyle = '#e07a4a';
    c.beginPath();
    c.moveTo(pl.x - 20 * s, pl.y - 34 * s);
    c.lineTo(pl.x + 20 * s, pl.y - 34 * s);
    c.lineTo(pl.x + 15 * s, pl.y);
    c.lineTo(pl.x - 15 * s, pl.y);
    c.closePath();
    c.fill();
    c.fillStyle = '#c4613a';
    c.fillRect(pl.x - 22 * s, pl.y - 38 * s, 44 * s, 7 * s);
    if (d.room.plant === 'cactus') {
      c.fillStyle = '#4caf6a';
      rr(c, pl.x - 9 * s, pl.y - 90 * s, 18 * s, 56 * s, 9 * s);
      c.fill();
      rr(c, pl.x - 24 * s, pl.y - 74 * s, 10 * s, 26 * s, 5 * s);
      c.fill();
      rr(c, pl.x + 13 * s, pl.y - 80 * s, 10 * s, 22 * s, 5 * s);
      c.fill();
      c.fillStyle = '#ff6fb5';
      c.beginPath();
      c.arc(pl.x, pl.y - 92 * s, 5 * s, 0, SW.TAU);
      c.fill();
    } else if (d.room.plant === 'shroom') {
      for (const [dx, hh, col] of [
        [-10, 46, '#b47cff'],
        [8, 60, '#7dd3ff'],
        [0, 34, '#ff8fc8'],
      ]) {
        c.fillStyle = '#f3ecff';
        c.fillRect(pl.x + dx * s - 2 * s, pl.y - (34 + hh) * s, 4 * s, hh * s);
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 12;
        c.fillStyle = col;
        c.beginPath();
        c.ellipse(pl.x + dx * s, pl.y - (34 + hh) * s, 12 * s, 8 * s, 0, Math.PI, 0);
        c.fill();
        c.restore();
      }
    } else {
      c.strokeStyle = '#3f9a4a';
      c.lineWidth = 3 * s;
      for (let k = -3; k <= 3; k++) {
        c.beginPath();
        c.moveTo(pl.x, pl.y - 34 * s);
        c.quadraticCurveTo(pl.x + k * 10 * s, pl.y - 70 * s, pl.x + k * 16 * s, pl.y - (50 + (3 - Math.abs(k)) * 12) * s);
        c.stroke();
        c.fillStyle = '#5cc46a';
        c.beginPath();
        c.ellipse(pl.x + k * 16 * s, pl.y - (50 + (3 - Math.abs(k)) * 12) * s, 8 * s, 4 * s, k * 0.4, 0, SW.TAU);
        c.fill();
      }
    }
  }
  function lighting(c) {
    const night = SW.partOfDay() === 'night' || (SW.partOfDay() === 'evening' && SW.hourNow() > 19);
    if (night) {
      c.fillStyle = 'rgba(20,16,70,.38)';
      c.fillRect(0, 0, W, H);
    }
    if (d.room.lamp) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      const lp = L.lamp,
        s = L.s;
      const g = c.createRadialGradient(lp.x, lp.y - 180 * s, 5, lp.x + 60 * s, lp.y - 60 * s, 260 * s);
      g.addColorStop(0, `rgba(255,210,120,${night ? 0.4 : 0.18})`);
      g.addColorStop(1, 'rgba(255,210,120,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      c.restore();
    }
  }
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function cloud(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, SW.TAU);
    c.arc(x + r, y - r * 0.4, r * 0.9, 0, SW.TAU);
    c.arc(x + r * 1.9, y, r * 0.8, 0, SW.TAU);
    c.fill();
  }
  function star(c, x, y, r) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr2 = i % 2 ? r * 0.45 : r,
        a = (i / 10) * SW.TAU - Math.PI / 2;
      c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
    }
    c.fill();
  }
  function drawBall(c) {
    if (!ball) return;
    c.save();
    c.translate(ball.x, ball.y);
    c.fillStyle = 'rgba(30,10,70,.18)';
    c.beginPath();
    c.ellipse(0, L.ground - ball.y + 2, ball.r, ball.r * 0.25, 0, 0, SW.TAU);
    c.fill();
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

  /* ---------- simulation ---------- */
  function step(dt) {
    focus.tick();
    // study happens at the desk spot
    if (brain.studying && !goo.held && brain.act === 'study' && Math.abs(goo.x - W * 0.62) > 14 && goo.onGround && goo.walkTarget == null)
      goo.walkTo(W * 0.62, 140);
    // sleep goes to the bed
    if (brain.act === 'sleep' && !goo.held && Math.abs(goo.x - L.bed.x) > 14 && goo.onGround) {
      goo.walkTo(L.bed.x, 90);
    }
    // treats fall, Gloo goes to eat them
    if (treat) {
      if (!treat.landed) {
        treat.vy += 1400 * dt;
        treat.y += treat.vy * dt;
        if (treat.y > L.ground - 12) {
          treat.y = L.ground - 12;
          treat.landed = true;
          SW.Sound.play('land');
          goo.look = { x: treat.x, y: treat.y };
          if (brain.act === 'sleep') brain.wakeUp(false);
        }
      } else if (!goo.held && brain.act !== 'eat') {
        if (Math.abs(goo.x - treat.x) > goo.r * 0.6) goo.walkTo(treat.x, 200);
        else {
          brain.feed(treat.item);
          treat = null;
        }
      }
    }
    // ball physics and play
    if (ball && !ball.held) {
      ball.vy += 1600 * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.rot += (ball.vx * dt) / ball.r;
      if (ball.y > L.ground - ball.r) {
        ball.y = L.ground - ball.r;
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
        const nx = dx / (dist || 1),
          ny = dy / (dist || 1);
        ball.x = goo.x + nx * (goo.r + ball.r);
        ball.y = Math.min(ball.y, goo.y + ny * (goo.r + ball.r));
        ball.vx = nx * 420 + goo.vx * 0.6;
        ball.vy = Math.min(ball.vy, -260 + goo.vy * 0.4);
        goo.impulse(0.8);
        SW.Sound.play('boing');
        if (SW.chance(0.3)) goo.setExpr('excited', 0.8);
      }
      if (playT > 0 && !goo.held && brain.act !== 'eat' && brain.act !== 'sleep' && !brain.studying) {
        playT -= dt;
        goo.look = { x: ball.x, y: ball.y };
        if (Math.abs(dx) > 20) goo.walkTo(ball.x - Math.sign(dx) * 6, 230);
      }
    }
    goo.update(dt);
    brain.update(dt);
  }
  let last = performance.now(),
    acc = 0,
    checkT = 0,
    ciT = 30;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= 1 / 120) {
      step(1 / 120);
      acc -= 1 / 120;
    }
    checkT -= dt;
    if (checkT <= 0) {
      checkT = 2;
      tasks.check();
      d.lastSeen = Date.now();
      store.save();
    }
    const c = ctx;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawRoom(c);
    if (treat) SW.drawFood(c, treat.item, treat.x, treat.y, 13 * L.s);
    drawBall(c);
    goo.draw(c);
    goo.drawParts(c);
    lighting(c);
    // bubble and cards follow Gloo
    SW.Cards.place();
    if (SW.Cards.open) SW.UI.bubbleEl.classList.remove('on');
    SW.UI.placeBubble(goo.x, goo.top - 6, W);
    ciT -= dt;
    if (ciT <= 0) {
      ciT = 5;
      SW.Cards.maybeCheckIn(Date.now() - brain.lastInput < 120000);
    }
    timerEl.classList.toggle('on', focus.mode !== 'idle');
    if (focus.mode !== 'idle') timerEl.textContent = (focus.mode === 'break' ? 'Break ' : '') + SW.fmtMMSS(focus.left);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  const away = Date.now() - (d.lastSeen || Date.now());
  if (!d.adopted)
    SW.UI.adopt(() => {
      hud();
      brain.greet(0);
      SW.UI.say(`Hi! I’m ${d.name}! Tap me, rub me, or hold me to pick me up.`, 6000);
    });
  else setTimeout(() => brain.greet(away), 700);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__sw = { goo, brain, focus, tasks, store, step, L: () => L };
})(window.SW);

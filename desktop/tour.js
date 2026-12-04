/* Gloo — the welcome tour. Runs the first time Gloo opens (and from Settings → "Take the tour").
   It explains Gloo in a few screens and sets everything up on the way: the name, the Mac permissions, how strict
   to be and what to block, the free AI (its download starts here and keeps going in the background), and the phone.
   Every step can be skipped; nothing here is required to use Gloo. */
(function (SW) {
  const E = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ICON = 'icon.png';
  const GB = 1024 ** 3;

  const Tour = {
    open: false,
    start(opts) {
      if (this.open) return;
      const o = (this.o = Object.assign({ again: false, done: null }, opts)),
        d = o.d;
      this.open = true;
      this.i = 0;
      this.steps = [
        // only what needs setting up; the walkthrough after it shows the rest (phone is in Settings)
        'welcome',
        o.host.perms ? 'perms' : null,
        'strict',
        o.host.ai && o.host.ai.setup ? 'ai' : null,
        'ready',
      ].filter(Boolean);
      this.el = document.createElement('div');
      this.el.className = 'sw-adopt sw-tour'; // .sw-adopt keeps the overlay clickable while the tour is up
      this.el.innerHTML = `<div class="tr-card" role="dialog" aria-modal="true"><div class="tr-art"></div><div class="tr-main"><div class="tr-body"></div>
        <div class="tr-foot"><div class="tr-dots">${this.steps.map(() => '<i></i>').join('')}</div><div class="tr-btns"></div></div></div></div>`;
      SW.UI.root.appendChild(this.el);
      o.host.panelChanged && o.host.panelChanged(true);
      this.onKey = (e) => {
        if (e.key === 'Enter' && !e.repeat && !e.target.closest('button')) {
          const b = this.el.querySelector('.tr-btns .pri');
          if (b && !b.disabled) b.click();
        }
      };
      addEventListener('keydown', this.onKey);
      SW.Analytics.track('tour_start', { again: !!o.again });
      this.show();
    },
    finish(skipped) {
      clearInterval(this.poll);
      if (this.aiFn && this.o.host.ai) this.o.host.ai.offSetup(this.aiFn);
      removeEventListener('keydown', this.onKey);
      // fade the tour out instead of cutting it; it stops taking clicks right away
      const el = this.el,
        gone = () => el.remove();
      el.classList.add('out');
      if (getComputedStyle(el).animationName === 'none') gone();
      else {
        el.addEventListener('animationend', (e) => e.target === el && gone());
        setTimeout(gone, 600); // in case animationend never comes (hidden window)
      }
      this.open = false;
      const d = this.o.d;
      d.tourDone = Date.now();
      this.o.store.save(true);
      SW.Analytics.track('tour_end', { at: this.steps[this.i], skipped: !!skipped });
      this.o.host.panelChanged && this.o.host.panelChanged(false);
      this.o.host.settingsChanged && this.o.host.settingsChanged('guard');
      this.o.done && this.o.done(this.next);
    },
    go(di) {
      clearInterval(this.poll);
      this.i = Math.max(0, Math.min(this.steps.length - 1, this.i + di));
      this.show();
    },
    show() {
      const k = this.steps[this.i],
        S = this['s_' + k].call(this);
      this.el.querySelector('.tr-art').innerHTML = S.art || '';
      this.el.querySelector('.tr-art').className = 'tr-art ' + (S.artCls || '');
      const body = this.el.querySelector('.tr-body');
      body.innerHTML = `<div class="tr-step">${this.i + 1} of ${this.steps.length}</div><h2>${E(S.title)}</h2>${S.body || ''}`;
      // replay the slide-in on every step (a CSS animation only plays once per element otherwise)
      body.classList.remove('in');
      void body.offsetWidth;
      body.classList.add('in');
      this._shownAt = performance.now();
      this.el.querySelectorAll('.tr-dots i').forEach((dot, j) => (dot.className = j === this.i ? 'on' : j < this.i ? 'past' : ''));
      const btns = this.el.querySelector('.tr-btns');
      btns.innerHTML = '';
      const add = (label, cls, fn) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.className = cls || '';
        // the second click of a double-click would land on the next step's button: ignore clicks right after a step appears
        b.onclick = (e) => {
          if (performance.now() - this._shownAt < 250) return;
          fn(e);
        };
        btns.appendChild(b);
        return b;
      };
      if (this.i > 0 && k !== 'ready') add('Back', 'ghost', () => this.go(-1));
      else if (this.i === 0 && this.o.again) add('Close', 'ghost', () => this.finish(true));
      (S.buttons || [{ label: 'Continue', primary: true, go: () => this.go(1) }]).forEach((b) =>
        add(b.label, b.primary ? 'pri' : '', b.go),
      );
      S.after && S.after(this.el.querySelector('.tr-body'));
      const f = this.el.querySelector('.tr-body input, .tr-btns .pri');
      f && f.focus({ preventScroll: true });
    },

    /* ---------- the steps ---------- */
    s_welcome() {
      const d = this.o.d;
      return {
        art: `<img class="tr-goo" src="${ICON}" alt="">`,
        title: this.o.again ? `Hi again, I'm ${d.name}` : 'Meet your study buddy',
        body: `<p>I sit at the bottom of your screen while you work. I help you plan, keep you off distractions, and help when you get stuck.</p>
          <label class="tr-field">Name me<input data-name value="${E(d.name || 'Gloo')}" maxlength="16" spellcheck="false"></label>
          <p class="tr-fine">Everything stays on this computer.</p>`,
        buttons: [
          {
            label: 'Continue',
            primary: true,
            go: () => {
              const v = (this.el.querySelector('[data-name]').value || '').trim() || 'Gloo';
              d.name = v.slice(0, 16);
              if (!d.adopted) {
                d.adopted = true;
                d.adoptedAt = Date.now();
                SW.Analytics.track('adopt', { renamed: v !== 'Gloo' });
              }
              this.o.store.save(true);
              SW.UI.renderHead && SW.UI.renderHead();
              this.go(1);
            },
          },
        ],
      };
    },
    s_how() {
      const d = this.o.d,
        row = (n, t, s) => `<li><b>${n}</b><div><strong>${t}</strong><span>${s}</span></div></li>`;
      return {
        art: `<div class="tr-mini"><div class="tr-bubble">What are you working on?</div><img class="tr-goo sm" src="${ICON}" alt=""></div>`,
        title: 'How it works',
        body: `<ol class="tr-how">
          ${row(1, 'Tell me what you’re working on', `Click ${E(d.name)} and type it. I break it into small steps and start a timer.`)}
          ${row(2, 'I keep you on it', 'If you drift to YouTube, TikTok or games during a session, I bring you back. Music is fine.')}
          ${row(3, 'Stuck? I notice', 'If you stop typing for a while, I check in and can give you ideas, without writing it for you.')}
        </ol>`,
      };
    },
    s_slime() {
      return {
        artCls: 'wide',
        art: `<div class="tr-browser"><div class="tr-bar"><i></i><i></i><i></i><span>youtube.com</span></div>
          <div class="tr-page"><div class="tr-vid"></div><div class="tr-line"></div><div class="tr-line s"></div>
          <div class="tr-slime"></div><div class="tr-lock"><strong>Back to work</strong><span>“History essay” is waiting.</span><em>Close it</em></div></div></div>`,
        title: 'This is what drifting looks like',
        body: `<p>During a session, open a distraction and slime covers it. A few seconds later I close that tab and put you back on your work.</p>
          <p>You get two short breaks per session. Everything else waits until the timer ends.</p>`,
      };
    },
    s_perms() {
      const H = this.o.host;
      const draw = (st) => {
        const list = this.el && this.el.querySelector('.tr-perms');
        if (!list) return;
        list.innerHTML = st.items
          .map(
            (
              it,
              j,
            ) => `<li class="${it.ok ? 'ok' : ''}"><div><strong>${E(it.id === 'accessibility' ? 'See which app is in front' : it.id === 'screen' ? 'Read my work when I ask for help' : it.label)}</strong>
            <span>${it.id === 'accessibility' ? 'So I can tell your doc from YouTube' : it.id === 'screen' ? 'Optional. Lets the AI see what you’re working on' : it.ok ? 'I can see which tab is open' : it.running ? 'So I can see which tab is open' : 'Open ' + E(it.label) + ' first, then allow it'}</span></div>
            ${it.ok ? '<em>Allowed</em>' : `<button data-perm="${j}">Allow</button>`}</li>`,
          )
          .join('');
        list.querySelectorAll('[data-perm]').forEach(
          (b) =>
            (b.onclick = async () => {
              const it = st.items[+b.dataset.perm];
              if (SW.PermCoach) {
                // step by step, with the tour tucked away so System Settings can be clicked
                clearInterval(this.poll);
                return SW.PermCoach.run(it, {
                  name: this.o.d.name,
                  hide: this.el,
                  refresh: H.refreshInteractive,
                  done: () => {
                    last = '';
                    refresh();
                    this.poll = setInterval(refresh, 1500);
                  },
                });
              }
              const r = await H.perms.request(it.id);
              if (r && r.needOpen) SW.UI.toast(`Open ${it.label} first, then tap Allow again`);
              refresh();
            }),
        );
        const pri = this.el.querySelector('.tr-btns .pri');
        if (pri) pri.textContent = st.ok ? 'Continue' : 'Skip for now';
      };
      let last = '';
      const refresh = async () => {
        if (!this.open || this.steps[this.i] !== 'perms') return;
        const st = await H.perms.status(),
          key = JSON.stringify(st);
        if (key !== last) {
          last = key;
          draw(st);
        }
      };
      return {
        art: `<div class="tr-shield">${SW.icon('key', 54)}</div>`,
        title: 'Let me see what’s in front',
        body: `<p>macOS asks you to allow this once. I only look at the app and tab in front, only during focus, and nothing is saved.</p><ul class="tr-perms"><li class="wait">Checking…</li></ul>`,
        buttons: [{ label: 'Skip for now', primary: true, go: () => this.go(1) }],
        after: () => {
          refresh();
          this.poll = setInterval(refresh, 1500);
        },
      };
    },
    s_strict() {
      const s = this.o.d.settings,
        chip = (k, label) =>
          `<label class="tr-chip"><input type="checkbox" data-block="${k}" ${s[k] !== false ? 'checked' : ''}><span>${label}</span></label>`,
        tile = (v, t, sub) =>
          `<button class="tr-tile ${s.lock === v ? 'on' : ''}" data-lock="${v}"><strong>${t}</strong><span>${sub}</span></button>`;
      // new people start on strict (it's what Gloo is for); taking the tour again keeps what you chose
      if (!this.o.again && !this.lockSet) s.lock = 'strict';
      this.lockSet = true;
      return {
        art: `<div class="tr-mode ${s.lock === 'strict' ? 'strict' : ''}"><img class="tr-goo sm" src="${ICON}" alt=""><div class="tr-mode-card"></div></div>`,
        title: 'How strict should I be?',
        body: `<div class="tr-tiles">${tile('strict', 'Lock me in', 'Slime covers distractions and takes you back. Best if you get pulled in easily.')}${tile(
          'nudge',
          'Just remind me',
          'A small note when you drift. You decide what to do.',
        )}</div>
          <div class="tr-sub">Block during focus</div>
          <div class="tr-chips">${chip('blockSocial', 'Social media')}${chip('blockVideo', 'Video and streaming')}${chip('blockGames', 'Games')}${chip('blockChat', 'Messaging')}</div>
          <label class="tr-chip music"><input type="checkbox" data-block="allowMusic" ${s.allowMusic !== false ? 'checked' : ''}><span>Allow music (Spotify, Apple Music)</span></label>`,
        after: (body) => {
          const art = this.el.querySelector('.tr-mode'),
            paint = () => {
              art.classList.toggle('strict', s.lock === 'strict');
              art.querySelector('.tr-mode-card').textContent =
                s.lock === 'strict' ? 'Back to work. Closing YouTube in 5…' : 'That’s YouTube. Back to your essay?';
            };
          paint();
          body.querySelectorAll('[data-lock]').forEach(
            (b) =>
              (b.onclick = () => {
                s.lock = b.dataset.lock;
                body.querySelectorAll('[data-lock]').forEach((x) => x.classList.toggle('on', x === b));
                paint();
              }),
          );
          body.querySelectorAll('[data-block]').forEach((c) => (c.onchange = () => (s[c.dataset.block] = c.checked)));
        },
        buttons: [
          {
            label: 'Continue',
            primary: true,
            go: () => {
              s.guard = true; // the tour is where blocking gets turned on
              this.o.store.save();
              this.o.host.settingsChanged && this.o.host.settingsChanged('lock');
              this.go(1);
            },
          },
        ],
      };
    },
    s_ai() {
      const A = this.o.host.ai,
        gb = (n) => (n / GB).toFixed(1);
      // the buttons are [Skip, Download it]; once it's downloading or ready they become [Continue]
      const settle = () => {
        const bs = [...this.el.querySelectorAll('.tr-btns button:not(.ghost)')];
        if (bs.length < 2) return; // already just [Continue]
        bs[0].remove();
        bs[1].textContent = 'Continue';
        bs[1].className = 'pri';
        bs[1].onclick = () => this.go(1);
      };
      const paint = (st, p) => {
        const box = this.el && this.el.querySelector('.tr-ai');
        if (!box || this.steps[this.i] !== 'ai') return;
        if (st && st.running && st.model) {
          box.innerHTML = `<div class="tr-ready">${SW.icon('star', 18)}<span>AI help is ready (${E(st.model)})</span></div>`;
          return settle();
        }
        if (p && p.phase === 'error') {
          box.innerHTML = `<div class="tr-err">${E(p.text)}</div>`;
          const main = this.el.querySelector('.tr-btns .pri');
          if (main) ((main.textContent = 'Try again'), (main.onclick = begin));
          return;
        }
        if (p || (st && st.setup && st.setup.busy)) {
          p = p || st.setup.last || { pct: 0, text: 'Getting ready…' };
          // keep the same bar between progress events so it eases forward instead of being rebuilt
          if (!box.querySelector('.tr-pbar'))
            box.innerHTML = `<div class="sw-bar tr-pbar"><i style="--p:${Math.min(100, p.pct || 0)}"></i></div>
            <div class="tr-fine tr-ptext"></div>
            <p class="tr-fine">You can continue. It keeps downloading in the background.</p>`;
          box.querySelector('.tr-pbar i').style.setProperty('--p', Math.min(100, p.pct || 0));
          box.querySelector('.tr-ptext').textContent = `${p.text || 'Getting ready…'}${p.total ? ` ${gb(p.done || 0)} of ${gb(p.total)} GB` : ''}`;
          return settle();
        }
        box.innerHTML = `<p class="tr-fine">One download, about ${st && st.setup ? st.setup.gb : 3.5} GB. On school Wi-Fi it can take a few minutes, and you can keep going while it does.</p>`;
      };
      const begin = () => {
        SW.Analytics.track('ai_setup_start', { from: 'tour' });
        paint(null, { phase: 'start', pct: 0, text: 'Getting ready…' });
        A.setup().then((r) => {
          if (r && r.ok) {
            if (this.open && this.steps[this.i] === 'ai') A.status(true).then((st) => paint(st));
            // you've already moved on: say so with a small note later
            else
              SW.Cards.show({
                k: 'aiready',
                bubble: true,
                title: 'AI help is ready',
                text: 'Ask me anything when you’re stuck. It all stays on this computer.',
                ttl: 9000,
                buttons: [],
              });
          }
        });
      };
      if (this.aiFn) A.offSetup(this.aiFn);
      this.aiFn = (p) => p.phase !== 'done' && paint(null, p);
      A.onSetup(this.aiFn);
      return {
        art: `<div class="tr-mini"><div class="tr-bubble">What made you pick this topic? Start there.</div><img class="tr-goo sm" src="${ICON}" alt=""></div>`,
        title: 'Free AI help, on your computer',
        body: `<p>When you’re stuck, I can give you ideas and questions to get you moving. The AI runs on your own computer: it’s free, works offline, and nothing you write leaves it.</p><div class="tr-ai"></div>`,
        buttons: [
          { label: 'Skip', go: () => this.go(1) },
          { label: 'Download it', primary: true, go: () => begin() },
        ],
        after: () => A.status(true).then((st) => paint(st)),
      };
    },
    s_phone() {
      return {
        art: `<div class="tr-qr"><span class="tr-fine">Loading…</span></div>`,
        title: 'Take it on your phone',
        body: `<p>Point your phone’s camera at the code. Gloo opens on your phone with your tasks and plan, so you can focus away from your desk too.</p>
          <p class="tr-fine">No app store, no account. You can do this later from Settings.</p>`,
        after: async () => {
          const tag = await this.o.host.phoneQRTag();
          const box = this.el.querySelector('.tr-qr');
          if (box && this.steps[this.i] === 'phone') box.innerHTML = tag;
        },
      };
    },
    s_ready() {
      const d = this.o.d,
        s = d.settings;
      return {
        art: `<img class="tr-goo happy" src="${ICON}" alt="">`,
        title: 'Set up. Now let’s try it',
        body: `<p>Five quick steps on your real screen: open ${E(d.name)}’s menu and start your first session. About 30 seconds.</p>
          <p class="tr-fine">${s.lock === 'strict' ? 'Strict mode is on: distractions get slimed during focus.' : 'You’ll get reminders when you drift during focus.'} Change it any time in Settings.</p>`,
        buttons: [
          {
            label: 'Skip',
            go: () => {
              this.next = null;
              this.finish();
            },
          },
          {
            label: 'Show me around',
            primary: true,
            go: () => {
              this.next = 'guide';
              this.finish();
            },
          },
        ],
      };
    },
  };
  SW.Tour = Tour;
})(window.SW);

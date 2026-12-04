/* Gloo's action cards: small glass cards that pop up next to Gloo for the focus flow —
   "What are we working on?" → plan + timer → check-ins → "A quick detour?" → "Done! Take a break?" —
   plus the hand-off to the user's own Claude or ChatGPT. */
(function (SW) {
  const E = SW.esc;
  // plan building, splitting and hints live in core/plans.js; when to ask "stuck?" lives in core/coach.js
  const { cap, objOf } = SW.Plans;
  const planFrom = (text, preset) => SW.Plans.planFrom(text, preset, SW.extractTime);

  let lastInput = 0;
  addEventListener('keydown', () => (lastInput = performance.now()), true);
  addEventListener('pointerdown', () => (lastInput = performance.now()), true);

  const Cards = {
    el: null,
    spec: null,
    tether: null,
    snoozeUntil: 0,
    lastCheck: Date.now(),
    init(o) {
      Object.assign(this, o);
      this.d = this.store.data;
      // what each finished session remembers for the stats view
      this.focus.meta = () => {
        const P = this.d.plan;
        if (!P || !P.sess || (this.focus.mode !== 'focus' && this.focus.mode !== 'paused')) return {};
        const t = P.sess.work + P.sess.away + P.sess.distract;
        return {
          goal: P.goal,
          steps: P.steps.length,
          stepsDone: P.steps.filter((x) => x.done).length,
          focusPct: t > 30 ? Math.round((P.sess.work / t) * 100) : undefined,
          stuck: (this._st && this._st.asks) || 0,
          leaves: P.sess.leaves || undefined,
        };
      };
      this.el = document.createElement('div');
      this.el.className = 'sw-acard';
      this.el.setAttribute('role', 'dialog');
      this.el.setAttribute('aria-labelledby', 'sw-acard-t');
      this.root.appendChild(this.el);
      this.pill = document.createElement('div');
      this.pill.className = 'sw-pill';
      this.pill.innerHTML = '<i aria-hidden="true"></i>Focus session';
      this.root.appendChild(this.pill);
      this.el.addEventListener('click', (e) => this.onClick(e));
      // place() runs every frame: keep the card's size cached so it never forces a layout, re-measure only when it changes
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => (this._sz = null)).observe(this.el);
      this.el.addEventListener('keydown', (e) => {
        if (e.repeat) return; // a held key must not click through several cards
        // a plan step's tick box works like a checkbox: Space or Enter ticks it
        if ((e.key === ' ' || e.key === 'Enter') && e.target.matches && e.target.matches('.bx')) {
          e.preventDefault();
          e.target.click();
          return;
        }
        // Enter in a text box presses the main button; on any other button it presses that button
        if (e.key === 'Enter' && !(e.target.closest && e.target.closest('button,a,select,textarea'))) {
          const p = this.el.querySelector('button.pri');
          if (p) {
            e.preventDefault();
            p.click();
          }
        }
        if (e.key === 'Escape') {
          e.stopPropagation();
          this.escape();
        }
      });
      this.focus.on('complete', (m) => this.timeUp(m));
      this.focus.on('breakEnd', () => this.breakOver());
      this.focus.on('stop', (reason) => this.endedEarly(reason));
      this.autoSample();
    },
    get open() {
      return !!this.spec;
    },
    // Esc does what the card's × does; cards without one (a strict session's wall) stay put
    escape() {
      const x = this.spec && this.spec.close !== false && this.el.querySelector('[data-a=close]');
      if (x) x.click();
    },
    /* ---------- honesty check: was the user actually working on the current step? ----------
       Only three numbers per step are kept (seconds working / away / on a distraction). Hosts feed them:
       desktop from "seconds since last input" + the optional focus guard, phone from page visibility. */
    sample(kind, sec, active) {
      const P = this.plan;
      if (!P || this.focus.mode !== 'focus') return;
      const s = P.cur || (P.cur = { work: 0, away: 0, distract: 0, start: Date.now() });
      s[kind] = (s[kind] || 0) + sec;
      // for Proof (proof.js): seconds with real input, and which kinds of windows the work happened in
      if (active != null) {
        s.hasActive = true;
        if (active && kind === 'work') s.active = (s.active || 0) + sec;
      }
      if (kind === 'work' && SW.Context) {
        const S = this._stk(),
          wk = S.lastKind === 'search' ? { kind: 'search' } : S.work ? SW.Context.workFrom(S.work) : null;
        if (wk) {
          const k = (s.kinds = s.kinds || {});
          k[wk.kind] = (k[wk.kind] || 0) + sec;
          const t = (s.titles = s.titles || []);
          if (wk.label && !/^(your document|this)$/.test(wk.label) && !t.includes(wk.label) && t.length < 6) t.push(wk.label);
        }
      }
      const ss = P.sess || (P.sess = { work: 0, away: 0, distract: 0 });
      ss[kind] = (ss[kind] || 0) + sec;
      P.focusedSec = (P.focusedSec || 0) + (kind === 'work' ? sec : 0);
    },
    autoSample() {
      if (this.platform === 'desktop') return;
      let hiddenAt = 0;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) hiddenAt = Date.now();
        else if (hiddenAt) {
          this.sample('away', (Date.now() - hiddenAt) / 1000);
          hiddenAt = 0;
        }
      });
      setInterval(() => {
        if (!document.hidden) this.sample('work', 1);
      }, 1000);
    },
    // what Gloo saw for the current step, for Proof.judge
    evidence() {
      const P = this.plan,
        s = P.cur || { work: 0, away: 0, distract: 0, start: P.created };
      return {
        el: (Date.now() - (s.start || P.created)) / 1000,
        work: s.work || 0,
        away: s.away || 0,
        distract: s.distract || 0,
        active: s.hasActive ? s.active || 0 : undefined,
        kinds: s.kinds || {},
        titles: s.titles || [],
      };
    },
    judgeStep(i, claim) {
      const P = this.plan;
      return SW.Proof.judge(this.evidence(), P.steps[i], P, this.d.pace, this.d.trust, claim);
    },
    /* ---------- generic card ---------- */
    show(spec) {
      this.spec = spec;
      this.tether = spec.tether || null;
      const h = [];
      if (spec.close !== false) h.push('<button class="x" data-a="close" aria-label="Close">×</button>');
      h.push(`<h3><span id="sw-acard-t">${E(spec.title)}</span>${spec.timer ? '<span class="tm"></span>' : ''}</h3>`);
      if (spec.text) h.push(`<p>${E(spec.text)}</p>`);
      if (spec.html) h.push(spec.html); // built by Gloo itself (e.g. the QR code), never from outside text
      if (spec.ol) h.push('<ol class="st">' + spec.ol.map((x) => `<li>${E(x)}</li>`).join('') + '</ol>');
      if (spec.input)
        h.push(
          `<input type="text" data-in value="${E(spec.input.value || '')}" placeholder="${E(spec.input.placeholder || '')}" aria-label="${E(spec.input.placeholder || spec.title)}" maxlength="160">`,
        );
      if (spec.list)
        h.push(
          '<ul>' +
            spec.list
              .map(
                (it, i) =>
                  `<li class="${it.done ? 'done' : ''}" data-i="${i}"><span class="bx" data-a="tick" data-i="${i}" role="checkbox" tabindex="0" aria-checked="${!!it.done}" aria-label="${E(it.t)}">${it.done ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}</span><span>${E(it.t)}</span></li>`,
              )
              .join('') +
            '</ul>',
        );
      if (spec.edit)
        h.push(
          '<div class="ed">' +
            spec.edit.map((t) => this.editRow(t)).join('') +
            '<button class="ed-add" data-a="add">+ Add a step</button></div>',
        );
      if (spec.ai) h.push(`<div class="ai"><button data-a="claude">Claude</button><button data-a="chatgpt">ChatGPT</button></div>`);
      if (spec.buttons && spec.buttons.length)
        h.push(
          '<div class="row">' +
            spec.buttons
              .map(
                (b, i) =>
                  `<button data-b="${i}" class="${b.primary ? 'pri' : ''} ${b.fit ? 'fit' : ''}"${b.wait ? ' disabled' : ''}>${E(b.wait ? `${b.label} (${b.wait})` : b.label)}</button>`,
              )
              .join('') +
            '</div>',
        );
      // a re-shown card (e.g. after ticking a step) keeps keyboard focus on the same tick box
      const ae = document.activeElement,
        keepTick = ae && this.el.contains(ae) && ae.matches('.bx') ? ae.dataset.i : null;
      this.el.innerHTML = h.join('');
      // links inside a card's text (spec.links: { name: fn } for <a data-a="name">)
      this.el.querySelectorAll('.ai-src [data-a], .ai-ans [data-a]').forEach(
        (a) =>
          (a.onclick = (e) => {
            e.preventDefault();
            const fn = spec.links && spec.links[a.dataset.a];
            if (fn) fn();
          }),
      );
      // buttons with a wait: greyed out with a countdown, so ending early is a choice and not a reflex
      clearInterval(this._wait);
      if (spec.buttons && spec.buttons.some((b) => b.wait)) {
        const left = spec.buttons.map((b) => b.wait || 0);
        this._wait = setInterval(() => {
          if (this.spec !== spec) return clearInterval(this._wait);
          let any = false;
          spec.buttons.forEach((b, i) => {
            if (!left[i]) return;
            left[i]--;
            const el = this.el.querySelector(`[data-b="${i}"]`);
            if (!el) return;
            el.textContent = left[i] ? `${b.label} (${left[i]})` : b.label;
            el.disabled = !!left[i];
            any = any || left[i] > 0;
          });
          if (!any) clearInterval(this._wait);
        }, 1000);
      }
      this.el.classList.toggle('bubble', !!spec.bubble);
      const entering = !this.el.classList.contains('on');
      this._sz = null;
      this._pos = '';
      this.place(); // position first, then fade in, so the card never slides over from where it last was
      if (entering) this.el.classList.add('on');
      this._shownAt = performance.now();
      const inp = this.el.querySelector('[data-in]') || this.el.querySelector('[data-e]');
      if (inp)
        setTimeout(() => {
          this.host.focusInput && this.host.focusInput();
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }, 60);
      else if (keepTick != null && this.el.querySelector(`.bx[data-i="${keepTick}"]`))
        this.el.querySelector(`.bx[data-i="${keepTick}"]`).focus({ preventScroll: true });
      // the card is the answer to something just pressed in Gloo's own window (a menu item, a panel or card button)
      // and focus was lost with the old content: start on the card's main button. Never takes focus from another
      // app, and a card that pops up by itself never grabs the keyboard.
      else if (
        document.hasFocus() &&
        performance.now() - lastInput < 1500 &&
        (!document.activeElement || document.activeElement === document.body)
      ) {
        const first = this.el.querySelector('button.pri') || this.el.querySelector('button:not(.x)');
        if (first) first.focus({ preventScroll: true });
      }
      clearTimeout(this._ttl);
      if (spec.ttl)
        this._ttl = setTimeout(() => {
          if (this.spec === spec) this.hide();
        }, spec.ttl);
      this.host.cardChanged && this.host.cardChanged(true);
      SW.Analytics.track('card', { k: spec.k });
    },
    editRow(t) {
      return `<div class="er"><input type="text" data-e value="${E(t)}" maxlength="80" placeholder="A small step" aria-label="Step"><button data-a="rm" aria-label="Remove step">×</button></div>`;
    },
    hide() {
      this.spec = null;
      this.tether = null;
      this.el.classList.remove('on');
      this.host.cardChanged && this.host.cardChanged(false);
    },
    onClick(e) {
      const s = this.spec;
      if (!s) return;
      const t = e.target.closest('[data-a],[data-b]');
      if (!t) return;
      // the second click of a double-click lands on the next card's button: ignore clicks right after a card appears
      if (performance.now() - (this._shownAt || 0) < 250) return;
      const inp = this.el.querySelector('[data-in]'),
        val = inp ? inp.value.trim() : '';
      if (t.dataset.a === 'close') {
        this.hide();
        if (s.onClose) s.onClose();
        return;
      }
      if (t.dataset.a === 'tick') {
        s.onTick && s.onTick(+t.dataset.i);
        return;
      }
      if (t.dataset.a === 'rm') {
        const rows = this.el.querySelectorAll('.er');
        if (rows.length > 1) t.closest('.er').remove();
        this._sz = null;
        this.place();
        return;
      }
      if (t.dataset.a === 'add') {
        if (this.el.querySelectorAll('.er').length >= 8) return;
        t.insertAdjacentHTML('beforebegin', this.editRow(''));
        const all = this.el.querySelectorAll('[data-e]');
        all[all.length - 1].focus();
        this._sz = null;
        this.place();
        return;
      }
      if (t.dataset.a === 'claude' || t.dataset.a === 'chatgpt') {
        if (s.raw) {
          this.hide();
          this.host.openAI(t.dataset.a, s.question);
          this.goo.setExpr('happy', 1.2);
          return;
        }
        this.askAI(t.dataset.a, s.question || val);
        return;
      }
      const b = s.buttons[+t.dataset.b];
      if (b && b.go) b.go(val);
    },
    contains(x, y) {
      if (!this.spec) return false;
      const r = this.el.getBoundingClientRect();
      return x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6;
    },
    place() {
      if (!this.spec) return;
      const g = this.goo,
        W = innerWidth,
        el = this.el,
        sz = this._sz || (this._sz = { w: el.offsetWidth, h: el.offsetHeight }),
        w = sz.w,
        h = sz.h;
      const right = g.x > W / 2;
      let left = right ? g.x - w + g.r * 0.4 : g.x - g.r * 0.4;
      if (this.platform === 'mobile') left = (W - w) / 2;
      left = SW.clamp(left, 12, W - w - 12);
      const top = SW.clamp(g.top - h - (this.spec.bubble ? 20 : 14), 12, innerHeight - h - 12);
      // position goes in `translate` (follows Gloo exactly, never transitioned); `transform` is left to the enter/exit motion in ui.css
      const pos = `${Math.round(left)}px ${Math.round(top)}px`,
        tail = Math.round(SW.clamp(g.x - left, 24, w - 24)) + 'px';
      if (pos !== this._pos) el.style.translate = this._pos = pos;
      if (tail !== this._tail) el.style.setProperty('--tail', (this._tail = tail));
      const tm = el.querySelector('.tm');
      if (tm) {
        const txt = this.focus.mode === 'idle' ? SW.fmtMMSS(this.spec.min * 60 || 1500) : SW.fmtMMSS(this.focus.left);
        if (tm.textContent !== txt) tm.textContent = txt;
      }
      this._box = { left, top, w, h };
    },
    drawTether(c) {
      const T = this.tether;
      if (!T || !this.spec) return;
      const g = this.goo,
        ex = g.x - g.r * 0.9,
        ey = g.y - g.r * 0.1;
      const mx = (T.x + ex) / 2,
        my = Math.max(T.y, ey) + 60;
      c.save();
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(255,255,255,.85)';
      c.lineWidth = 1.5;
      c.setLineDash([4, 5]);
      c.beginPath();
      c.moveTo(T.x, T.y);
      c.quadraticCurveTo(mx, my, ex, ey);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = '#fff';
      c.beginPath();
      c.arc(T.x, T.y, 4, 0, SW.TAU);
      c.fill();
      c.restore();
    },
    /* ---------- focus flow ---------- */
    get plan() {
      return this.d.plan;
    },
    tap() {
      if (this.spec) {
        this.hide();
        return;
      }
      if (this.focus.mode !== 'idle' && this.plan) this.showPlan();
      else if (this.focus.mode !== 'idle')
        this.show({
          k: 'timer',
          title: this.focus.mode === 'break' ? 'Break time' : 'Focusing together',
          timer: true,
          buttons: [
            {
              label: this.focus.mode === 'paused' ? 'Resume' : 'Pause',
              go: () => {
                if (this.focus.mode === 'paused') {
                  this.focus.resume();
                  this.hide();
                } else this.leave('pause');
              },
            },
            {
              label: 'End',
              primary: true,
              fit: true,
              go: () => this.leave('stop'),
            },
          ],
        });
      else this.askPlan();
    },
    askPlan(prefill, min, fresh) {
      this.pendingMin = min || null;
      // an unfinished plan from last time: offer to continue it first
      const left = SW.Plans.leftover(this.plan);
      if (!fresh && prefill == null && left && this.focus.mode === 'idle') {
        this.show({
          k: 'resume',
          title: 'Pick up where you left off?',
          text: `“${left.goal}”: ${left.left} of ${left.total} steps left. Next: ${left.next.toLowerCase()}.`,
          buttons: [
            { label: 'New plan', go: () => this.askPlan('', min, true) },
            { label: 'Continue', primary: true, go: () => this.continuePlan() },
          ],
        });
        this.goo.setExpr('happy', 1.5);
        return;
      }
      const buttons = [
        {
          label: 'Make a plan',
          primary: true,
          go: (v) => {
            if (!v) {
              this.el.querySelector('[data-in]').focus();
              return;
            }
            this.makePlan(v);
          },
        },
      ];
      // people who connected Claude can have it write the steps (it uses Gloo's make_plan tool)
      if (this.platform === 'desktop' && this.d.settings.claudeSeen && this.host.openAI)
        buttons.unshift({
          label: 'Plan with Claude',
          go: (v) => {
            if (!v) {
              this.el.querySelector('[data-in]').focus();
              return;
            }
            this.hide();
            this.host.openAI(
              'claude',
              `Please make me a focus plan in Gloo (use the gloo_make_plan tool) for: ${v}\nUse 3 to 5 small, concrete steps in order, and pick a sensible timer length.`,
            );
          },
        });
      this.show({
        k: 'ask',
        title: 'What are you working on?',
        input: { placeholder: 'Finish the introduction by 11', value: prefill || '' },
        buttons,
      });
      this.goo.pose('point', 2, this.goo.x > innerWidth / 2 ? -1 : 1);
      this.goo.setExpr('happy', 1.5);
    },
    continuePlan() {
      const P = this.plan;
      if (!P) return this.askPlan(null, null, true);
      P.cur = { work: 0, away: 0, distract: 0, start: Date.now() };
      P.sess = { work: 0, away: 0, distract: 0 };
      P.focusedSec = 0;
      this._stk().asks = 0;
      this.store.save();
      SW.Analytics.track('plan_continue', { left: P.steps.filter((x) => !x.done).length });
      this.focus.start(P.min, P.min >= 45 ? 10 : 5, P.goal);
      this.showPlan();
    },
    editPlan() {
      const P = this.plan;
      if (!P) return;
      this.show({
        k: 'edit',
        title: 'Edit your plan',
        edit: P.steps.map((x) => x.t),
        buttons: [
          { label: 'Cancel', go: () => this.showPlan() },
          {
            label: 'Save',
            primary: true,
            fit: true,
            go: () => {
              const texts = [...this.el.querySelectorAll('[data-e]')].map((i) => i.value.trim().slice(0, 80)).filter(Boolean);
              if (!texts.length) return;
              const old = P.steps.slice();
              P.steps = texts.map((t) => {
                const k = old.findIndex((o) => o.t === t);
                return k >= 0 ? old.splice(k, 1)[0] : { t, done: false };
              });
              this.store.save();
              SW.Analytics.track('plan_edit', { steps: P.steps.length });
              if (P.steps.every((x) => x.done) && this.focus.mode !== 'idle') return this.planDone();
              this.showPlan();
            },
          },
        ],
      });
    },
    makePlan(text) {
      const P = planFrom(text, this.pendingMin || this.d.focus.preset);
      this.pendingMin = null;
      P.cur = { work: 0, away: 0, distract: 0, start: Date.now() };
      P.sess = { work: 0, away: 0, distract: 0 };
      this.d.plan = P;
      this._stk().asks = 0;
      this.store.save();
      if (P.due && !this.tasks.list.some((t) => !t.done && t.text === P.goal)) this.tasks.add(P.goal, P.due);
      else if (!this.tasks.list.some((t) => !t.done && t.text === P.goal)) this.tasks.add(P.goal, null);
      SW.Analytics.track('plan', { steps: P.steps.length, min: P.min, due: !!P.due });
      this.focus.start(P.min, P.min >= 45 ? 10 : 5, P.goal);
      this.showPlan();
    },
    showPlan() {
      const P = this.plan;
      if (!P) return this.askPlan();
      this.show({
        k: 'plan',
        title: 'Your focus plan',
        timer: true,
        list: P.steps,
        onTick: (i) => this.tick(i),
        buttons: [
          { label: 'Edit', go: () => this.editPlan() },
          {
            label: 'Mark done',
            go: () => {
              const i = P.steps.findIndex((s) => !s.done);
              if (i >= 0) this.tick(i);
            },
          },
        ],
      });
    },
    tick(i, force) {
      const P = this.plan;
      if (!P || !P.steps[i]) return;
      const st = P.steps[i];
      if (st.done) {
        st.done = false;
        st.ok = st.honor = st.unverified = undefined;
        this.store.save();
        return this.showPlan();
      }
      const checking = this.d.settings.honesty !== false && this.focus.mode !== 'idle';
      if (!force && checking) {
        const v = this.judgeStep(i);
        if (v.verdict !== 'ok') return this.doubt(i, v);
        st.ok = true;
        // a verified step teaches Gloo how long this kind of work takes you
        if (!v.setup) this.d.pace = SW.Proof.learn(this.d.pace, P.kind, Math.max(v.activeMin, (this.evidence().work || 0) / 60));
      }
      if (checking) this.d.trust = SW.Proof.nextTrust(this.d.trust, st.ok ? 'ok' : st.honor ? 'word' : 'anyway');
      st.done = true;
      st.at = Date.now();
      P.cur = { work: 0, away: 0, distract: 0, start: Date.now() };
      this.store.save();
      this.goo.setExpr(st.unverified ? 'neutral' : 'happy', 1.2);
      if (!st.unverified) {
        this.goo.impulse(1.2);
        this.goo.zing();
        SW.Sound.play('pop');
        this.brain.reward('task', st.honor ? 1 : 3); // steps counted anyway earn nothing
      }
      SW.Analytics.track('step_done', { verified: !!st.ok, honor: !!st.honor, unverified: !!st.unverified });
      if (P.steps.every((s) => s.done)) return this.planDone();
      this.showPlan();
    },
    /* Gloo isn't convinced: say what it saw, in numbers, and ask for one line about what got done.
       The answer is weighed too (Proof.claimScore): it can tip a close call, never replace the work. */
    doubt(i, v) {
      const P = this.plan,
        st = P.steps[i],
        did = Math.round(v.activeMin),
        exp = Math.round(v.expectedMin),
        didTxt = did < 1 ? 'less than a minute' : did === 1 ? 'about a minute' : `about ${did} minutes`;
      const why =
        v.why === 'distract'
          ? `Most of this step was on ${this.lastDistract || 'something else'}.`
          : v.why === 'away'
            ? 'You were away from your computer for most of it.'
            : v.why === 'elsewhere'
              ? `Most of the time was in windows that don't look like ${P.noun || 'this work'}.`
              : v.setup
                ? 'You just started this one.'
                : `I saw ${didTxt} of work on it. Steps like this usually take you about ${exp}.`;
      this.goo.setExpr('oops', 2);
      this.goo.pose('point', 2, this.goo.x > innerWidth / 2 ? -1 : 1);
      this.show({
        k: 'doubt',
        title: v.why === 'fast' || v.setup ? 'That was quick' : 'Did you finish?',
        text: why + ' What did you get done?',
        input: { placeholder: 'e.g. wrote the intro, about 150 words' },
        buttons: [
          {
            label: 'Not yet',
            go: () => {
              this.goo.setExpr('happy', 1.2);
              this.showPlan();
            },
          },
          {
            label: 'Done',
            primary: true,
            go: (val) => {
              if (!val || val.trim().length < 8) {
                this.toastFn && this.toastFn('Add a few words about what you finished');
                this.el.querySelector('[data-in]').focus();
                return;
              }
              const v2 = this.judgeStep(i, val);
              SW.Analytics.track('step_claim', {
                verdict: v2.verdict,
                claim: Math.round((v2.claim || 0) * 100),
                score: Math.round(v2.score * 100),
              });
              st.note = val.slice(0, 140);
              if (v2.verdict === 'word') {
                st.honor = true;
                return this.tick(i, true);
              }
              this.notYet(i, v2);
            },
          },
        ],
      });
      SW.Analytics.track('step_doubt', { why: v.why, score: Math.round(v.score * 100), exp: Math.round(v.expectedMin) });
    },
    // the work doesn't add up yet: the only way forward is more work on it (no checking it off anyway)
    notYet(i, v) {
      const P = this.plan,
        st = P.steps[i],
        left = Math.max(1, Math.round(v.expectedMin * 0.6 - v.activeMin));
      this.goo.setExpr('neutral', 1.5);
      this.show({
        k: 'notyet',
        title: 'I can’t count this one yet',
        text: `I only saw ${v.activeMin < 1 ? 'a little' : 'about ' + Math.round(v.activeMin) + ' min of'} work on “${st.t}”. Give it about ${left} more minute${left === 1 ? '' : 's'} and check it off again.`,
        buttons: [
          {
            label: 'Keep working',
            primary: true,
            go: () => {
              this.goo.setExpr('happy', 1.2);
              this.showPlan();
            },
          },
        ],
      });
    },
    planDone() {
      const P = this.plan,
        mins0 = this.focus.mode === 'focus' || this.focus.mode === 'paused' ? this.focus.finish() : 0,
        realMin = P.focusedSec ? Math.round(P.focusedSec / 60) : null,
        mins = realMin != null ? Math.min(mins0 || realMin, realMin) : mins0;
      const t = this.tasks.list.find((x) => !x.done && x.text === P.goal);
      if (t) this.tasks.toggle(t.id);
      else this.brain.taskDone();
      this.d.plan = null;
      this.store.save();
      this.brain.focusEnd(true, Math.max(1, mins), true);
      const ob = objOf(P.goal),
        short = ob && ob.length <= 26 ? cap(ob) : P.goal.length <= 26 ? P.goal : 'Plan';
      const real = P.steps.filter((s) => !SW.Proof.isSetup(s.t)),
        checked = real.filter((s) => s.ok).length,
        unv = real.filter((s) => s.unverified).length;
      this.show({
        k: 'done',
        title: `${short} done`,
        text:
          (realMin != null ? `${realMin} minute${realMin === 1 ? '' : 's'} of focus. ` : '') +
          (real.length ? `${checked} of ${real.length} steps checked by ${this.d.name}${unv ? `, ${unv} without credit` : ''}. ` : '') +
          'How did it go?',
        buttons: this.rateButtons(() => this.offerBreak()),
        ttl: 30000,
      });
    },
    /* ---------- one-tap feedback, saved with the session for the stats ---------- */
    lastSession() {
      const H = this.d.focus.history;
      return H[H.length - 1] || null;
    },
    rateButtons(after) {
      return [
        ['Rough', 'rough'],
        ['Okay', 'ok'],
        ['Great', 'great'],
      ].map(([label, r]) => ({
        label,
        primary: r === 'great',
        go: () => {
          const h = this.lastSession();
          if (h) h.rating = r;
          this.store.save();
          SW.Analytics.track('session_rating', { r });
          if (r === 'great') this.goo.setExpr('excited', 1.5);
          after ? after() : this.hide();
        },
      }));
    },
    offerBreak() {
      this.show({
        k: 'brk',
        bubble: true,
        title: 'Take a break?',
        buttons: [
          { label: 'Not now', go: () => this.hide() },
          {
            label: '5-min break',
            primary: true,
            fit: true,
            go: () => {
              this.focus.startBreak(5);
              this.hide();
              this.goo.setExpr('sleepy', 2);
            },
          },
        ],
        ttl: 30000,
      });
    },
    /* Ending or pausing a session by hand. In a strict session this is the only way out, so it's guarded:
       never from a distraction (the slime card has no End button either), and ending takes a 10-second wait.
       With "Let me end strict sessions early" off, the session runs until the timer ends. */
    leave(kind) {
      const F = this.focus,
        h = this.host,
        s = this.d.settings;
      clearTimeout(this._autoResume);
      const strict = h.strictActive && h.strictActive();
      if (!strict || (kind === 'pause' && F.mode !== 'focus')) {
        kind === 'pause' ? F.pause() : F.stop();
        return this.hide();
      }
      const work = this.currentWork(),
        label = work && work.label && work.label !== 'your work' ? work.label : F.label || 'your work',
        mins = Math.max(1, Math.ceil(F.left / 60));
      if (h.onDistraction && h.onDistraction()) {
        this.goo.setExpr('surprised', 1.2);
        return this.show({
          k: 'nope',
          title: 'Not from here',
          text: `Go back to ${label} first. You can ${kind === 'pause' ? 'pause' : 'end'} the session from your work, not from ${this.lastDistract || 'a distraction'}.`,
          buttons: [
            {
              label: 'Back to work',
              primary: true,
              go: () => {
                this.hide();
                h.strictClose ? h.strictClose() : h.backToWork && h.backToWork();
              },
            },
          ],
        });
      }
      if (kind === 'stop' && s.strictEnd === false)
        return this.show({
          k: 'locked',
          title: 'Locked in',
          text: `${mins} min left. This session ends when the timer does. You can still take a short pause from your work.`,
          buttons: [{ label: 'OK', primary: true, go: () => this.hide() }],
        });
      if (kind === 'pause')
        return this.show({
          k: 'pauseask',
          title: 'Pause for 5 minutes?',
          text: 'Blocking is off while paused, so the session picks back up on its own after 5 minutes.',
          buttons: [
            { label: 'Keep going', go: () => this.hide() },
            {
              label: 'Pause',
              primary: true,
              wait: 3,
              go: () => {
                F.pause();
                this.hide();
                this._autoResume = setTimeout(() => {
                  if (F.mode !== 'paused') return;
                  F.resume();
                  this.show({ k: 'resumed', bubble: true, title: 'Back to it', ttl: 4000, buttons: [] });
                }, 5 * 60000);
              },
            },
          ],
        });
      this.show({
        k: 'endask',
        title: 'End this session early?',
        text: `${mins} min left on “${label}”. It will show in your stats as ended early.`,
        buttons: [
          { label: 'Keep going', primary: true, go: () => this.hide() },
          {
            label: 'End',
            wait: 10,
            go: () => {
              F.stop();
              this.hide();
            },
          },
        ],
      });
    },
    // the session was ended by hand before the timer: ask what got in the way (one tap, optional)
    endedEarly(reason) {
      const h = this.lastSession();
      if (reason || !h || h.done || h.why || h.at !== this.focus.startedAt) return;
      const pick = (why) => () => {
        h.why = why;
        this.store.save();
        SW.Analytics.track('ended_early', { why });
        this.hide();
      };
      this.show({
        k: 'why',
        bubble: true,
        title: 'Ended early. What got in the way?',
        buttons: [
          { label: 'Distracted', go: pick('distracted') },
          { label: 'Stuck', go: pick('stuck') },
          { label: 'No time', go: pick('time') },
          { label: 'Finished', go: pick('finished') },
        ],
        ttl: 30000,
      });
    },
    timeUp(m) {
      const P = this.plan;
      this.show({
        k: 'timeup',
        title: `${m} minutes done`,
        text:
          P && P.steps.some((s) => !s.done)
            ? `Still on the list: ${P.steps.find((s) => !s.done).t.toLowerCase()}.`
            : 'That’s a full session.',
        buttons: [
          {
            label: 'Keep going',
            go: () => {
              this.focus.start(10, 5, P ? P.goal : '');
              P ? this.showPlan() : this.hide();
            },
          },
          {
            label: 'Take a break',
            primary: true,
            go: () => this.show({ k: 'rate', bubble: true, title: 'How did that session go?', buttons: this.rateButtons(), ttl: 30000 }),
          },
        ],
        ttl: 30000,
      });
    },
    breakOver() {
      const P = this.plan;
      this.show({
        k: 'break',
        bubble: true,
        title: P ? `Back to your ${P.noun}?` : 'Break’s over',
        text: P ? `Next up: ${(P.steps.find((s) => !s.done) || P.steps[0]).t.toLowerCase()}.` : 'Go again?',
        buttons: [
          {
            label: 'Later',
            go: () => {
              this.snoozeUntil = Date.now() + 15 * 60000;
              this.hide();
            },
          },
          {
            label: 'Start',
            primary: true,
            fit: true,
            go: () => {
              if (P) {
                this.focus.start(P.min, 5, P.goal);
                this.showPlan();
              } else this.askPlan();
            },
          },
        ],
        ttl: 60000,
      });
    },
    /* the gentle nudge from the brief: only when present, not focusing, and not too often */
    maybeCheckIn(present) {
      this.checkStuck();
      const s = this.d.settings;
      if (!s.checkins || s.quiet || s.chatty === 0 || this.spec || !present || this.focus.mode !== 'idle' || this.brain.act === 'sleep')
        return;
      const now = Date.now(),
        gap = [0, 60, 35, 20][s.chatty] * 60000;
      if (now < this.snoozeUntil || now - this.lastCheck < gap) return;
      this.lastCheck = now;
      const P = this.plan && this.plan.steps.some((x) => !x.done) ? this.plan : null,
        T = this.tasks.today()[0];
      // "your essay" reads well; a whole typed sentence doesn't, so long ones go in quotes, trimmed
      const raw = P ? P.noun : T ? T.text : null,
        short = raw && raw.split(/\s+/).length <= 3 && !/^i\b/i.test(raw),
        what = !raw
          ? null
          : short
            ? `your ${raw.toLowerCase()}`
            : `“${raw.length > 42 ? raw.slice(0, 40).replace(/\s+\S*$/, '') + '…' : raw}”`;
      this.goo.zing();
      this.goo.setExpr('excited', 1.5);
      this.show({
        k: 'checkin',
        bubble: true,
        title: what ? `Still working on ${what}?` : 'Want to focus?',
        buttons: [
          {
            label: 'Start',
            primary: true,
            fit: true,
            go: () => (P ? (this.focus.start(P.min, 5, P.goal), this.showPlan()) : this.askPlan(T ? T.text : '')),
          },
          {
            label: 'Later',
            go: () => {
              this.snoozeUntil = Date.now() + 30 * 60000;
              this.hide();
            },
          },
        ],
        ttl: 45000,
      });
      SW.Sound.play('pop');
    },
    /* called by the desktop shell's optional focus guard */
    detour(info) {
      if (this.focus.mode !== 'focus' || (this.spec && this.spec.k === 'detour')) return;
      if (this._lastDetour && Date.now() - this._lastDetour < 3 * 60000) return;
      this._lastDetour = Date.now();
      const P = this.plan,
        step = P ? (P.steps.find((s) => !s.done) || P.steps[0]).t : 'focus session',
        ob = objOf(step);
      this.goo.setExpr('surprised', 1);
      this.goo.zing();
      this.goo.pose('point', 3, -1);
      SW.Sound.play('pop');
      if (info && info.bg) {
        // a distraction next to your work (split screen): there's nothing to switch back to, so ask to close it
        this.show({
          k: 'detour',
          title: `${info.kind || 'That'} is still on screen`,
          text: 'Close or minimize it to stay on track.',
          tether: info.point,
          buttons: [
            {
              label: '5-min break',
              go: () => {
                this.focus.pause();
                this.focus.startBreak(5);
                this.hide();
              },
            },
            { label: 'Got it', primary: true, fit: true, go: () => this.hide() },
          ],
        });
        SW.Analytics.track('detour', { app: info.kind, bg: true });
        return;
      }
      this.show({
        k: 'detour',
        title: 'Off track?',
        text: ob ? `Your ${ob.toLowerCase()} is still on the list.` : `\u201c${step}\u201d is still on the list.`,
        tether: info && info.point,
        buttons: [
          {
            label: '5-min break',
            go: () => {
              this.focus.pause();
              this.focus.startBreak(5);
              this.hide();
            },
          },
          {
            label: `Back to ${P ? P.noun : 'work'}`,
            primary: true,
            go: () => {
              this.hide();
              this.host.backToWork && this.host.backToWork();
              this.goo.setExpr('happy', 1.2);
            },
          },
        ],
      });
      SW.Analytics.track('detour', { app: info && info.kind });
    },
    /* ---------- "are you stuck?" ----------
       On-device signals only: how long the current step has taken, how long you've been idle on your work,
       and how often you've bounced to search/answer sites. Nothing about the screen's contents is read. */
    _stk() {
      return this._st || (this._st = { hops: [], lastKind: '', idle: 0, lastAsk: 0, asks: 0, snooze: {}, work: null });
    },
    noteWindow(w, kind) {
      const S = this._stk(),
        now = Date.now();
      if (kind === 'work' && (w.title || w.app)) S.work = { app: w.app || '', title: w.title || '', url: w.url || '' };
      if (kind === 'search' && S.lastKind !== 'search') S.hops.push(now);
      S.hops = S.hops.filter((t) => now - t < 6 * 60000);
      S.lastKind = kind;
    },
    noteIdle(sec, onWork) {
      this._stk().idle = onWork ? sec : 0;
    },
    checkStuck() {
      const P = this.plan,
        S = this._stk(),
        now = Date.now();
      if (this.d.settings.stuck === false || this.focus.mode !== 'focus' || !P || !P.cur || this.spec) return;
      const i = P.steps.findIndex((s) => !s.done);
      if (i < 0 || (S.snooze[i] && now < S.snooze[i])) return;
      const stepMin = (now - P.cur.start) / 60000;
      const why = SW.Coach.decide(
        {
          stepMin,
          idleSec: S.idle,
          hops: S.hops.length,
          planMin: P.min,
          steps: P.steps.length,
          sinceAskMin: (now - S.lastAsk) / 60000,
          asks: S.asks,
        },
        SW.Coach.state(this.d).k,
      );
      if (why) this.stuck(i, why, stepMin);
    },
    // what's in front right now ("Common App essay"), from the last work window Gloo saw
    currentWork() {
      return SW.Context.workFrom(this._stk().work);
    },
    stuck(i, why, stepMin) {
      const P = this.plan,
        S = this._stk(),
        step = P.steps[i].t,
        work = this.currentWork(),
        fits = SW.Context.planFits(P, work); // false: the plan is about something else (an old plan, or you switched work)
      S.lastAsk = Date.now();
      S.asks++;
      S.hops = [];
      const m = Math.max(1, Math.round(stepMin)),
        what =
          why === 'quiet'
            ? 'You’ve been still for a few minutes.'
            : why === 'search'
              ? 'Lots of searching back and forth.'
              : `This has taken ${m} minutes.`;
      const name = fits ? step : work.label,
        short = name.length > 34 ? name.slice(0, 32) + '…' : name;
      this.goo.setExpr('surprised', 1.2);
      this.goo.pose('point', 1.6, this.goo.x > innerWidth / 2 ? -1 : 1);
      SW.Sound.play('pop');
      const ideas = {
        label: this.host.ai ? 'Give me ideas' : 'Get a hint',
        primary: true,
        go: () => {
          this.learnStuck(why, 'hint');
          if (this.host.ai) this.aiHelp('', { why, title: 'Some ideas', fallback: () => this.tip(i, why, m, 0) });
          else this.tip(i, why, m, 0);
        },
      };
      this.show({
        k: 'stuck',
        title: name === 'this' ? 'Stuck?' : `Stuck on “${short}”?`,
        text: what,
        onClose: () => this.learnStuck(why, 'closed'),
        buttons: [
          {
            label: 'I’m fine',
            go: () => {
              S.snooze[i] = Date.now() + 15 * 60000;
              this.learnStuck(why, 'fine');
              this.hide();
            },
          },
          fits
            ? {
                label: 'Split it',
                go: () => {
                  this.learnStuck(why, 'split');
                  this.splitStep(i);
                },
              }
            : {
                label: 'New plan',
                go: () => {
                  this.learnStuck(why, 'split');
                  this.askPlan(`Work on ${work.label}`, null, true);
                },
              },
          ideas,
        ],
      });
      SW.Analytics.track('stuck', { why, min: m });
    },
    learnStuck(why, outcome) {
      SW.Coach.learn(this.d, why, outcome);
      this.store.save();
      SW.Analytics.track('stuck_answer', { why, outcome });
    },
    // a small, concrete thing to try right here; the AI hand-off is one tap further
    tip(i, why, min, n) {
      const P = this.plan;
      if (!P || !P.steps[i]) return;
      this.goo.setExpr('happy', 1.2);
      this.show({
        k: 'tip',
        title: 'Try this',
        text: SW.Plans.hintFor(P.kind || SW.Plans.kindOf(P.goal), why, n),
        buttons: [
          { label: 'Another', go: () => this.tip(i, why, min, n + 1) },
          { label: 'Ask an AI', go: () => this.hint(i, min) },
          { label: 'Got it', primary: true, fit: true, go: () => this.showPlan() },
        ],
      });
    },
    // turn one step into three smaller ones; the classic way to get moving again
    splitStep(i) {
      const P = this.plan,
        st = P.steps[i],
        of = st.of || st.t;
      const parts = SW.Plans.split(st.t, P.kind || SW.Plans.kindOf(P.goal));
      P.steps.splice(i, 1, ...parts.map((t) => ({ t, done: false, of })));
      P.cur = { work: 0, away: 0, distract: 0, start: Date.now() };
      this.store.save();
      this.goo.setExpr('happy', 1.2);
      this.showPlan();
    },
    hintPrompt(i, min, withShot) {
      const P = this.plan,
        S = this._stk(),
        d = this.d,
        step = P.steps[i].t,
        w = S.work;
      let host = '';
      try {
        host = w && w.url ? new URL(w.url).hostname.replace(/^www\./, '') : '';
      } catch (e) {}
      const of = P.steps[i].of,
        L = [
          `I'm studying and I'm stuck.`,
          '',
          `Goal: ${P.goal}`,
          `Step I'm stuck on: ${of ? of + ' (right now: ' + step.toLowerCase() + ')' : step}, about ${min} min so far`,
        ];
      if (w && (w.title || w.app)) L.push(`What I have open: ${w.title || w.app}${host ? ' (' + host + ')' : ''}`);
      if (withShot) L.push('', 'I pasted a screenshot of my screen below.');
      L.push(
        '',
        d.settings.hints !== false
          ? 'Act like a good tutor. Don’t give me the final answer. Ask me one short question to find where I’m stuck, then give me one small hint.'
          : 'Walk me through it briefly, step by step.',
      );
      return L.join('\n');
    },
    async hint(i, min) {
      const desk = this.platform === 'desktop',
        want = desk && this.d.settings.shot && this.host.captureWork;
      let shot = false;
      if (want) {
        this.hide();
        shot = await this.host.captureWork();
        if (shot) this.toastFn && this.toastFn('Screenshot copied. Paste it into the chat.');
      }
      const prompt = this.hintPrompt(i, min, shot),
        pref = this.d.settings.ai;
      if (pref === 'claude' || pref === 'chatgpt') {
        this.hide();
        this.host.openAI(pref, prompt);
        this.goo.setExpr('happy', 1.2);
        return;
      }
      this.show({
        k: 'ai',
        title: 'Where should I send it?',
        text: shot ? 'Your screenshot is on the clipboard.' : 'I’ll open it with your plan attached.',
        ai: true,
        question: prompt,
        raw: true,
      });
    },
    askChat() {
      this.show({
        k: 'chat',
        title: `Ask ${this.d.name}`,
        input: { placeholder: this.host.ai ? 'Give me ideas for my intro' : 'Remind me to stretch at 4' },
        buttons: [
          {
            label: 'Ask',
            primary: true,
            fit: true,
            go: (v) => {
              if (!v) return;
              this.hide();
              SW.UI.command(v);
            },
          },
        ],
      });
    },
    /* ---------- help from the AI on this computer (desktop + Ollama) ----------
       q: what you asked ('' = "give me ideas"). o: { why, title, fallback } */
    async aiHelp(q, o) {
      o = o || {};
      const A = this.host.ai;
      if (!A || this.d.settings.aiHelp === false) return o.fallback ? o.fallback() : this.offerAI(q);
      this.show({ k: 'aiwait', bubble: true, title: o.title || 'Let me think', text: 'Thinking…', buttons: [] });
      this.goo.setExpr('curious', 3);
      const st = await A.status(false);
      if (!st.running || !st.model) return this.aiSetup(st, q, o);
      const work = this.currentWork(),
        P = this.plan,
        fits = SW.Context.planFits(P, work),
        step = P && P.steps.find((s) => !s.done),
        screen = this.d.settings.aiScreen !== false; // read the work window (any model); the picture itself only for models that can see
      const prompt = SW.Helper.buildPrompt(q, {
        work,
        plan: P,
        planFits: fits,
        step: step && step.t,
        why: o.why,
        hasImage: screen && st.vision,
      });
      const id = 'a' + Date.now();
      if (screen) this.setText('Looking at your screen…');
      const off = A.onText(id, (text) => {
        if (this.spec && this.spec.k === 'aiwait') {
          this.setText(text);
          this.place();
        }
      });
      const r = await A.ask({ id, prompt, screen, vision: !!st.vision, history: (this._aiHist || []).slice(-4) });
      off();
      SW.Analytics.track('ai_help', { ok: r.ok, code: r.code, model: r.model, screen: !!r.sawScreen, asked: !!q });
      if (!r.ok) {
        if (r.code === 'no-ollama' || r.code === 'no-model') return this.aiSetup({ running: r.code !== 'no-ollama' }, q, o);
        return this.show({
          k: 'aians',
          bubble: true,
          title: 'I couldn’t think that through',
          text: r.err || 'The AI on this computer didn’t answer.',
          buttons: [
            { label: 'Ask Claude instead', go: () => this.offerAI(q || 'I’m stuck. Give me a few ideas to get moving.') },
            { label: 'OK', primary: true, fit: true, go: () => this.hide() },
          ],
        });
      }
      this._aiHist = (this._aiHist || [])
        .concat([
          { role: 'user', content: prompt },
          { role: 'assistant', content: r.text },
        ])
        .slice(-6);
      this.goo.setExpr('happy', 1.5);
      this.show({
        k: 'aians',
        title: o.title || (q ? 'Here’s what I think' : 'Some ideas'),
        html:
          `<div class="ai-ans">${E(r.text)}</div><div class="ai-src">${r.sawScreen ? 'Read your screen · ' : r.needScreen ? '<a href="#" data-a="permscreen">Let me read your screen</a> · ' : ''}${E(r.model)} on this computer` +
          (!st.vision && st.setup && st.setup.supported ? ` · <a href="#" data-a="aiup">Get a smarter AI</a>` : '') +
          '</div>',
        links: {
          aiup: () => this.aiInstall(q, o),
          permscreen: () => this.host.permScreen && this.host.permScreen(),
        },
        buttons: [
          {
            label: 'Ask more',
            go: () =>
              this.show({
                k: 'chat',
                title: 'Ask a follow-up',
                input: { placeholder: 'What about the ending?' },
                buttons: [{ label: 'Ask', primary: true, fit: true, go: (v) => v && this.aiHelp(v, { why: o.why }) }],
              }),
          },
          {
            label: 'Thanks',
            primary: true,
            fit: true,
            go: () => (this.plan && this.focus.mode !== 'idle' ? this.showPlan() : this.hide()),
          },
        ],
      });
    },
    setText(text) {
      const p = this.el && this.el.querySelector('p');
      if (p) p.textContent = text;
    },
    // no AI on this computer yet: how to get one (free, private), or use Claude instead
    /* Setting up the free AI: one button, Gloo does the rest (see desktop/ai-setup.js). The Terminal card below
       is only for computers where that can't run. */
    aiSetup(st, q, o) {
      const A = this.host.ai,
        S = st && st.setup;
      if (A && A.setup && S && S.supported) {
        if (S.busy) return this.aiProgress(q, o, S.last);
        this.goo.setExpr('happy', 1.2);
        return this.show({
          k: 'aisetup',
          title: 'Get free AI help',
          text: `Gloo can set up a free AI that runs on your own computer, so nothing you write leaves it. It's a one-time download (about ${S.gb} GB), then it works even offline.`,
          buttons: [
            { label: 'Use Claude', go: () => this.offerAI(q || 'I’m stuck. Give me a few ideas to get moving.') },
            { label: 'Set it up', primary: true, go: () => this.aiInstall(q, o) },
          ],
        });
      }
      return this.aiManual(st, q, o);
    },
    aiInstall(q, o) {
      const A = this.host.ai;
      SW.Analytics.track('ai_setup_start', {});
      this.aiProgress(q, o, null);
      A.setup().then((r) => {
        const watching = this.spec && this.spec.k === 'aiprog';
        SW.Analytics.track('ai_setup_end', { ok: !!(r && r.ok) });
        if (r && r.ok) {
          this.goo.setExpr('happy', 2);
          this.goo.pose('wave', 1.5);
          if (watching && q !== undefined) return this.aiHelp(q, o); // you were waiting on an answer: here it is
          return this.show({
            k: 'aiready',
            bubble: !watching,
            title: 'AI help is ready',
            text: 'Ask me anything when you’re stuck. It all stays on this computer.',
            buttons: [
              { label: 'Later', go: () => this.hide() },
              { label: 'Ask now', primary: true, go: () => this.aiHelp(q || '', o) },
            ],
          });
        }
        this.show({
          k: 'aierr',
          title: 'Setup didn’t finish',
          text: (r && r.err) || 'Something went wrong.',
          buttons: [
            { label: 'Use Claude', go: () => this.offerAI(q || 'I’m stuck. Give me a few ideas to get moving.') },
            { label: 'Try again', primary: true, go: () => this.aiInstall(q, o) },
          ],
        });
      });
    },
    aiProgress(q, o, p) {
      const A = this.host.ai,
        gb = (n) => (n / 1024 ** 3).toFixed(1),
        fill = (p) => {
          if (!this.spec || this.spec.k !== 'aiprog' || !p) return;
          const bar = this.el.querySelector('.sw-bar i'),
            info = this.el.querySelector('.ai-src');
          if (bar) bar.style.setProperty('--p', Math.min(100, p.pct || 0));
          if (info) info.textContent = p.total ? `${p.text} ${gb(p.done || 0)} of ${gb(p.total)} GB` : p.text || '';
        };
      if (this._setupFn) A.offSetup(this._setupFn);
      this._setupFn = fill;
      A.onSetup(fill);
      this.show({
        k: 'aiprog',
        title: 'Setting up AI help',
        text: 'You can keep working. I’ll tell you when it’s ready.',
        html: '<div class="sw-bar ai-bar"><i style="--p:0"></i></div><div class="ai-src">Getting ready…</div>',
        buttons: [{ label: 'Keep working', primary: true, fit: true, go: () => this.hide() }],
      });
      fill(p);
    },
    aiManual(st, q, o) {
      const cmd = 'ollama pull gemma3:4b';
      this.show({
        k: 'aisetup',
        title: st.running ? 'One more step' : 'Get free AI help',
        text: st.running
          ? 'Ollama is running but has no model yet. Run this in Terminal (a 3 GB download):'
          : 'Gloo can use a free AI that runs on your own computer, so nothing leaves it. Install Ollama, then run this in Terminal:',
        html: `<div class="ai-cmd">${E(cmd)}</div>`,
        buttons: [
          {
            label: 'Copy command',
            go: () => {
              try {
                navigator.clipboard.writeText(cmd);
              } catch (e) {}
              SW.UI.toast('Copied');
            },
          },
          st.running
            ? { label: 'Ask Claude instead', go: () => this.offerAI(q || 'I’m stuck. Give me a few ideas to get moving.') }
            : { label: 'Get Ollama', primary: true, go: () => this.host.ai.openOllama() },
        ].concat(st.running ? [] : [{ label: 'Use Claude', go: () => this.offerAI(q || 'I’m stuck. Give me a few ideas to get moving.') }]),
      });
      o && o.fallback && SW.Analytics.track('ai_setup_shown', { running: !!st.running });
    },
    /* ---------- hand-off to the user's own AI ---------- */
    offerAI(question) {
      this.show({ k: 'ai', title: 'Ask an AI?', text: 'I’ll open it in your Claude or ChatGPT.', ai: true, question });
      this.goo.setExpr('surprised', 1.5);
      this.goo.pose('point', 1.6, this.goo.x > innerWidth / 2 ? -1 : 1);
    },
    aiPrompt(q) {
      const d = this.d,
        P = d.plan,
        T = this.tasks.today().slice(0, 6);
      const lines = [`I'm using my desktop study buddy, ${d.name} (a friendly jelly companion). Please help me with this:`, '', q, ''];
      if (P)
        lines.push(
          `Context — my current focus plan: "${P.goal}". Steps: ${P.steps.map((s) => (s.done ? '[x] ' : '[ ] ') + s.t).join('; ')}.`,
        );
      if (T.length) lines.push(`My tasks today: ${T.map((t) => t.text + (t.due ? ' (' + SW.fmtTime(t.due) + ')' : '')).join('; ')}.`);
      lines.push('Keep the answer short and practical.');
      return lines.join('\n');
    },
    askAI(provider, q) {
      if (!q) {
        this.toastFn && this.toastFn('Type a question first');
        return;
      }
      const prompt = this.aiPrompt(q);
      this.hide();
      this.host.openAI(provider, prompt);
      this.goo.setExpr('happy', 1.5);
      this.goo.pose('wave', 1.5);
      SW.Analytics.track('ai_handoff', { provider });
    },
    planFrom,
  };
  SW.Cards = Cards;
})(window.SW);

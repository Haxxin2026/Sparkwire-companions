/* Gloo — the hands-on guide ("Show me around"). After the setup tour, it walks through Gloo on the real screen:
   a spotlight on the thing to look at, a note next to it, and for the important parts it waits until you've
   actually done it (two-finger tap on Gloo, add a task, open Focus, start a session). Skip any time. */
(function (SW) {
  const E = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const $ = (q) => document.querySelector(q);
  const rectOf = (el) => {
    if (!el || el.hidden || !el.getClientRects().length) return null; // (fixed elements have no offsetParent, so not that)
    const r = el.getBoundingClientRect();
    return r.width && r.height ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
  };
  const Guide = {
    open: false,
    start(o) {
      if (this.open) return;
      this.o = o;
      this.open = true;
      this.i = 0;
      this.t0 = { tasks: o.d.tasks.length };
      const mac = o.platform === 'darwin',
        gooRect = () => {
          const g = o.goo;
          return { x: g.x - g.r * 1.15, y: g.y - g.r * 1.1, w: g.r * 2.3, h: g.r * 2.05, round: true };
        },
        name = E(o.d.name);
      const panelOn = (tab) => SW.UI.open_ && SW.UI.tab === tab;
      // something inside the panel: only when the panel is really open (a closed one still has a box on the page)
      const inPanel = (q) => (SW.UI.open_ ? rectOf($(q)) : null);
      // make sure the panel is open on a tab before pointing at something in it
      const ensurePanel = (tab) => {
        if (!SW.UI.open_) SW.UI.open(tab);
        else if (tab && SW.UI.tab !== tab) SW.UI.open(tab);
      };
      // just the essentials: meet Gloo, the menu, start a session. The rest is in the last note.
      this.steps = [
        {
          target: gooRect,
          title: `This is ${name}`,
          text: `${name} keeps you on track while you study. Drag it anywhere on your screen.`,
        },
        {
          target: gooRect,
          title: 'Open the menu',
          text: mac
            ? `Tap ${name} with <b>two fingers</b> on your trackpad (or right-click). Focus, Ask ${name}, Tasks and Settings are all in there.`
            : `<b>Right-click</b> ${name}. Focus, Ask ${name}, Tasks and Settings are all in there.`,
          fingers: mac,
          wait: () => o.menuOpen(),
          hint: mac ? 'Two-finger tap on ' + name : 'Right-click ' + name,
        },
        {
          target: gooRect,
          title: 'Start your first session',
          text: `Now tap ${name} <b>once</b> (a normal click).`,
          wait: () => SW.Cards.spec && ['ask', 'resume'].includes(SW.Cards.spec.k),
          hint: 'Tap ' + name + ' once',
          enter: () => {
            if (o.hideMenu) o.hideMenu();
            SW.UI.close();
            SW.Cards.hide();
          },
        },
        {
          target: () => rectOf(SW.Cards.el),
          title: 'Say what you’re working on',
          text: `Like “history essay for 45 min”. ${name} splits it into small steps and starts the timer.`,
          wait: () => SW.Cards.spec && SW.Cards.spec.k === 'plan' && o.focus.mode === 'focus',
          hint: 'Make a plan',
          enter: () => {
            if (SW.Cards.spec && SW.Cards.spec.k === 'resume') SW.Cards.askPlan('', null, true);
          },
        },
        {
          target: () => rectOf(SW.Cards.el) || gooRect(),
          title: 'You’re focusing',
          text: `<ul class="gd-list"><li>Check off each step when it’s done</li><li>Open YouTube or games and they get slimed</li><li>Stuck? ${name} notices and offers ideas</li></ul>Replay this any time from ${mac ? 'the menu bar icon' : 'the taskbar icon'} → How Gloo works.`,
          last: true,
        },
      ];
      this.root = document.createElement('div');
      this.root.className = 'sw-adopt sw-guide'; // keeps the overlay clickable; clicks pass through to the real thing
      this.root.innerHTML = `<div class="gd-hole"></div><div class="gd-fingers"><i></i><i></i></div><div class="gd-tip" role="dialog"><div class="gd-top"><span class="gd-n"></span><button class="gd-skip">Skip tour</button></div><h4></h4><div class="gd-text"></div><div class="gd-act"></div></div>`;
      SW.UI.root.appendChild(this.root);
      this.root.querySelector('.gd-skip').onclick = () => this.end(true);
      this.tick = setInterval(() => this.update(), 120);
      SW.Analytics.track('guide_start', {});
      this.show();
    },
    show() {
      let st = this.steps[this.i];
      while (st.when && !st.when() && this.i < this.steps.length - 1) st = this.steps[++this.i];
      this.doneAt = 0;
      // a step you do outside Gloo (like opening YouTube): no dimming, and only the note catches clicks
      this.root.classList.toggle('sw-adopt', !st.outside);
      this.root.classList.toggle('pass', !!st.outside);
      this.root.querySelector('.gd-tip').classList.toggle('sw-hit', !!st.outside);
      setTimeout(() => this.o.refresh && this.o.refresh(), 0);
      st.enter && st.enter();
      const tip = this.root.querySelector('.gd-tip');
      tip.querySelector('.gd-n').textContent = `${this.i + 1} of ${this.steps.length}`;
      tip.querySelector('h4').textContent = st.title;
      tip.querySelector('.gd-text').innerHTML = typeof st.text === 'function' ? st.text() : st.text;
      const act = tip.querySelector('.gd-act');
      act.innerHTML = st.wait
        ? `<span class="gd-wait"><i></i>${E(st.hint)}</span>${st.skipLabel ? `<button class="gd-next ghost">${E(st.skipLabel)}</button>` : ''}`
        : `<button class="gd-next">${st.last ? 'Done' : 'Next'}</button>`;
      const nb = act.querySelector('.gd-next');
      if (nb) nb.onclick = () => (st.last ? this.end(false) : this.next());
      tip.classList.remove('in');
      void tip.offsetWidth;
      tip.classList.add('in');
      this.root.querySelector('.gd-fingers').style.display = st.fingers ? '' : 'none';
      this.update();
    },
    next() {
      if (this.i >= this.steps.length - 1) return this.end(false);
      this.i++;
      this.show();
    },
    // follow the target (Gloo moves, panels open), and move on once the step's action happened
    update() {
      if (!this.open) return;
      const st = this.steps[this.i];
      // the panel this step points into got closed (a click elsewhere, Esc): open it again so there's something to tap
      if (st.panel && !SW.UI.open_ && !this.doneAt && !(st.wait && st.wait())) SW.UI.open(st.panel);
      if (st.wait && !this.doneAt && st.wait()) {
        this.doneAt = Date.now();
        const w = this.root.querySelector('.gd-wait');
        if (w) (w.classList.add('ok'), (w.lastChild.textContent = 'Nice'));
        SW.Sound.play('pop');
        setTimeout(() => this.open && this.steps[this.i] === st && this.next(), 650);
      }
      const r = st.target && st.target(),
        hole = this.root.querySelector('.gd-hole'),
        tip = this.root.querySelector('.gd-tip'),
        W = innerWidth,
        H = innerHeight,
        pad = 8;
      if (!r) {
        hole.style.cssText = 'left:50%;top:50%;width:0;height:0';
        // nothing to point at: center, or top right for steps outside Gloo so it doesn't cover your browser
        tip.style.left = (st.outside ? W - tip.offsetWidth - 24 : (W - tip.offsetWidth) / 2) + 'px';
        tip.style.top = (st.outside ? 24 : (H - tip.offsetHeight) / 2) + 'px';
        return;
      }
      if (r.edge) {
        // pointing off the window's edge (the menu bar icon): a bright bar at the edge and an arrow from the note
        hole.style.cssText = `left:${r.x}px;top:${r.edge === 'top' ? 0 : H - 6}px;width:${r.w}px;height:6px;border-radius:6px`;
        const tw = tip.offsetWidth;
        tip.style.left = SW.clamp(r.x + r.w / 2 - tw + 40, 12, W - tw - 12) + 'px';
        tip.style.top = (r.edge === 'top' ? 26 : H - tip.offsetHeight - 26) + 'px';
        tip.dataset.arrow = r.edge;
        tip.style.setProperty('--ax', SW.clamp(r.x + r.w / 2 - parseFloat(tip.style.left), 20, tw - 20) + 'px');
        return;
      }
      delete tip.dataset.arrow;
      hole.style.cssText = `left:${r.x - pad}px;top:${r.y - pad}px;width:${r.w + pad * 2}px;height:${r.h + pad * 2}px;border-radius:${r.round ? '50%' : '16px'}`;
      const f = this.root.querySelector('.gd-fingers');
      if (st.fingers) {
        f.style.left = r.x + r.w / 2 - 22 + 'px';
        f.style.top = r.y + r.h * 0.35 + 'px';
      }
      // the note goes beside the target: left of it if there's room (Gloo and the panel are on the right), else above or below
      const tw = tip.offsetWidth,
        th = tip.offsetHeight,
        gap = 18;
      let x, y;
      if (r.x - pad - gap - tw > 12) {
        x = r.x - pad - gap - tw;
        y = SW.clamp(r.y + r.h / 2 - th / 2, 12, H - th - 12);
      } else if (r.y - pad - gap - th > 12) {
        x = SW.clamp(r.x + r.w / 2 - tw / 2, 12, W - tw - 12);
        y = r.y - pad - gap - th;
      } else {
        x = SW.clamp(r.x + r.w / 2 - tw / 2, 12, W - tw - 12);
        y = Math.min(H - th - 12, r.y + r.h + pad + gap);
      }
      tip.style.left = x + 'px';
      tip.style.top = y + 'px';
    },
    end(skipped) {
      clearInterval(this.tick);
      this.root.remove();
      this.open = false;
      setTimeout(() => this.o.refresh && this.o.refresh(), 0);
      this.o.d.guideDone = Date.now();
      this.o.store.save();
      SW.Analytics.track('guide_end', { at: this.i, skipped: !!skipped });
      this.o.done && this.o.done();
    },
  };
  SW.Guide = Guide;
})(window.SW);

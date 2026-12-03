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
      this.steps = [
        {
          target: gooRect,
          title: `This is ${name}`,
          text: `${name} lives here at the bottom of your screen while you work. Everything starts from ${name}.`,
        },
        {
          target: gooRect,
          title: 'Open the menu',
          text: mac ? `Tap ${name} with <b>two fingers</b> on your trackpad. With a mouse, right-click.` : `<b>Right-click</b> ${name}.`,
          fingers: mac,
          wait: () => o.menuOpen(),
          hint: mac ? 'Two-finger tap on ' + name : 'Right-click ' + name,
        },
        {
          target: () => rectOf($('#menu')),
          title: 'Everything is in here',
          text: `<ul class="gd-list"><li><b>Focus</b> starts a study session</li><li><b>Ask ${name}</b> for ideas when you’re stuck</li><li><b>Tasks</b> is your to-do list</li><li><b>Settings</b> for blocking and more</li></ul>`,
          wait: () => panelOn('tasks'),
          hint: 'Tap Tasks',
          enter: () => {
            if (!o.menuOpen()) o.showMenu();
          },
        },
        {
          target: () => rectOf($('.sw-add')),
          title: 'Add something to do',
          text: 'Type a task and press Enter. Try “History essay intro”, or anything you have due.',
          wait: () => o.d.tasks.length > this.t0.tasks,
          hint: 'Add a task',
          enter: () => {
            if (!panelOn('tasks')) SW.UI.open('tasks');
            setTimeout(() => $('.sw-add input') && $('.sw-add input').focus(), 200);
          },
        },
        {
          target: () => rectOf($('.sw-one')),
          title: 'Your one thing',
          text: 'The top task is the one to do next. <b>Start</b> makes a plan for it and starts a focus session. One thing at a time.',
        },
        {
          target: () => rectOf($('.sw-tabs [data-tab="focus"]')),
          title: 'Now open Focus',
          text: 'This is where the timer lives.',
          wait: () => panelOn('focus'),
          hint: 'Tap Focus',
        },
        {
          target: () => rectOf($('.sw-body')),
          title: 'What is focus?',
          text: `A focus session is a set stretch of time (25 minutes to start) on <b>one</b> thing, then a short break. While it runs, ${name}:<ul class="gd-list"><li>blocks YouTube, TikTok, games and other distractions</li><li>notices when you’re stuck and offers ideas</li><li>only counts a step when you really worked on it</li></ul>`,
          enter: () => {
            if (!panelOn('focus')) SW.UI.open('focus');
          },
        },
        {
          target: () => rectOf($('.sw-tabs [data-tab="settings"]')),
          title: 'Settings',
          text: '<b>Blocking</b>: how strict, and what to block. <b>Help</b>: the stuck check and the free AI. <b>General</b>: name, sounds, updates.',
          wait: () => panelOn('settings'),
          hint: 'Tap Settings to peek',
          skipLabel: 'Skip this',
        },
        {
          target: () => rectOf($('.sw-ask')),
          title: `Ask ${name} anything`,
          text: 'Stuck on a sentence or a problem? Ask here, like “give me ideas for my intro”. You get ideas and questions, not your work written for you.',
          enter: () => {
            if (!SW.UI.open_) SW.UI.open('focus');
          },
        },
        {
          target: gooRect,
          title: 'Start your first session',
          text: `Tap ${name} <b>once</b> (one finger, or a normal click).`,
          wait: () => SW.Cards.spec && ['ask', 'resume'].includes(SW.Cards.spec.k),
          hint: 'Tap ' + name + ' once',
          enter: () => {
            SW.UI.close();
            SW.Cards.hide();
          },
        },
        {
          target: () => rectOf(SW.Cards.el),
          title: 'Say what you’re working on',
          text: `Type it the way you’d say it, like “history essay for 45 min”. ${name} splits it into small steps and starts the timer.`,
          wait: () => SW.Cards.spec && SW.Cards.spec.k === 'plan' && o.focus.mode === 'focus',
          hint: 'Make a plan',
          enter: () => {
            if (SW.Cards.spec && SW.Cards.spec.k === 'resume') SW.Cards.askPlan('', null, true);
          },
        },
        {
          target: () => rectOf(SW.Cards.el),
          title: 'You’re focusing',
          text: `Check off each step when it’s done. ${name} looks at how long you really worked on it, so a step only counts when it adds up. Open a distraction and you’ll see the slime. Good luck!`,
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
      const st = this.steps[this.i];
      this.doneAt = 0;
      st.enter && st.enter();
      const tip = this.root.querySelector('.gd-tip');
      tip.querySelector('.gd-n').textContent = `${this.i + 1} of ${this.steps.length}`;
      tip.querySelector('h4').textContent = st.title;
      tip.querySelector('.gd-text').innerHTML = st.text;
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
        tip.style.left = (W - tip.offsetWidth) / 2 + 'px';
        tip.style.top = (H - tip.offsetHeight) / 2 + 'px';
        return;
      }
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
      this.o.d.guideDone = Date.now();
      this.o.store.save();
      SW.Analytics.track('guide_end', { at: this.i, skipped: !!skipped });
      this.o.done && this.o.done();
    },
  };
  SW.Guide = Guide;
})(window.SW);

/* Shared companion panel: Care, Focus, Tasks, Style, Settings + the "Ask Gloo" command bar, speech bubble and toasts.
   The desktop overlay shows it as a floating card next to Gloo; the phone app shows it as a bottom sheet. */
(function (SW) {
  const $ = (s, r = document) => r.querySelector(s);
  const h = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };
  const E = SW.esc;

  const UI = {
    tab: 'focus',
    open_: false,
    init(o) {
      Object.assign(this, o); // root, platform, store, brain, goo, focus, tasks, host
      this.d = this.store.data;
      this.bubbleEl = h('<div class="sw-bubble" aria-live="polite"></div>');
      this.root.appendChild(this.bubbleEl);
      this.toastEl = h('<div class="sw-toast" role="status" aria-live="polite"></div>');
      this.root.appendChild(this.toastEl);
      this.panel = h(`<div class="sw-panel ${this.platform}" role="dialog" aria-label="Companion menu" tabindex="-1">
        <header class="sw-head"><div class="sw-who"><b class="sw-name"></b><span class="sw-lvl"></span></div><div class="sw-bar" aria-hidden="true"><i></i></div><button class="sw-x" aria-label="Close"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
        <form class="sw-ask"><input name="q" autocomplete="off" placeholder="Ask ${E(this.d.name)}" aria-label="Ask ${E(this.d.name)}"><button aria-label="Send"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>
        <nav class="sw-tabs" role="tablist" aria-label="Sections">${(this.platform === 'mobile'
          ? [
              ['focus', 'Focus'],
              ['tasks', 'Tasks'],
              ['stats', 'Stats'],
              ['settings', 'Settings'],
            ]
          : [
              ['focus', 'Focus'],
              ['tasks', 'Tasks'],
              ['settings', 'Settings'],
            ]
        )
          .map(([k, l]) => `<button data-tab="${k}" role="tab" id="sw-tab-${k}" aria-controls="sw-body">${l}</button>`)
          .join('')}</nav>
        <section class="sw-body" id="sw-body" role="tabpanel"></section></div>`);
      this.root.appendChild(this.panel);
      this.panel.querySelector('.sw-x').onclick = () => this.close();
      this.panel.querySelector('.sw-tabs').onclick = (e) => {
        const b = e.target.closest('button');
        if (b) {
          this.tab = b.dataset.tab;
          this.render();
          SW.Sound.play('click');
        }
      };
      this.panel.querySelector('.sw-ask').onsubmit = (e) => {
        e.preventDefault();
        const i = e.target.q;
        this.command(i.value);
        i.value = '';
      };
      this.body = this.panel.querySelector('.sw-body');
      if (SW.A11y) SW.A11y.arrows(this.panel.querySelector('.sw-tabs'), '[role=tab]');
      this.focus.on('change', () => {
        if (this.open_ && this.tab === 'focus') this.render();
      });
      this.tasks.on('change', () => {
        if (this.open_ && this.tab === 'tasks') this.render();
      });
      setInterval(() => {
        if (this.open_ && this.tab === 'focus' && this.focus.mode !== 'idle') this.updTimer();
      }, 500);
      this.renderHead();
    },
    isOpen() {
      return this.open_;
    },
    open(tab) {
      if (tab) this.tab = { care: 'focus', style: 'settings' }[tab] || tab;
      this.open_ = true;
      this.panel.classList.add('on');
      this.render();
      // keyboard users land in the panel (the panel itself takes focus, so no ring shows for mouse users)
      if (!this.panel.contains(document.activeElement)) this.panel.focus({ preventScroll: true });
      SW.Analytics.track('panel_open', { tab: this.tab });
      this.host.panelChanged && this.host.panelChanged(true);
    },
    close() {
      this.open_ = false;
      this._setPage = null; // Settings opens on its menu next time
      this.panel.classList.remove('on');
      this.host.panelChanged && this.host.panelChanged(false);
    },
    toggle(tab) {
      this.open_ && (!tab || tab === this.tab) ? this.close() : this.open(tab);
    },
    renderHead() {
      const F = this.focus,
        today = F.minutesOn(0),
        goal = this.d.focus.dailyGoal;
      this.panel.querySelector('.sw-name').textContent = this.d.name;
      this.panel.querySelector('.sw-lvl').textContent = `${today} of ${goal} min today`;
      this.panel.querySelector('.sw-bar i').style.setProperty('--p', Math.min(100, Math.round((today / goal) * 100)));
      this.panel.querySelectorAll('.sw-tabs button').forEach((b) => {
        b.classList.toggle('on', b.dataset.tab === this.tab);
        b.setAttribute('aria-selected', b.dataset.tab === this.tab ? 'true' : 'false');
      });
      this.body.setAttribute('aria-labelledby', 'sw-tab-' + this.tab);
    },
    render() {
      const back = this.focusKey();
      this.renderHead();
      this.body.innerHTML = '';
      this.body.appendChild(this['tab_' + this.tab]());
      this.refocus(back);
      const aiEl = this.body.querySelector('[data-aistat]');
      if (aiEl && this.host.ai)
        this.host.ai.status(true).then((st) => {
          const auto = this.host.ai.setup && st.setup && st.setup.supported;
          aiEl.textContent =
            st.running && st.model
              ? `Using ${st.model} on this computer${st.vision ? ', which can read your screen' : ' (text only: gemma3:4b can also read your screen)'}.`
              : auto
                ? st.setup.busy
                  ? 'Setting up… '
                  : `Not set up yet. One download, about ${st.setup.gb} GB. `
                : !st.running
                  ? 'No AI found. Install Ollama (ollama.com), then run “ollama pull gemma3:4b”.'
                  : 'Ollama is running. Run “ollama pull gemma3:4b” in Terminal to add a model.';
          if (auto && !(st.running && st.model)) {
            const b = document.createElement('a');
            b.href = '#';
            b.textContent = st.setup.busy ? 'See progress' : 'Set it up';
            b.onclick = (e) => {
              e.preventDefault();
              this.close();
              SW.Cards.aiSetup(st, undefined, {});
            };
            aiEl.appendChild(b);
          }
        });
      this.body.scrollTop = 0;
    },

    // a re-render replaces the controls; remember which one had keyboard focus so it can get it back
    focusKey() {
      const a = document.activeElement;
      if (!a || !this.body.contains(a)) return null;
      const li = a.closest('[data-id]'),
        attr = ['data-a', 'data-f', 'data-p', 'data-s', 'data-g', 'data-mode', 'data-tint', 'data-sec'].find((k) => a.hasAttribute(k));
      const sel = attr ? `[${attr}="${a.getAttribute(attr)}"]` : a.classList[0] ? '.' + a.classList[0] : null;
      return sel ? (li ? `[data-id="${li.dataset.id}"] ${sel}` : sel) : null;
    },
    refocus(sel) {
      if (!sel) return;
      try {
        const t = this.body.querySelector(sel);
        if (t && t.offsetParent !== null) t.focus({ preventScroll: true });
      } catch (e) {}
    },

    /* ---------- speech bubble & toasts ---------- */
    say(text, ms = 3500) {
      const b = this.bubbleEl;
      b.textContent = text;
      b.classList.add('on');
      clearTimeout(this._bt);
      this._bt = setTimeout(() => b.classList.remove('on'), ms);
      this.host.bubbleChanged && this.host.bubbleChanged(true, ms);
    },
    // runs every frame: the size is measured once per text change (not every frame), and styles are only written when they change
    placeBubble(x, y, W) {
      const b = this.bubbleEl;
      if (!this._bsz || this._bsz.text !== b.textContent) this._bsz = { text: b.textContent, w: b.offsetWidth || 200, h: b.offsetHeight };
      const w = this._bsz.w,
        left = SW.clamp(x - w / 2, 8, (W || innerWidth) - w - 8),
        tf = `translate(${Math.round(left)}px, ${Math.round(y - this._bsz.h - 14)}px)`,
        tail = Math.round(SW.clamp(x - left, 18, w - 18)) + 'px';
      if (tf !== this._btf) b.style.transform = this._btf = tf;
      if (tail !== this._btail) b.style.setProperty('--tail', (this._btail = tail));
    },
    toast(text, ms = 2600) {
      const t = this.toastEl;
      t.textContent = text;
      t.classList.add('on');
      clearTimeout(this._tt);
      this._tt = setTimeout(() => t.classList.remove('on'), ms);
    },

    /* ---------- "Ask Gloo" ---------- */
    command(text) {
      const r = SW.parseCommand(text);
      SW.Analytics.track('command', { type: r.type });
      const B = this.brain;
      switch (r.type) {
        case 'empty':
          return;
        case 'remind': {
          const t = this.tasks.add(r.text, r.due);
          this.say(
            `Okay! I’ll remind you to ${t.text.toLowerCase()} ${SW.fmtDay(t.due).toLowerCase()} at ${SW.fmtTime(t.due)}.${r.guessed ? ' (I guessed one hour — add a time to change it.)' : ''}`,
            5000,
          );
          this.goo.setExpr('happy', 1.5);
          SW.Analytics.track('task_add', { via: 'ask', reminder: true });
          this.host.permission && this.host.permission();
          break;
        }
        case 'add': {
          this.tasks.add(r.text, r.due);
          this.say(`Added “${r.text}” to your list!`, 3500);
          this.goo.setExpr('happy', 1.2);
          SW.Analytics.track('task_add', { via: 'ask' });
          break;
        }
        case 'today': {
          const L = this.tasks.today();
          this.say(
            L.length
              ? `Today: ${L.slice(0, 4)
                  .map((t) => t.text + (t.due ? ' (' + SW.fmtTime(t.due) + ')' : ''))
                  .join(' • ')}${L.length > 4 ? ` • +${L.length - 4} more` : ''}`
              : 'Nothing on your list today. Want to add something?',
            7000,
          );
          this.open('tasks');
          break;
        }
        case 'focus': {
          const m = r.min || this.d.focus.preset;
          if (SW.Cards && SW.Cards.el) {
            this.close();
            SW.Cards.askPlan(undefined, r.min);
            break;
          }
          this.focus.start(m, m >= 45 ? 10 : 5);
          this.open('focus');
          break;
        }
        case 'focusStop':
          SW.Cards.leave('stop');
          break;
        case 'wake':
        case 'bed':
          this.say('I only do study stuff for now: tasks, focus and blocking.', 4000);
          break;
        case 'chat':
          B.chat(r.key);
          break;
        default:
          if (SW.Cards && SW.Cards.el) {
            this.close();
            const pref = this.d.settings.ai;
            if (pref === 'claude' || pref === 'chatgpt') SW.Cards.askAI(pref, text);
            else SW.Cards.aiHelp(text);
          } else B.say('unknown', null, 5000, true);
      }
      if (this.open_ && this.tab !== 'focus') this.render();
      else this.renderHead();
    },

    /* ---------- tabs ---------- */
    tab_focus() {
      const F = this.focus,
        d = this.d,
        today = F.minutesOn(0),
        week = F.weekMinutes();
      const mode = F.mode;
      const el = h(`<div class="sw-focus">
        <div class="sw-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg${mode === 'break' ? ' brk' : ''}" stroke-dasharray="326.7" style="stroke-dashoffset:${this.ringOffset()}"/></svg>
          <div><b class="sw-tl">${mode === 'idle' ? d.focus.preset + ':00' : SW.fmtMMSS(F.left)}</b><span class="sw-tm">${mode === 'idle' ? 'Ready' : mode === 'break' ? 'Break' : mode === 'paused' ? 'Paused' : 'Focusing'}</span></div></div>
        ${
          mode === 'idle'
            ? `<div class="sw-chips">${[
                [25, 5],
                [45, 10],
                [50, 10],
                [15, 3],
              ]
                .map(([a, b]) => `<button data-p="${a}" class="${d.focus.preset === a ? 'on' : ''}" aria-pressed="${d.focus.preset === a}">${a} / ${b}</button>`)
                .join(
                  '',
                )}<label class="sw-custom">Custom <input type="number" min="1" max="180" value="${d.focus.preset}"> min</label></div>
          <button class="sw-big" data-f="start">Start</button>`
            : `<div class="sw-row">${mode === 'paused' ? '<button data-f="resume">Resume</button>' : mode === 'break' ? '<button data-f="skip">Skip break</button>' : '<button data-f="pause">Pause</button>'}<button data-f="stop" class="ghost">${mode === 'break' ? 'Done' : 'End session'}</button></div>`
        }
        <div class="sw-goal"><span>Today</span><b>${today} / ${d.focus.dailyGoal} min</b><div class="sw-meter" aria-hidden="true"><i style="width:${Math.min(100, (today / d.focus.dailyGoal) * 100)}%"></i></div></div>
        <div class="sw-goal"><span>This week</span><b>${week} / ${d.focus.weeklyGoal} min</b><div class="sw-meter e" aria-hidden="true"><i style="width:${Math.min(100, (week / d.focus.weeklyGoal) * 100)}%"></i></div></div>
        <details><summary>Goals</summary>
          <label class="sw-in">Daily goal <input type="number" data-g="dailyGoal" min="5" max="720" value="${d.focus.dailyGoal}"> min</label>
          <label class="sw-in">Weekly goal <input type="number" data-g="weeklyGoal" min="10" max="5000" value="${d.focus.weeklyGoal}"> min</label></details>
        <button class="sw-statslink" data-f="stats">See your study stats</button>
        </div>`);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.p) {
          d.focus.preset = +b.dataset.p;
          this.store.save();
          this.render();
        }
        const f = b.dataset.f;
        if (!f) return;
        if (f === 'start') {
          const m = +el.querySelector('.sw-custom input').value || d.focus.preset;
          F.start(m, m >= 45 ? 10 : 5);
        }
        if (f === 'stats') {
          if (this.host.openStats) this.host.openStats();
          else this.open('stats');
          return;
        }
        if (f === 'pause' || f === 'stop') {
          this.close();
          return SW.Cards.leave(f);
        }
        if (f === 'resume') F.resume();
        if (f === 'skip') F.skipBreak();
      });
      el.querySelectorAll('[data-g]').forEach(
        (i) =>
          (i.onchange = () => {
            d.focus[i.dataset.g] = SW.clamp(+i.value || 1, 1, 5000);
            this.store.save();
          }),
      );
      const ci = el.querySelector('.sw-custom input');
      if (ci)
        ci.onchange = () => {
          d.focus.preset = SW.clamp(+ci.value || 25, 1, 180);
          this.store.save();
        };
      setTimeout(() => this.updTimer(), 0);
      return el;
    },
    updTimer() {
      const F = this.focus,
        el = this.body;
      const tl = el.querySelector('.sw-tl'),
        fg = el.querySelector('.sw-ring .fg');
      if (!tl || !fg) return;
      if (F.mode !== 'idle') tl.textContent = SW.fmtMMSS(F.left);
      fg.style.strokeDashoffset = this.ringOffset();
      fg.classList.toggle('brk', F.mode === 'break');
    },
    // the ring is drawn at its real value from the start, so re-renders don't sweep it up from empty
    ringOffset() {
      const F = this.focus;
      return (326.7 * (1 - (F.mode === 'idle' ? 0 : F.progress))).toFixed(1);
    },
    tab_stats() {
      const el = h('<div class="sw-stats"></div>');
      SW.Stats.render(el, this.d, { days: 7, compact: true });
      return el;
    },
    tab_tasks() {
      const d = this.d,
        T = this.tasks,
        now = Date.now();
      const el = h(`<div class="sw-tasks">
        <form class="sw-add"><input name="t" placeholder="Add a task" aria-label="Add a task" autocomplete="off"><button>Add</button></form>
        ${(() => {
          // the one thing: the first open task, with a button to start focusing on it
          const one = T.sorted().find((t) => !t.done);
          return one
            ? `<div class="sw-one" data-id="${one.id}"><small>Up next</small><b>${E(one.text)}</b><button data-a="startone" aria-label="Start focusing on ${E(one.text)}">Start</button></div>`
            : '';
        })()}
        <ul class="sw-list" aria-label="Tasks">${
          T.sorted()
            .map(
              (t) =>
                `<li class="${t.done ? 'done' : ''}" data-id="${t.id}"><button class="ck" aria-label="${E(t.text)}: done" aria-pressed="${!!t.done}">${t.done ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}</button><span>${E(t.text)}</span>${t.due ? `<em class="${!t.done && t.due < now ? 'late' : ''}">${SW.fmtDay(t.due)} ${SW.fmtTime(t.due)}</em>` : ''}<button class="rm" aria-label="Delete ${E(t.text)}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`,
            )
            .join('') || '<li class="empty">Add what you need to get done. The top one is your one thing.</li>'
        }</ul>
        ${d.tasks.some((t) => t.done) ? '<button class="sw-link" data-a="clear">Clear finished</button>' : ''}
        ${d.routine.wake || d.routine.bed || d.routine.morning.length ? `<p class="sw-hint">${E([d.routine.wake && 'Wake-up ' + d.routine.wake, d.routine.bed && 'Bedtime ' + d.routine.bed].filter(Boolean).join(' · '))} <button class="sw-link" data-a="noroutine">Turn off old reminders</button></p>` : ''}</div>`);
      el.querySelector('.sw-add').onsubmit = (e) => {
        e.preventDefault();
        const v = e.target.t.value.trim();
        if (!v) return;
        const x = SW.extractTime(v);
        T.add(x.text ? x.text[0].toUpperCase() + x.text.slice(1) : v, x.due);
        SW.Analytics.track('task_add', { via: 'list' });
        if (x.due) this.host.permission && this.host.permission();
      };
      el.querySelector('.sw-list').onclick = (e) => {
        const li = e.target.closest('li[data-id]');
        if (!li) return;
        if (e.target.closest('.ck')) {
          const t = T.toggle(li.dataset.id);
        } else if (e.target.closest('.rm')) T.remove(li.dataset.id);
      };
      const cl = el.querySelector('[data-a=clear]');
      if (cl) cl.onclick = () => T.clearDone();
      const nr = el.querySelector('[data-a=noroutine]');
      if (nr)
        nr.onclick = () => {
          d.routine = { wake: '', bed: '', morning: [], fired: {} };
          this.store.save();
          this.render();
        };
      // "Start" on the one thing: plan a focus session around it
      const so = el.querySelector('[data-a=startone]');
      if (so)
        so.onclick = () => {
          const t = d.tasks.find((x) => x.id === so.closest('.sw-one').dataset.id);
          this.close();
          SW.Analytics.track('one_thing_start', {});
          if (t) SW.Cards.makePlan ? SW.Cards.makePlan(t.text) : SW.Cards.askPlan(t.text, null, true);
        };
      setTimeout(() => {
        const i = el.querySelector('.sw-add input');
        // unless a re-render just gave focus back to a task's own button
        if (i && this.platform === 'desktop' && !el.contains(document.activeElement)) i.focus();
      }, 30);
      return el;
    },
    tab_settings() {
      const d = this.d,
        s = d.settings,
        desk = this.platform === 'desktop',
        lk = this.host.strictActive && this.host.strictActive() ? ' disabled' : ''; // a strict session can't be loosened halfway
      const tg = (k, label, sub, on, dis) =>
        `<label class="sw-tg"><span>${label}${sub ? `<small class="sw-sub">${sub}</small>` : ''}</span><input type="checkbox" role="switch" data-s="${k}" ${on ? 'checked' : ''}${dis || ''}></label>`;
      const mode = !s.guard ? 'off' : s.lock === 'strict' ? 'strict' : 'nudge',
        modeName = { off: 'Off', nudge: 'Remind me', strict: 'Lock me in' }[mode],
        blocked = [
          s.blockSocial !== false && 'social',
          s.blockVideo !== false && 'video',
          s.blockGames !== false && 'games',
          s.blockChat !== false && 'messaging',
        ].filter(Boolean);
      // Settings is a short menu; each row opens one simple page. Rarely used things live under "More".
      const row = (id, title, sub) =>
        `<button class="set-row" data-sec="${id}"><span><b>${title}</b><small>${E(sub)}</small></span><i aria-hidden="true">›</i></button>`;
      const page = (id, title, body) =>
        `<section class="set-page" data-page="${id}" hidden><button class="set-back" data-back aria-label="Back to Settings">‹ Settings</button><h3>${title}</h3>${body}</section>`;
      const el = h(`<div class="sw-settings">
        <div class="set-home">
          ${desk ? row('focus', 'Blocking', mode === 'off' ? 'Off' : `${modeName} · ${blocked.join(', ') || 'nothing'}`) : ''}
          ${row('help', 'Help', [s.stuck !== false ? 'Notices when you’re stuck' : 'Stuck check off', s.honesty !== false ? 'checks your work' : ''].filter(Boolean).join(' · '))}
          ${row('more', 'General', desk ? 'Name, sounds, updates, phone' : 'Name, sounds, phone')}
        </div>
        ${
          desk
            ? page(
                'focus',
                'Blocking',
                `<div class="set-seg" data-mode role="group" aria-label="Blocking">${[
                  ['off', 'Off'],
                  ['nudge', 'Remind me'],
                  ['strict', 'Lock me in'],
                ]
                  .map(([v, l]) => `<button data-mode="${v}" class="${mode === v ? 'on' : ''}" aria-pressed="${mode === v}"${lk}>${l}</button>`)
                  .join('')}</div>
          <p class="sw-hint">${mode === 'strict' ? 'Distractions get slimed during focus and you’re taken back to your work.' : mode === 'nudge' ? 'A small note when you drift during focus.' : 'Nothing is blocked during focus.'}${lk ? ' Locked until this session ends.' : ''}</p>
          <div class="set-label">Block during focus</div>
          ${tg('blockSocial', 'Social media', 'Instagram, TikTok, X, Reddit, Snapchat…', s.blockSocial !== false, lk)}
          ${tg('blockVideo', 'Video and streaming', 'YouTube, Netflix, Twitch, Hulu…', s.blockVideo !== false, lk)}
          ${tg('blockGames', 'Games', 'Steam, Roblox, Minecraft, Fortnite…', s.blockGames !== false, lk)}
          ${tg('blockChat', 'Messaging', 'Discord, WhatsApp, iMessage…', s.blockChat !== false, lk)}
          ${tg('allowMusic', 'Allow music', 'Spotify, Apple Music, YouTube Music', s.allowMusic !== false, lk)}
          <details class="set-more"><summary>More options</summary>
            ${tg('strictEnd', 'Let me end strict sessions early', 'From your work only, after a 10-second wait', s.strictEnd !== false, lk)}
            ${tg('onFull', 'Show over full-screen apps', 'Keeps full-screen videos blocked too', s.onFull !== false, lk)}
            <label class="sw-in set-col">Also block <textarea data-dl rows="2" placeholder="slack, nytimes.com">${E(s.distract && s.distract.trim().toLowerCase() !== 'youtube, netflix, tiktok, instagram, reddit, twitter, x.com, facebook, twitch, hulu, disneyplus, primevideo, steam, roblox, minecraft' ? s.distract : '')}</textarea></label>
            ${this.host.permSetup ? '<div class="sw-row"><button data-a="perms">Check permissions</button></div>' : ''}
            ${this.host.lastSeen && this.host.lastSeen() ? `<p class="sw-hint">Last window ${E(d.name)} saw: <b>${E(this.host.lastSeen())}</b></p>` : ''}
            <p class="sw-hint">Only during focus, and only the name and address of the app or tab in front. Nothing is saved.</p>
          </details>`,
              )
            : ''
        }
        ${page(
          'help',
          'Help',
          `${tg('stuck', 'Notice when I’m stuck', 'And offer ideas to get you going', s.stuck !== false)}
          ${tg('honesty', 'Check my work', 'Steps only count when you really worked on them', s.honesty !== false)}
          ${
            this.host.ai
              ? `${tg('aiHelp', 'Free AI help', 'Runs on this computer, nothing goes online', s.aiHelp !== false)}${
                  window.desk && window.desk.platform === 'darwin'
                    ? tg(
                        'nextLine',
                        'Suggest the next line',
                        'When you pause while writing in a focus session. Tab to keep it',
                        s.nextLine !== false,
                      )
                    : ''
                }<p class="sw-hint" data-aistat>Checking…</p>`
              : ''
          }
          <details class="set-more"><summary>More options</summary>
            ${tg('hints', 'Hints instead of answers', '', s.hints !== false)}
            ${tg('checkins', 'Check-ins during a session', '', s.checkins !== false)}
            ${this.host.ai ? tg('aiScreen', 'Let the AI see my screen when I ask', 'One picture of your work window, never saved', s.aiScreen !== false) : ''}
            ${desk ? tg('shot', 'Add a screenshot when I ask Claude or ChatGPT', '', s.shot) : ''}
            <label class="sw-in">Bigger questions go to <select data-s="ai"><option value="ask" ${s.ai === 'ask' ? 'selected' : ''}>Let me choose</option><option value="claude" ${s.ai === 'claude' ? 'selected' : ''}>Claude</option><option value="chatgpt" ${s.ai === 'chatgpt' ? 'selected' : ''}>ChatGPT</option></select></label>
          </details>`,
        )}
        ${page(
          'more',
          'General',
          `<label class="sw-in">Name <input data-name value="${E(d.name)}" maxlength="16"></label>
          ${tg('sound', 'Sounds', '', s.sound)}
          ${
            SW.A11y
              ? SW.A11y.os()
                ? tg('reduceMotion', 'Reduce motion', 'On because your computer asks for less motion', true, ' disabled')
                : tg('reduceMotion', 'Reduce motion', 'Shorter, calmer animations', !!s.reduceMotion)
              : ''
          }
          ${desk ? tg('startup', 'Open when I log in', '', s.startup) : ''}
          ${
            desk && window.desk && window.desk.platform === 'darwin'
              ? tg('showDock', 'Show Gloo in the Dock', 'Click it to bring Gloo back. Gloo still shows over full-screen apps while that’s on', !!s.showDock)
              : ''
          }
          <div class="sw-row">${desk ? '<button data-a="updates">Check for updates</button>' : ''}${this.host.phoneQR ? '<button data-a="qr">Send to my phone</button>' : ''}</div>
          <details class="set-more"><summary>More options</summary>
          <div class="sw-in"><span id="sw-color">Color</span><span class="sw-swatches" role="group" aria-labelledby="sw-color">${Object.keys(SW.TINTS)
            .map(
              (id) =>
                `<button data-tint="${id}" class="${d.tint === id ? 'on' : ''}" aria-pressed="${d.tint === id}" title="${E(SW.Prog.CATALOG.tint[id] ? SW.Prog.CATALOG.tint[id][0] : id)}" style="background:${SW.TINTS[id].c[2]}"></button>`,
            )
            .join('')}</span></div>
          ${
            desk
              ? `<label class="sw-in">Size <select data-s="size">${[
                  ['0.8', 'Small'],
                  ['1', 'Medium'],
                  ['1.25', 'Large'],
                ]
                  .map(([v, l]) => `<option value="${v}" ${String(s.size) === v ? 'selected' : ''}>${l}</option>`)
                  .join('')}</select></label>`
              : ''
          }
          <label class="sw-in">How much ${E(d.name)} talks <select data-s="chatty">${['Never', 'Rarely', 'Sometimes', 'Often'].map((l, i) => `<option value="${i}" ${s.chatty === i ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          ${tg('quiet', 'Quiet mode', 'No speech bubbles', s.quiet)}
            ${desk ? tg('onTop', 'Stay on top of other windows', '', s.onTop) : ''}
            ${desk ? tg('updates', 'Check for updates on my own', 'Nothing about you is sent', s.updates !== false) : ''}
            <div class="sw-row">${this.host.guide ? '<button data-a="guide">Show me around</button>' : ''}${this.host.tour ? '<button data-a="tour">Setup tour</button>' : ''}${desk ? '<button data-a="hide">Hide for 30 min</button>' : ''}</div>
          ${
            desk
              ? `<div class="set-label">Claude</div><div class="sw-aicard"><b>Talk to ${E(d.name)} from Claude</b><span class="${s.claudeLast && Date.now() - s.claudeLast < 864e5 * 7 ? 'ok' : ''}">${s.claudeLast ? 'Last used ' + SW.fmtDay(s.claudeLast).toLowerCase() : 'Not connected yet'}</span>
          <div class="sw-row"><button data-a="claudeext">How to connect</button></div>
          ${tg('claudeBridge', 'Allow Claude to connect', '', s.claudeBridge !== false)}
          ${tg('claudeSee', 'Let Claude see my screen when I ask', '', s.claudeSee)}
          ${tg('aiWrite', 'Let Claude add tasks and start timers', '', s.aiWrite !== false)}</div>`
              : ''
          }
            <div class="set-label">Privacy</div>
            <p class="sw-hint">Everything stays on this device.</p>
            ${tg('memory', 'Remember when I was last here', '', s.memory)}
            <div class="sw-row"><button data-a="export">Copy companion code</button><button data-a="import" class="ghost">Paste a code</button></div>
            <div class="sw-row"><button data-a="log" class="ghost">Download test log</button><button data-a="reset" class="danger">Start over</button></div>
          </details>`,
        )}
        </div>`);
      // the menu: open a page, go back
      const go = (id, from) => {
        const had = el.contains(document.activeElement);
        el.querySelector('.set-home').hidden = !!id;
        el.querySelectorAll('.set-page').forEach((p) => (p.hidden = p.dataset.page !== id));
        this._setPage = id || null;
        el.scrollTop = 0;
        // the pressed button is hidden now: give keyboard focus to the matching one on the new view
        const to = id ? el.querySelector(`[data-page="${id}"] [data-back]`) : from && el.querySelector(`[data-sec="${from}"]`);
        if (to && had) to.focus({ preventScroll: true });
      };
      el.querySelectorAll('[data-sec]').forEach((b) => (b.onclick = () => go(b.dataset.sec)));
      el.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => go(null, this._setPage)));
      if (this._setPage && el.querySelector(`[data-page="${this._setPage}"]`)) go(this._setPage);
      // Off / Remind me / Lock me in: one control for the guard and how strict it is
      el.querySelectorAll('[data-mode] button').forEach(
        (b) =>
          (b.onclick = () => {
            const v = b.dataset.mode;
            s.guard = v !== 'off';
            if (v !== 'off') s.lock = v;
            this.store.save();
            this.host.settingsChanged && this.host.settingsChanged('guard');
            this.host.settingsChanged && this.host.settingsChanged('lock');
            SW.Analytics.track('setting', { k: 'mode', v });
            this.render();
          }),
      );
      const dl = el.querySelector('[data-dl]');
      if (dl)
        dl.onchange = () => {
          s.distract = dl.value.slice(0, 600);
          this.store.save();
        };
      el.querySelector('[data-name]').onchange = (e) => {
        d.name = e.target.value.trim().slice(0, 16) || 'Gloo';
        this.store.save();
        this.renderHead();
        this.panel.querySelector('.sw-ask input').placeholder = `Ask ${d.name}…`;
      };
      el.querySelectorAll('[data-s]').forEach(
        (i) =>
          (i.onchange = () => {
            const k = i.dataset.s;
            s[k] = i.type === 'checkbox' ? i.checked : k === 'ai' || k === 'lock' ? i.value : +i.value;
            if (k === 'sound') SW.Sound.enabled = s.sound;
            this.store.save();
            this.host.settingsChanged && this.host.settingsChanged(k);
            SW.Analytics.track('setting', { k, v: s[k] });
          }),
      );
      el.onclick = async (e) => {
        const b = e.target.closest('button[data-a]');
        if (!b) return;
        const a = b.dataset.a;
        if (a === 'hide') {
          this.close();
          this.host.hideFor(30);
        }
        if (a === 'qr') {
          this.close();
          this.host.phoneQR();
        }
        if (a === 'guide') {
          this.close();
          this.host.guide && this.host.guide();
        }
        if (a === 'tour') {
          this.close();
          this.host.tour && this.host.tour(true);
        }
        if (a === 'perms') {
          this.close();
          this.host.permSetup && this.host.permSetup();
        }
        if (a === 'updates') {
          this.host.checkUpdates ? this.host.checkUpdates() : this.toast('Updates only work in the desktop app');
        }
        if (a === 'claudeext') {
          this.host.claudeHelp ? this.host.claudeHelp() : this.toast('Open the README for setup steps');
        }
        if (a === 'export') {
          const code = this.store.exportCode();
          try {
            await navigator.clipboard.writeText(code);
            this.toast('Code copied');
          } catch (err) {
            prompt('Copy this companion code:', code);
          }
          SW.Analytics.track('export_code');
        }
        if (a === 'import') {
          const code = prompt('Paste the companion code from your other device:');
          if (!code) return;
          try {
            this.store.importCode(code);
            this.toast('Welcome back, ' + this.store.data.name + '!');
            setTimeout(() => location.reload(), 600);
          } catch (err) {
            this.toast(err.message);
          }
        }
        if (a === 'log') this.host.download('gloo-test-log.json', SW.Analytics.export());
        if (a === 'reset') {
          if (confirm('Start over with a brand-new companion? This erases everything saved on this device.')) {
            this.store.reset();
            SW.Analytics.clear();
            location.reload();
          }
        }
      };
      el.querySelectorAll('[data-tint]').forEach(
        (b) =>
          (b.onclick = () => {
            d.tint = b.dataset.tint;
            this.goo.tint = d.tint;
            this.goo.setExpr('happy', 1.2);
            this.store.save();
            this.render();
            this.host.styleChanged && this.host.styleChanged();
          }),
      );
      return el;
    },

    /* ---------- first run ---------- */
    adopt(done) {
      const el =
        h(`<div class="sw-adopt"><div class="sw-card"><h2>Meet your companion</h2><p>It keeps you company while you work, and keeps you honest when you focus.</p>
        <label>Name <input value="Gloo" maxlength="16"></label><button class="sw-big">Continue</button><small>Everything stays on this device.</small></div></div>`);
      this.root.appendChild(el);
      const go = () => {
        const v = el.querySelector('input').value.trim() || 'Gloo';
        this.d.name = v.slice(0, 16);
        this.d.adopted = true;
        this.d.adoptedAt = Date.now();
        this.store.save(true);
        el.remove();
        SW.Analytics.track('adopt', { renamed: v !== 'Gloo' });
        this.renderHead();
        done && done();
      };
      el.querySelector('button').onclick = go;
      el.querySelector('input').onkeydown = (e) => {
        if (e.key === 'Enter') go();
      };
      this.host.panelChanged && this.host.panelChanged(true);
    },
  };
  SW.UI = UI;
})(window.SW);

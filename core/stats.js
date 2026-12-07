/* Gloo — study stats. One renderer for the desktop dashboard window and the phone's Stats tab.
   Reads only the focus history already kept on this device. */
(function (SW) {
  const DAY = 864e5;
  const E = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const dur = (m) => {
    m = Math.round(m || 0);
    if (m < 60) return m + 'm';
    const h = Math.floor(m / 60),
      r = m % 60;
    return r ? `${h}h ${r}m` : `${h}h`;
  };
  const midnight = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayName = (t) => {
    const d = new Date(t);
    return `${WD[d.getDay()]}, ${MO[d.getMonth()]} ${d.getDate()}`;
  };
  const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  const WHY = {
    distracted: 'got distracted',
    stuck: 'got stuck',
    time: 'ran out of time',
    finished: 'finished early',
    quit: 'quit Gloo',
    closed: 'Gloo was closed',
  };
  function summarize(data, days) {
    const H = (data.focus && data.focus.history) || [],
      now = Date.now(),
      today = midnight(now);
    const byDay = new Map();
    H.forEach((h) => {
      const k = midnight(h.at);
      const v = byDay.get(k) || { min: 0, n: 0 };
      v.min += h.min;
      v.n++;
      byDay.set(k, v);
    });
    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const k = midnight(today - i * DAY + 3 * 36e5);
      const v = byDay.get(k) || { min: 0, n: 0 };
      series.push({ t: k, min: v.min, n: v.n });
    }
    const sum = (from) => H.filter((h) => h.at >= from).reduce((a, h) => a + h.min, 0);
    let streak = 0;
    for (let i = 0; ; i++) {
      const k = midnight(today - i * DAY + 3 * 36e5);
      if (byDay.has(k)) streak++;
      else if (i === 0) continue;
      else break;
      if (i > 3650) break;
    }
    const inRange = H.filter((h) => h.at >= today - (days - 1) * DAY);
    const withPct = inRange.filter((h) => h.focusPct != null),
      pct = withPct.length
        ? Math.round(
            withPct.reduce((a, h) => a + h.focusPct * h.min, 0) /
              Math.max(
                1,
                withPct.reduce((a, h) => a + h.min, 0),
              ),
          )
        : null;
    // insights: when you focus most, and what you spent the most time on
    const parts = [
        ['morning', 5, 12],
        ['afternoon', 12, 17],
        ['evening', 17, 22],
        ['late night', 22, 29],
      ],
      byPart = {};
    inRange.forEach((h) => {
      let hr = new Date(h.at).getHours();
      if (hr < 5) hr += 24;
      const p = parts.find(([, a, b]) => hr >= a && hr < b);
      if (p) byPart[p[0]] = (byPart[p[0]] || 0) + h.min;
    });
    const best = Object.entries(byPart).sort((a, b) => b[1] - a[1])[0];
    const byGoal = {};
    inRange.forEach((h) => {
      if (h.goal) byGoal[h.goal] = (byGoal[h.goal] || 0) + h.min;
    });
    const top = Object.entries(byGoal).sort((a, b) => b[1] - a[1])[0];
    const done = inRange.filter((h) => h.done).length;
    // how sessions felt (one tap after each session) and why they ended early
    const ratings = { great: 0, ok: 0, rough: 0 };
    inRange.forEach((h) => {
      if (ratings[h.rating] != null) ratings[h.rating]++;
    });
    const whyEnd = {};
    inRange.forEach((h) => {
      const r = h.why || h.left;
      if (!h.done && r) whyEnd[r] = (whyEnd[r] || 0) + 1;
    });
    const coachLog = ((data.coach && data.coach.log) || []).filter((e) => e.at >= today - (days - 1) * DAY);
    const coach = { total: coachLog.length, helped: coachLog.filter((e) => e.outcome === 'split' || e.outcome === 'hint').length };
    const weekN = H.filter((h) => h.at >= today - 6 * DAY).length;
    return {
      series,
      weekN,
      today: sum(today),
      week: sum(today - 6 * DAY),
      range: inRange.reduce((a, h) => a + h.min, 0),
      streak,
      pct,
      best,
      top,
      done,
      ratings,
      whyEnd,
      coach,
      sessions: inRange.length,
      list: H.slice().reverse(),
      goal: (data.focus && data.focus.dailyGoal) || 60,
    };
  }

  function chart(s, compact, grow) {
    const max = Math.max(s.goal, ...s.series.map((d) => d.min), 30),
      step = max > 240 ? 120 : max > 120 ? 60 : 30,
      top = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = 0; v <= top; v += step) ticks.push(v);
    const many = s.series.length > 10,
      lab = (d, i) =>
        many
          ? i % 7 === (s.series.length - 1) % 7
            ? `${MO[new Date(d.t).getMonth()]} ${new Date(d.t).getDate()}`
            : ''
          : WD[new Date(d.t).getDay()];
    return `<div class="st-chart${many ? ' many' : ''}${compact ? ' compact' : ''}${grow ? ' grow' : ''}" role="img" aria-label="${E('Time studied per day: ' + s.series.map((d) => `${dayName(d.t)} ${d.min ? dur(d.min) : 'none'}`).join(', ') + `. Daily goal ${dur(s.goal)}.`)}">
      <div class="st-grid">${ticks.map((v) => `<div style="bottom:${(v / top) * 100}%"><span>${v ? dur(v) : '0'}</span></div>`).join('')}
        <div class="st-goal" style="bottom:${(s.goal / top) * 100}%"><span>Goal ${dur(s.goal)}</span></div></div>
      <div class="st-bars">${s.series
        .map(
          (
            d,
            i,
          ) => `<div class="st-col${i === s.series.length - 1 ? ' today' : ''}" data-tip="${E(dayName(d.t))}|${d.min ? dur(d.min) : 'No study'}${d.n ? ' · ' + d.n + (d.n === 1 ? ' session' : ' sessions') : ''}">
        <i style="height:${d.min ? Math.max(1.5, (d.min / top) * 100) : 0}%"></i><b>${lab(d, i)}</b></div>`,
        )
        .join('')}</div>
      <div class="st-tip"></div></div>`;
  }

  function sessions(s, compact) {
    const L = s.list.slice(0, compact ? 8 : 60);
    if (!L.length) return `<p class="st-empty">No sessions yet. Click Gloo to start one.</p>`;
    return `<div class="st-table${compact ? ' compact' : ''}"><div class="st-tr st-th"><span>When</span><span>What</span><span>Time</span>${compact ? '' : '<span>Steps</span><span>Focus</span>'}</div>
      ${L.map((h) => `<div class="st-tr"><span><b>${E(dayName(h.at))}</b><small>${E(clock(h.at))}</small></span><span class="st-what">${h.goal ? E(h.goal) : '<em>Timer only</em>'}${h.done ? '' : ` <small class="st-early">ended early${WHY[h.why || h.left] ? ' · ' + WHY[h.why || h.left] : ''}</small>`}${h.rating ? ` <small class="st-rate st-${E(h.rating)}">${{ great: 'Great', ok: 'Okay', rough: 'Rough' }[h.rating] || ''}</small>` : ''}</span><span>${dur(h.min)}</span>${compact ? '' : `<span>${h.steps ? `${h.stepsDone}/${h.steps}` : '–'}</span><span>${h.focusPct != null ? `<i class="st-pct"><i style="width:${h.focusPct}%"></i></i>${h.focusPct}%` : '–'}</span>`}</div>`).join('')}</div>`;
  }

  // "Send feedback": opens a prefilled email to the Gloo team. Only counts go in it, never goals, titles or sites.
  const FEEDBACK = 'mailto:support@gloostudy.com';
  function feedbackUrl(data) {
    const s = summarize(data, 30),
      ends = Object.entries(s.whyEnd)
        .map(([k, v]) => `${WHY[k] || k} ${v}`)
        .join(', ');
    const body = [
      'What worked, what didn’t, what you wish Gloo did:',
      '',
      '',
      '---',
      'Numbers from Gloo for the last 30 days (no goals, titles or sites):',
      `- Sessions: ${s.sessions}, finished: ${s.done}, minutes: ${s.range}`,
      `- Felt great / okay / rough: ${s.ratings.great} / ${s.ratings.ok} / ${s.ratings.rough}`,
      `- Ended early: ${ends || 'none'}`,
      `- “Stuck?” check-ins helped: ${s.coach.helped} of ${s.coach.total}`,
      `- Focus: ${s.pct != null ? s.pct + '%' : 'n/a'}`,
      `- Device: ${typeof navigator !== 'undefined' ? (/Mac/.test(navigator.platform) ? 'Mac' : /Win/.test(navigator.platform) ? 'Windows' : /iPhone|iPad|Android/.test(navigator.userAgent) ? 'Phone' : navigator.platform) : ''}`,
    ].join('\n');
    return `${FEEDBACK}?subject=${encodeURIComponent('Gloo feedback')}&body=${encodeURIComponent(body)}`;
  }

  function render(el, data, opts) {
    const o = Object.assign({ days: 7, compact: false, onRange: null, onStart: null, grow: false }, opts),
      s = summarize(data, o.days);
    const tiles = [
      ['Today', dur(s.today), s.today >= s.goal ? 'Goal reached' : `${dur(Math.max(0, s.goal - s.today))} to your goal`],
      ['Last 7 days', dur(s.week), `${s.weekN} session${s.weekN === 1 ? '' : 's'}`],
      ['Streak', s.streak + (s.streak === 1 ? ' day' : ' days'), s.streak ? 'Days in a row with a session' : 'Study today to start one'],
      ['Focus', s.pct != null ? s.pct + '%' : '–', s.pct != null ? 'Of session time actually working' : 'Shows after a planned session'],
    ];
    const ins = [];
    if (s.best) ins.push(`You study most in the <b>${s.best[0]}</b>.`);
    if (s.top) ins.push(`Most time on <b>${E(s.top[0])}</b> (${dur(s.top[1])}).`);
    if (s.done && s.sessions) ins.push(`You finished <b>${s.done} of ${s.sessions}</b> sessions you started.`);
    if (s.ratings.great + s.ratings.ok + s.ratings.rough)
      ins.push(`How sessions felt: <b>${s.ratings.great}</b> great, <b>${s.ratings.ok}</b> okay, <b>${s.ratings.rough}</b> rough.`);
    const topEnd = Object.entries(s.whyEnd).sort((a, b) => b[1] - a[1])[0];
    if (topEnd) ins.push(`Most common reason a session ended early: <b>${E(WHY[topEnd[0]] || topEnd[0])}</b>.`);
    if (s.coach.total)
      ins.push(`${E(data.name || 'Gloo')}’s “stuck?” check-ins helped <b>${s.coach.helped} of ${s.coach.total}</b> times.`);
    const ae = document.activeElement,
      keep = ae && el.contains(ae) ? (ae.dataset.days ? `[data-days="${ae.dataset.days}"]` : ae.className ? '.' + ae.className.split(' ')[0] : '') : '';
    el.innerHTML = `<div class="st${o.compact ? ' compact' : ''}">
      ${
        o.compact
          ? ''
          : `<header class="st-head"><div><h1>Your study</h1><p>${E(data.name || 'Gloo')} keeps this on your device only.</p></div><div class="st-actions"><div class="st-seg" role="group" aria-label="Range">${[
              [7, 'Week'],
              [30, 'Month'],
            ]
              .map(([d, l]) => `<button data-days="${d}" class="${o.days === d ? 'on' : ''}" aria-pressed="${o.days === d}">${l}</button>`)
              .join('')}</div>${o.onStart ? '<button class="st-start">Start a session</button>' : ''}</div></header>`
      }
      <div class="st-tiles">${tiles.map(([k, v, sub]) => `<div><span>${k}</span><b>${v}</b><small>${sub}</small></div>`).join('')}</div>
      <section class="st-card"><h2>Time studied</h2>${chart(s, o.compact, o.grow)}</section>
      ${ins.length ? `<section class="st-card st-ins"><h2>Patterns</h2><ul>${ins.map((x) => `<li>${x}</li>`).join('')}</ul></section>` : ''}
      <section class="st-card"><h2>Sessions</h2>${sessions(s, o.compact)}</section>
      <p class="st-fb"><a href="${E(feedbackUrl(data))}" target="_blank" rel="noopener">Send feedback to the Gloo team</a><span> Opens an email with your numbers filled in. You can edit it before sending.</span></p></div>`;
    el.querySelectorAll('[data-days]').forEach((b) => (b.onclick = () => o.onRange && o.onRange(+b.dataset.days)));
    // a redraw replaces the page: keyboard focus goes back to the same button (Week / Month)
    if (keep && el.querySelector(keep)) el.querySelector(keep).focus({ preventScroll: true });
    const st = el.querySelector('.st-start');
    if (st) st.onclick = () => o.onStart();
    // hover tooltip for each day
    const ch = el.querySelector('.st-chart'),
      tip = ch && ch.querySelector('.st-tip');
    if (ch)
      ch.querySelectorAll('.st-col').forEach((c) => {
        const show = () => {
          const [a, b] = c.dataset.tip.split('|');
          tip.innerHTML = `<b>${a}</b>${b}`;
          const r = c.getBoundingClientRect(),
            R = ch.getBoundingClientRect();
          tip.style.left = SW.clamp ? SW.clamp(r.left - R.left + r.width / 2, 60, R.width - 60) + 'px' : r.left - R.left + 'px';
          tip.classList.add('on');
          c.classList.add('hov');
        };
        const hide = () => {
          tip.classList.remove('on');
          c.classList.remove('hov');
        };
        c.addEventListener('mouseenter', show);
        c.addEventListener('mouseleave', hide);
        c.addEventListener('click', show);
      });
    return s;
  }
  SW.Stats = { render, summarize, dur, feedbackUrl };
})((window.SW = window.SW || {}));

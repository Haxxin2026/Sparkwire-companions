/* Proof: how sure Gloo is that a checked-off step was really done.
   It weighs what Gloo saw against how long this kind of step usually takes *this* student:
   - effort: minutes of real input (typing, clicking) on the step, against the expected time
   - focus: time on work vs. away or on a distraction
   - fit: whether the windows used match the work (a Google Doc for an essay step, not Instagram)
   - the student's one-line answer, which can help a little but can never stand in for the work
   The expected time starts from the plan (session length split over the steps) and moves toward the student's own
   pace as Gloo verifies more steps of that kind. Pure functions; tools/test-proof.js checks them. */
(function (root) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const words = (s) =>
    String(s || '')
      .toLowerCase()
      .match(/[a-z0-9]{3,}/g) || [];
  const STOP = new Set(
    'the and for with that this your you from into have has was were are but not all any can will just then than them they what when where which who why how about more some done did finish finished finishing work worked working step part thing things stuff'.split(
      ' ',
    ),
  );
  const keyWords = (s) => words(s).filter((w) => !STOP.has(w));

  // first steps like "Open your notes and sources" are setup: a minute or two, not a real chunk of work
  const SETUP = /^(open|gather|get everything|clear your desk|pick the one thing|skim the headings)/i;
  const isSetup = (t) => SETUP.test(String(t || '').trim());

  // which window kinds (from context.js) count as working on which plan kinds; 'general' windows always count
  const FITS = {
    writing: ['writing', 'reading', 'study'],
    problems: ['problems', 'study', 'reading', 'writing', 'project'],
    study: ['study', 'reading', 'writing', 'problems'],
    reading: ['reading', 'study', 'writing'],
    project: ['project', 'writing'],
    general: null, // anything that isn't a distraction
  };

  function median(a) {
    if (!a || !a.length) return null;
    const s = a.slice().sort((x, y) => x - y),
      m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /* Expected minutes for a step. plan: { min, kind, steps }. pace: { [kind]: [minutes of verified steps] } */
  function expected(step, plan, pace) {
    if (isSetup(step.t)) return { min: 1.5, n: 0, setup: true };
    const real = (plan.steps || []).filter((s) => !isSetup(s.t)).length || 1,
      base = clamp((plan.min || 25) / real, 3, 60),
      mine = (pace && pace[plan.kind || 'general']) || [],
      med = median(mine),
      n = mine.length;
    // the plan's guess counts like 3 past steps; after ~10 of your own, your pace leads
    const min = med == null ? base : (base * 3 + med * n) / (3 + n);
    return { min: clamp(min, 2, 90), n, base, med };
  }

  /* How specific and on-topic the student's answer is, 0..1. "did it" ≈ 0; "wrote the intro paragraph about my
     grandmother's bakery, 180 words" ≈ 0.8 */
  function claimScore(claim, step, plan, winTitles) {
    const c = String(claim || '').trim();
    if (c.length < 4) return 0;
    const w = keyWords(c);
    if (/^(done|did it|finished|i did it|all done|yes|yep|i finished it|completed?|it'?s done)\W*$/i.test(c) || w.length < 2) return 0.05;
    const topic = new Set(keyWords(step.t + ' ' + (plan.goal || '') + ' ' + (winTitles || []).join(' ')));
    const overlap = w.filter((x) => topic.has(x)).length;
    let sc = 0.25 + Math.min(0.3, w.length * 0.04) + Math.min(0.3, overlap * 0.12);
    if (/\d/.test(c)) sc += 0.1; // "problems 1-4", "300 words", "pages 20-35"
    return clamp(sc, 0, 1);
  }

  /* ev: what Gloo saw for this step:
       { el: seconds since the step started, work, away, distract: seconds,
         active: seconds with input in the last ~20 s (desktop; missing on the phone),
         kinds: { [windowKind]: seconds }, titles: [work window labels] }
     trust: 0..1, how the student's past checks have gone (starts at 0.7). */
  function judge(ev, step, plan, pace, trust, claim) {
    const E = expected(step, plan, pace),
      tracked = (ev.work || 0) + (ev.away || 0) + (ev.distract || 0),
      activeMin = (ev.active != null ? ev.active : ev.work || 0) / 60,
      focus = tracked > 30 ? (ev.work || 0) / tracked : 1;
    if (E.setup) {
      const ok = (ev.el || 0) >= 15;
      return {
        score: ok ? 1 : 0.3,
        verdict: ok ? 'ok' : 'ask',
        expectedMin: E.min,
        activeMin,
        focus,
        fit: 1,
        why: ok ? '' : 'fast',
        setup: true,
      };
    }
    // fit: share of work-window time spent in windows that match this kind of work
    const kinds = ev.kinds || {},
      total = Object.values(kinds).reduce((a, b) => a + b, 0),
      ok = FITS[plan.kind || 'general'];
    let fit = 0.6; // nothing known (phone, or no window info): neutral
    if (total > 30) {
      const good = Object.entries(kinds).reduce(
        (a, [k, s]) => a + (k === 'search' ? s * 0.5 : !ok || ok.includes(k) || k === 'general' ? s : s * 0.25),
        0,
      );
      fit = good / total;
    }
    // effort is the gate: about 60% of your usual time, actively working, counts fully. Focus and fit then scale it,
    // so a doc left open with no typing, or an hour on YouTube, can't add up to a finished step.
    const effort = clamp(activeMin / (0.6 * E.min), 0, 1);
    const score = clamp(effort * (0.5 + 0.25 * focus + 0.25 * fit), 0, 1);
    // someone whose checks often haven't added up needs a little more to go on
    const okAt = trust != null && trust < 0.45 ? 0.75 : 0.6;
    const why =
      focus < 0.5 ? ((ev.distract || 0) > (ev.away || 0) ? 'distract' : 'away') : effort < 0.6 ? 'fast' : fit < 0.4 ? 'elsewhere' : '';
    if (claim == null) return { score, verdict: score >= okAt ? 'ok' : 'ask', expectedMin: E.min, activeMin, focus, fit, why, okAt };
    // an answer can lift a close call over the line, but can't make 2 minutes of work count for a 20-minute step
    const cs = claimScore(claim, step, plan, ev.titles),
      lifted = clamp(score + 0.3 * cs, 0, 0.95),
      verdict = lifted >= okAt && effort >= 0.25 ? 'word' : 'no';
    return { score: lifted, raw: score, claim: cs, verdict, expectedMin: E.min, activeMin, focus, fit, why, okAt };
  }

  // trust moves a little after each check: verified 1, accepted on your word 0.6, counted anyway 0
  function nextTrust(trust, outcome) {
    const v = outcome === 'ok' ? 1 : outcome === 'word' ? 0.6 : 0;
    return clamp((trust == null ? 0.7 : trust) * 0.85 + v * 0.15, 0, 1);
  }
  // remember how long verified steps took, per kind of work (last 20)
  function learn(pace, kind, minutes) {
    const p = pace || {},
      k = kind || 'general';
    p[k] = (p[k] || []).concat(Math.round(minutes * 10) / 10).slice(-20);
    return p;
  }

  const api = { expected, claimScore, judge, nextTrust, learn, isSetup, median };
  if (root.SW) root.SW.Proof = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* The "are you stuck?" coach: decides when to check in, and learns from how you answer.
   Three reasons Gloo can check in:
     quiet  - no keyboard or mouse for a while, but your work is in front
     search - lots of hopping between your work and search/answer sites
     long   - the current step is taking much longer than the plan expected
   Each reason has its own sensitivity (k, 1 = default). Saying "I'm fine" or closing the card makes that reason
   less eager (k goes up, Gloo waits longer); "Split it" or "Get a hint" makes it a little more eager.
   Everything stays on this device. */
(function (root) {
  const REASONS = ['quiet', 'search', 'long'];
  const K_MIN = 0.6,
    K_MAX = 3;
  const BASE = { quietSec: 150, quietStepMin: 3, hops: 4, longMinFloor: 7, longFactor: 1.8, gapMin: 8, maxAsks: 3 };

  // a saved or synced sensitivity that isn't a real number (null, text, NaN) goes back to the default
  function sane(k) {
    const out = {};
    for (const r of REASONS) {
      const v = k && k[r];
      out[r] = typeof v === 'number' && Number.isFinite(v) ? Math.min(K_MAX, Math.max(K_MIN, v)) : 1;
    }
    return out;
  }

  function state(d) {
    const c = d.coach || (d.coach = {});
    c.k = sane(c.k);
    c.log = Array.isArray(c.log) ? c.log : [];
    return c;
  }

  /* s: { stepMin, idleSec, hops, planMin, steps, sinceAskMin, asks }, k: { quiet, search, long }.
     Returns the reason to check in now, or null. */
  function decide(s, k) {
    k = sane(k);
    if (s.asks >= BASE.maxAsks) return null;
    if (s.sinceAskMin < BASE.gapMin) return null;
    if (s.idleSec >= BASE.quietSec * k.quiet && s.stepMin > BASE.quietStepMin) return 'quiet';
    if (s.hops >= Math.max(2, Math.round(BASE.hops * k.search))) return 'search';
    const expect = Math.max(BASE.longMinFloor, (s.planMin / Math.max(1, s.steps)) * BASE.longFactor) * k.long;
    if (s.stepMin >= expect) return 'long';
    return null;
  }

  // outcome: 'fine' | 'closed' | 'split' | 'hint'
  function learn(d, why, outcome) {
    if (!REASONS.includes(why)) return;
    const c = state(d);
    const f = outcome === 'fine' ? 1.35 : outcome === 'closed' ? 1.2 : outcome === 'split' || outcome === 'hint' ? 0.9 : 1;
    c.k[why] = Math.round(Math.min(K_MAX, Math.max(K_MIN, c.k[why] * f)) * 100) / 100;
    c.log.push({ at: Date.now(), why, outcome });
    if (c.log.length > 300) c.log.splice(0, c.log.length - 300);
  }

  // for the stats view: how often check-ins helped
  function summary(d) {
    const c = state(d),
      out = { total: c.log.length, helped: 0, fine: 0, byWhy: {} };
    for (const e of c.log) {
      const helped = e.outcome === 'split' || e.outcome === 'hint';
      if (helped) out.helped++;
      else out.fine++;
      const b = out.byWhy[e.why] || (out.byWhy[e.why] = { total: 0, helped: 0 });
      b.total++;
      if (helped) b.helped++;
    }
    return out;
  }

  const api = { REASONS, BASE, decide, learn, summary, state };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.SW = root.SW || {};
    root.SW.Coach = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

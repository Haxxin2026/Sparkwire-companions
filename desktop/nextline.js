/* "Knows what to say next": while you write in a focus session and pause for a couple of seconds, Gloo reads the
   page on this computer, finds the line you were just typing, asks the local AI how it could go on, and shows that
   as faded text right after your words. Tab types it in; Esc, or typing anything else, makes it go away.

   Everything stays on this computer: the picture of your window is read in memory (macOS text recognition) and
   deleted, and the AI runs locally (Ollama). Tab and Esc are only taken over while a suggestion is showing.

   The pure parts (findSpot, placeGhost) are tested in tools/test-nextline.js. */
const Helper = require('../core/helper.js');

const words = (s) =>
  String(s || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/* Which line were you typing? rows: [{ text, x, top, w, h }] (0–1, from ocr.rowsOf). prev: the rows from a little
   earlier, if any. Returns { i, row, col, before, around } or null.
   With an earlier look: the line that changed (the last one of the first changed block, so a line that wrapped
   counts). Without: the last line of real text in the main column. */
function findSpot(rows, prev) {
  if (!rows || !rows.length) return null;
  const body = rows
    .map((r, i) => Object.assign({ i }, r))
    .filter((r) => r.top > 0.06 && r.top < 0.985 && r.text.trim().length >= 2 && r.h > 0.004);
  if (!body.length) return null;
  // the main column: where most lines of real text start
  const bins = {};
  body.filter((r) => words(r.text) >= 3).forEach((r) => (bins[Math.round(r.x * 50)] = (bins[Math.round(r.x * 50)] || 0) + 1));
  const colBin = +Object.keys(bins).sort((a, b) => bins[b] - bins[a])[0];
  const inCol = (r) => (isNaN(colBin) ? true : Math.abs(Math.round(r.x * 50) - colBin) <= 2 || (r.x * 50 > colBin && r.x < 0.75));
  const col = body.filter(inCol).sort((a, b) => a.top - b.top);
  if (!col.length) return null;
  let pick = null;
  if (prev && prev.length) {
    const had = new Set(prev.map((r) => norm(r.text)));
    const changed = col.map((r) => !had.has(norm(r.text)) && words(r.text) >= 1);
    const first = changed.indexOf(true);
    if (first >= 0) {
      let k = first;
      while (k + 1 < col.length && changed[k + 1]) k++;
      pick = col[k];
    }
  }
  if (!pick) pick = col.filter((r) => words(r.text) >= 3).pop() || col[col.length - 1];
  const at = col.indexOf(pick);
  // their text up to where they stopped: this line and the ones above it in the same paragraph-ish block
  const gaps = [];
  for (let k = 1; k < col.length; k++) gaps.push(col[k].top - col[k - 1].top);
  const step = gaps.length ? gaps.slice().sort((a, b) => a - b)[Math.floor((gaps.length - 1) / 2)] : pick.h * 1.6;
  let txt = pick.text.replace(/\s{3,}/g, ' ');
  for (let k = at - 1, n = 0; k >= 0 && n < 14; k--, n++) {
    const gap = col[k + 1].top - col[k].top,
      line = col[k].text.replace(/\s{3,}/g, ' ');
    // a new paragraph: a bigger gap, or a short line with no end punctuation (a heading)
    const para = gap > step * 1.7 || (words(line) <= 5 && !/[.,;:!?”"']$/.test(line.trim()));
    txt = line + (para ? '\n' : ' ') + txt;
  }
  const around = col
    .slice(at + 1, at + 6)
    .concat(body.filter((r) => !inCol(r)).slice(0, 12))
    .map((r) => r.text)
    .join('\n');
  return { i: pick.i, row: pick, col, step, before: txt.trim(), around };
}

/* Where to draw the faded text, in overlay coordinates: starting right after your last word, wrapping inside the
   column like real text. area: the screen rectangle the picture shows; ov: the overlay window's bounds.
   Returns null when the numbers look wrong (then Gloo shows the suggestion in a card instead). */
function placeGhost(spot, area, ov) {
  if (!spot || !area || !area.width || !area.height) return null;
  const r = spot.row,
    X = (x) => area.x + x * area.width - ov.x,
    Y = (y) => area.y + y * area.height - ov.y;
  const left = Math.min(...spot.col.map((c) => c.x)),
    right = Math.max(...spot.col.map((c) => c.x + c.w));
  const h = r.h * area.height,
    font = Math.max(11, Math.min(40, h * 1.08)), // the text box is about 0.9 of the font size tall
    lineH = Math.max(font * 1.15, Math.min(font * 2.4, spot.step * area.height || font * 1.5));
  const colX = X(left),
    colW = Math.max(220, (right - left) * area.width),
    endX = X(r.x + r.w);
  const top = Y(r.top) - (lineH - h) / 2;
  if (h < 7 || top < -20 || top > ov.height || endX < colX || colX < -50 || colX > ov.width) return null;
  return { colX, colW, indent: Math.min(colW, endX - colX + font * 0.28), top, font, lineH };
}

/* deps: { idle(), front(), capture(), rows(file), complete(messages), paste(text, refocus), overlay(), send(ch, data),
   shortcuts: { register(key, fn), unregister(key) }, rm(file) } */
function create(deps) {
  const S = {
    armed: false,
    ctx: {},
    typing: [],
    lastInput: 0,
    usedInput: 0,
    base: null,
    busy: false,
    shown: null,
    cool: 0,
    skips: 0,
    keys: [],
    spot: null,
    timer: null,
    hideT: null,
  };
  const now = () => Date.now();
  const winKey = () => {
    const w = deps.front();
    return w ? `${w.app}|${w.title}` : '';
  };

  function arm(on, ctx) {
    S.ctx = ctx || {};
    if (on === S.armed) return;
    S.armed = !!on;
    clearInterval(S.timer);
    S.timer = null;
    if (S.armed) S.timer = setInterval(tick, 350);
    else hide('off');
  }

  function tick() {
    const t = now(),
      idle = deps.idle();
    if (idle === 0) {
      if (!S.typing.length || t - S.typing[S.typing.length - 1] > 300) S.typing.push(t);
      S.lastInput = t;
      // you typed (or moved on): the suggestion goes, unless that key was the Tab that keeps it
      if (S.shown && t - S.shown.at > 500 && !S.shown.leaving) {
        S.shown.leaving = true;
        setTimeout(() => S.shown && S.shown.leaving && skip('typed'), 180);
      }
    }
    S.typing = S.typing.filter((x) => t - x < 12000);
    const key = winKey();
    // while you type, keep a fresh "before" look now and then, so a pause can be compared against it
    if (!S.busy && !S.shown && idle === 0 && S.typing.length >= 3 && (!S.base || S.base.key !== key || t - S.base.at > 25000))
      look(key).then((rows) => rows && (S.base = { key, rows, at: now() }));
    if (idle >= 2 && !S.busy && !S.shown && S.typing.length >= 3 && S.lastInput > S.usedInput && t >= S.cool && key)
      suggest(key, S.lastInput);
  }

  async function look(key) {
    S.busy = true;
    try {
      const shot = await deps.capture();
      if (shot && shot.need && !S.asked) {
        // can't see the screen yet: ask once, then stay quiet
        S.asked = true;
        deps.send('nextline', { show: false, need: shot.need });
      }
      if (!shot || !shot.ok || !shot.file) return null;
      const rows = await deps.rows(shot.file);
      deps.rm(shot.file);
      S.area = shot.area || null;
      return winKey() === key ? rows : null;
    } catch (e) {
      return null;
    } finally {
      S.busy = false;
    }
  }

  async function suggest(key, mark) {
    S.usedInput = mark;
    const prev = S.base && S.base.key === key ? S.base.rows : null;
    const rows = await look(key);
    if (!rows || !rows.length) return;
    S.base = { key, rows, at: now() };
    const spot = findSpot(rows, prev);
    if (!spot || words(spot.before) < 3) return;
    S.spot = { at: now(), key, before: spot.before };
    S.busy = true;
    let raw = '';
    try {
      raw = await deps.complete(
        Helper.nextMessages({
          doc: S.ctx.doc,
          kind: S.ctx.kind,
          goal: S.ctx.goal,
          step: S.ctx.step,
          before: spot.before,
          around: Helper.cleanScreen(spot.around, 1800),
        }),
      );
    } catch (e) {
      raw = '';
    } finally {
      S.busy = false;
    }
    const text = Helper.cleanNext(raw, spot.before);
    // you started typing again, or switched windows, while the AI was thinking: too late, stay out of the way
    if (!text || !S.armed || S.lastInput > mark || winKey() !== key) return;
    const place = placeGhost(spot, S.area, deps.overlay());
    show({ text, insert: Helper.joinNext(spot.before, text), place });
  }

  function show(o) {
    S.shown = Object.assign({ at: now() }, o);
    S.keys = [];
    let label = 'Tab';
    if (deps.shortcuts.register('Tab', accept)) S.keys.push('Tab');
    else if (deps.shortcuts.register('Alt+Enter', accept)) {
      S.keys.push('Alt+Enter');
      label = process.platform === 'darwin' ? '⌥ Return' : 'Alt+Enter';
    } else label = '';
    if (deps.shortcuts.register('Escape', () => skip('esc'))) S.keys.push('Escape');
    clearTimeout(S.hideT);
    S.hideT = setTimeout(() => skip('timeout'), 15000);
    deps.send('nextline', { show: true, text: o.text, place: o.place, key: label });
  }

  function hide(why) {
    clearTimeout(S.hideT);
    S.keys.forEach((k) => deps.shortcuts.unregister(k));
    S.keys = [];
    if (S.shown) deps.send('nextline', { show: false, why });
    S.shown = null;
  }

  // refocus: true when you clicked "Keep" on Gloo's card (the click may have pulled focus away from your work)
  function accept(refocus) {
    if (!S.shown) return false;
    const text = S.shown.insert;
    S.shown.leaving = false;
    hide('accept');
    S.skips = 0;
    S.cool = now() + 4000;
    deps.paste(text, refocus === true);
    return true;
  }

  function skip(why) {
    if (!S.shown) return;
    hide(why || 'skip');
    // skipped a few in a row: suggest less often for a while
    S.skips++;
    S.cool = now() + (S.skips >= 3 ? 90000 : 12000);
  }

  // for the help chat: the lines you were typing a moment ago in this window
  function here() {
    return S.spot && now() - S.spot.at < 5 * 60000 && S.spot.key === winKey() ? S.spot.before : '';
  }

  return { arm, accept, skip, hide, here, _state: S, _tick: tick };
}

module.exports = { create, findSpot, placeGhost };

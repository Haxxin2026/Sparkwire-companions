/* What are you working on right now? Reads the window in front (title and address) and turns it into
   a short label and a kind of work, e.g. "Common App essay - Google Docs" -> { label: 'Common App essay', kind: 'writing' }.
   Also decides whether the current plan is about that work, so Gloo never asks "Stuck on the physics project?"
   while you're writing an essay. Pure functions, tested in tools/test-core.js. */
(function (root) {
  const APPS = [
    // [test on app/url/title, kind, suffix to strip from the title]
    [/docs\.google\.com\/document/, 'writing', /\s[-–]\s?Google Docs$/i],
    [/\s[-–]\s?google docs$/, 'writing', /\s[-–]\s?Google Docs$/i],
    [/\s[-–]\s?google (sheets|slides)$/, 'project', /\s[-–]\s?Google (Sheets|Slides)$/i],
    [/docs\.google\.com\/spreadsheets/, 'project', /\s[-–]\s?Google Sheets$/i],
    [/docs\.google\.com\/presentation/, 'project', /\s[-–]\s?Google Slides$/i],
    [/overleaf\.com/, 'writing', /\s[-–]\s?Overleaf.*$/i],
    [/notion\.so|notion\.site|^notion$/, 'writing', /\s[-|–]\s?Notion$/i],
    [/^(microsoft word|word|winword)$/, 'writing', /\.docx?\s[-–]\s?(Microsoft\s)?Word.*$|\s[-–]\s?(Microsoft\s)?Word.*$/i],
    [/^pages$/, 'writing', /\.pages$/i],
    [/^(textedit|notes|bear|obsidian|ulysses|scrivener)$/, 'writing', /\.(rtf|txt|md)$/i],
    [/^(microsoft powerpoint|powerpoint|keynote)$/, 'project', /\.(pptx?|key)\s[-–].*$/i],
    [/^(microsoft excel|excel|numbers)$/, 'project', /\.(xlsx?|numbers)\s[-–].*$/i],
    [/desmos\.com|wolframalpha\.com|geogebra\.org|symbolab\.com/, 'problems', null],
    [/quizlet\.com|ankiweb\.net|^anki$|knowt\.com/, 'study', null],
    [
      /^(code|visual studio code|cursor|xcode|pycharm|intellij idea|sublime text)$/,
      'project',
      /\s[—–-]\s?(Visual Studio Code|Cursor|Xcode|PyCharm|IntelliJ IDEA|Sublime Text).*$/i,
    ],
    [/canvas|instructure\.com|blackboard|gradescope\.com|classroom\.google\.com|khanacademy\.org/, 'general', null],
    [/\.pdf$|^preview$|^adobe acrobat/, 'reading', /\.pdf.*$/i],
  ];
  const BROWSER_TAIL =
    /\s[-–—]\s(google chrome|chrome|chromium|microsoft edge|edge|brave|arc|opera|vivaldi|mozilla firefox|firefox|safari)(\s.*)?$/i;
  const GENERIC = /^(untitled( document| presentation| spreadsheet)?|new tab|document\d*|home|dashboard|google docs|docs|start page)$/i;

  /* w: { app, title, url }. Returns { label, kind } or null when there's nothing useful to name. */
  function workFrom(w) {
    if (!w) return null;
    const app = String(w.app || '').toLowerCase(),
      url = String(w.url || '').toLowerCase();
    let title = String(w.title || '')
      .replace(BROWSER_TAIL, '')
      .replace(/^\(\d+\+?\)\s*/, '')
      .replace(/^●\s*/, '')
      .trim();
    let kind = null;
    for (const [re, k, strip] of APPS) {
      if (re.test(url) || re.test(app) || re.test(title.toLowerCase())) {
        kind = k;
        if (strip) title = title.replace(strip, '').trim();
        break;
      }
    }
    if (!kind && window_kind(title)) kind = window_kind(title);
    if (!title || GENERIC.test(title)) return kind ? { label: kind === 'writing' ? 'your document' : 'this', kind } : null;
    if (title.length > 48) title = title.slice(0, 46).replace(/\s+\S*$/, '') + '…';
    return { label: title, kind: kind || 'general' };
  }
  // a title alone can still say what kind of work it is ("History essay draft")
  function window_kind(t) {
    t = String(t || '').toLowerCase();
    if (/essay|paper|draft|report|statement|supplement|cover letter|thesis|story/.test(t)) return 'writing';
    if (/pset|problem set|homework|\bhw\b|worksheet|lab\b/.test(t)) return 'problems';
    if (/notes|flashcards|study guide|review/.test(t)) return 'study';
    return null;
  }

  const STOP = new Set(
    'the a an my of for and to on in at with by from this that your our is be do write finish work working start draft section part'.split(
      ' ',
    ),
  );
  const words = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((x) => x.length > 2 && !STOP.has(x));

  /* Is this plan about this work? Same words in the goal and the title, or the same kind of work. */
  function planFits(plan, work) {
    if (!plan || !work || !work.label || work.label === 'this') return true;
    const g = new Set(words(plan.goal).concat(...(plan.steps || []).map((s) => words(s.t)))),
      shared = words(work.label).filter((x) => g.has(x)).length;
    if (shared) return true;
    const pk = plan.kind || 'general',
      wk = work.kind || 'general';
    if (pk === 'general' || wk === 'general') return true;
    if (pk === wk) return true;
    if ((pk === 'study' && wk === 'reading') || (pk === 'reading' && wk === 'study')) return true;
    return false;
  }

  const api = { workFrom, planFits, words };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.SW = root.SW || {};
    root.SW.Context = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

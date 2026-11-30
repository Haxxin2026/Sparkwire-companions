/* Plans: turns "Finish my history essay by 11" into a short list of steps, splits a step when you're stuck,
   and picks a small hint to try before asking an AI. Pure functions, so they're easy to test. */
(function (root) {
  const cap = (s) => {
    s = String(s || '')
      .trim()
      .replace(/[.!?]+$/, '');
    return s ? s[0].toUpperCase() + s.slice(1) : s;
  };
  // "Finish the introduction" -> "introduction"
  function objOf(t) {
    const s = String(t || '')
      .trim()
      .replace(
        /^(finish|finishing|write|writing|do|doing|complete|completing|start|work on|working on|study for|studying for|review|reviewing|draft|drafting|read|reading|edit|editing|fix|fixing|make|making|prepare|preparing)\s+/i,
        '',
      )
      .replace(/^(the|my|a|an)\s+/i, '');
    return s === String(t || '').trim() ? null : s;
  }

  const KINDS = {
    writing: {
      re: /paper|essay|intro|introduction|conclusion|draft|report|write|writing|thesis|article|story|paragraph|section|outline|cover letter|application|statement/,
      noun: 'paper',
      prep: 'Open your notes and sources',
      before: ['Write your main point in one sentence'],
      after: ['Read it back once and fix one thing'],
    },
    problems: {
      re: /pset|p-set|problem|homework|\bhw\b|worksheet|exercises|math|physics|chem|calc|algebra|stats|proof/,
      noun: 'problem set',
      prep: 'Gather your notes and formulas',
      before: ['Write what each problem gives and asks'],
      after: ['Check each answer makes sense'],
    },
    study: {
      re: /study|exam|test|quiz|review|flashcard|midterm|final|memori[sz]e|vocab/,
      noun: 'studying',
      prep: 'Clear your desk and open your notes',
      before: [],
      after: ['Quiz yourself without notes for 5 minutes'],
    },
    reading: {
      re: /\bread\b|reading|chapter|article|textbook|pages/,
      noun: 'reading',
      prep: 'Open the reading and a place for notes',
      before: ['Skim the headings first'],
      after: ['Write three lines on what it said'],
    },
    project: {
      re: /code|coding|bug|project|app|build|design|deck|slides|presentation|website|lab/,
      noun: 'project',
      prep: 'Open the project',
      before: ['Pick the one thing to finish this session'],
      after: [],
    },
    general: { re: /$^/, noun: 'work', prep: 'Get everything you need open', before: [], after: [] },
  };
  // order matters: "Study for my physics midterm" is studying, "Physics problems, then the lab writeup" is a problem set
  const ORDER = [
    ['study', /\b(exam|test|quiz|midterm|final|flashcards?|study for|studying for)\b/],
    ['problems', /pset|p-set|problem|homework|\bhw\b|worksheet|exercises|proof/],
    ['writing', KINDS.writing.re],
    ['study', KINDS.study.re],
    ['reading', KINDS.reading.re],
    ['problems', /math|physics|chem|calc|algebra|stats/],
    ['project', KINDS.project.re],
  ];
  function kindOf(goal) {
    const low = String(goal || '').toLowerCase();
    for (const [k, re] of ORDER) if (re.test(low)) return k;
    return 'general';
  }

  /* text: what the user typed. preset: default minutes. extractTime: SW.extractTime (pulls "by 11" out of the text). */
  function planFrom(text, preset, extractTime) {
    let min = null,
      m;
    let s = ' ' + String(text || '') + ' ';
    if ((m = s.match(/\s(?:for\s+)?(\d{1,3})\s*-?\s*(?:min|mins|minutes|m)\b/i))) {
      min = +m[1];
      s = s.replace(m[0], ' ');
    } else if ((m = s.match(/\s(?:for\s+)?(an?|one|two|1|2)\s+(?:hour|hours|hr|hrs)\b/i))) {
      min = /two|2/.test(m[1]) ? 120 : 60;
      s = s.replace(m[0], ' ');
    }
    const t = extractTime ? extractTime(s) : { text: s, due: null };
    s = t.text.replace(/\s+(?:by|before|until)$/i, '').trim();
    const goal = cap(s) || 'Focus time';
    const kind = kindOf(goal),
      K = KINDS[kind];
    const mins = Math.min(180, Math.max(5, min || preset || 25));
    const parts = goal
      .split(/\s*(?:,|;|\bthen\b|\band then\b|\band\b)\s*/i)
      .map(cap)
      .filter(Boolean)
      .slice(0, 4);
    let names = [K.prep];
    // one goal and enough time: add the steps that make it easier to start and to finish
    if (parts.length === 1 && mins >= 20) names = names.concat(K.before, parts, mins >= 30 ? K.after : []);
    else names = names.concat(parts);
    return {
      goal,
      kind,
      steps: names.slice(0, 6).map((n) => ({ t: n, done: false })),
      min: mins,
      due: t.due,
      noun: K.noun,
      created: Date.now(),
    };
  }

  // when a step is too big: three smaller ones that fit the kind of work
  function split(stepText, kind) {
    const ob = objOf(stepText),
      o = ob ? ob.toLowerCase() : '';
    switch (kind) {
      case 'writing':
        return [
          o ? `List three points for the ${o}` : 'List three points you want to make',
          'Write the first sentence, even if it’s rough',
          'Keep writing for five more minutes',
        ];
      case 'problems':
        return [
          'Reread the problem and mark what it asks',
          'Write what you know and the formula that links it',
          'Do the first line of working',
        ];
      case 'study':
        return ['Pick the topic you know least', 'Read it once, then close your notes', 'Explain it from memory on paper'];
      case 'reading':
        return ['Read just the next two pages', 'Write one line about them', 'Read the next two pages'];
      default:
        return [o ? `Reread the ${o}` : 'Reread the task', 'Write down what you already know', 'Do the smallest next piece'];
    }
  }

  const HINTS = {
    search: [
      'Close the search tabs for a minute. Write the exact question you’re trying to answer, then search once.',
      'Check your own notes or the textbook before searching again. The answer is often closer than it looks.',
    ],
    quiet: {
      writing: [
        'Type the roughest version of the next sentence. You can fix it later.',
        'Say the next point out loud, then type what you said.',
      ],
      problems: [
        'Write down what’s given and what’s asked, even if it feels obvious.',
        'Try a simpler version first: smaller numbers, or just one case.',
      ],
      study: [
        'Close your notes and write everything you remember. The gaps are what to study next.',
        'Explain the topic to an imaginary friend in three sentences.',
      ],
      reading: [
        'Read just the next paragraph, then write one line about it.',
        'Look at the headings and guess what each part says before reading it.',
      ],
      project: [
        'Pick the smallest thing that would visibly change, and do only that.',
        'Write the next step as a to-do in plain words before touching the work.',
      ],
      general: [
        'Pick the smallest piece you could finish in five minutes, and do only that.',
        'Write down what’s blocking you in one sentence. Often that is the next step.',
      ],
    },
    long: [
      'This step might be too big. Split it into smaller pieces, or set a five-minute timer for just the first one.',
      'Lower the bar: aim for a rough version of this step, not a finished one.',
    ],
  };
  // n picks which hint (for "Another one")
  function hintFor(kind, why, n) {
    const list = why === 'quiet' ? HINTS.quiet[kind] || HINTS.quiet.general : HINTS[why] || HINTS.quiet[kind] || HINTS.quiet.general;
    const all = why === 'quiet' ? list : list.concat(HINTS.quiet[kind] || HINTS.quiet.general);
    return all[(n || 0) % all.length];
  }

  // carry-over: steps left from a plan that ended before it was finished
  function leftover(plan) {
    if (!plan || !Array.isArray(plan.steps)) return null;
    const left = plan.steps.filter((s) => !s.done);
    return left.length ? { goal: plan.goal, left: left.length, total: plan.steps.length, next: left[0].t } : null;
  }

  const api = { cap, objOf, kindOf, planFrom, split, hintFor, leftover, KINDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.SW = root.SW || {};
    root.SW.Plans = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

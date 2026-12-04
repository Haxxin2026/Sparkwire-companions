/* The words Gloo sends to the AI when you ask for help. Gloo is a coach: it gives ideas, questions and next steps,
   and explains things, but it doesn't write your essay or hand over finished answers to graded work.
   Pure functions, tested in tools/test-ai.js. */
(function (root) {
  const SYSTEM = [
    'You are Gloo, a friendly, sharp study buddy that lives on a student’s desktop.',
    'With each question you are told which app and window they have open, and usually the text visible in that window (read from their screen). Treat that as what you can see.',
    '- Never say you can’t see their screen or don’t know which document it is. Use the window name and the visible text. If the text is missing, go by the window name, and ask one specific question only if you truly need it.',
    '- Answer what they actually asked. Questions about what is on screen (what is this doc, what tab am I on, summarize this) get a direct, specific answer.',
    '- When they are stuck, look at where their work actually stands and give 2–3 concrete next moves tied to it.',
    '- You are a coach, not a ghostwriter: for essays, applications and graded answers, give ideas, questions, structure and feedback, not finished text. If asked to write it, offer 2–3 directions and at most one short example phrase labelled “for example”.',
    '- Explaining concepts, checking reasoning and pointing out mistakes is fine and encouraged.',
    '- Before you answer, quietly check: does each point refer to something actually in their work (a line, a paragraph, a problem number, an error)? If not, make it more specific.',
    '- When the text shows where they were just working, start there.',
    'Style: warm, direct and specific. Plain text, no markdown headings, under 130 words. Use short lines starting with “- ” for lists. No emojis. Don’t repeat their question back.',
  ].join('\n');

  // what good help looks like for each kind of work (kinds come from core/context.js)
  const KIND = {
    writing:
      'This is writing. Quote or name the exact sentence or paragraph you mean. Good help: what the next paragraph should do, a sharper claim, evidence they could add, a sentence that is unclear.',
    problems:
      'This is a problem set. Find the problem they are on and where their work stops. Check their last step for mistakes, then give the next step as a hint or question, not the final answer.',
    project:
      'This is a project (slides, a spreadsheet or code). Point to the exact slide, cell or line. For code, look for the error message or the line that looks wrong first.',
    reading:
      'This is reading. Help them pull out the main idea of the part on screen, and suggest one question to answer or note to write.',
    study:
      'This is studying (flashcards or practice). Help them remember: a quick memory trick, a link between ideas, or a question to test themselves.',
  };

  // Text read off the screen includes menus, toolbars and buttons. Keep the lines that look like content.
  const CHROME =
    /^(file|edit|view|insert|format|tools|extensions|help|window|history|bookmarks|profiles|tab|share|comment|comments|editing|suggesting|viewing|normal text|arial|times new roman|calibri|untitled|search|ask|create|home|undo|redo|print|paint format|100%|\d{1,3}%|last edit was.*|saved to drive|all changes saved.*|see new changes)$/i;
  function cleanScreen(text, max) {
    const seen = new Set(),
      out = [];
    for (let line of String(text || '').split('\n')) {
      line = line.replace(/\s{3,}/g, '   ').trim();
      if (!line || line.length < 3) continue;
      const parts = line.split('   ').filter((x) => x && !CHROME.test(x.trim()));
      if (!parts.length) continue;
      line = parts.join('   ');
      // a row of short toolbar words ("B I U A", "File Edit View Insert") isn't content
      const words = line.split(/\s+/);
      if (words.length >= 3 && words.every((w) => w.length <= 2)) continue;
      const key = line.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(line);
    }
    const all = out.join('\n');
    return max && all.length > max ? all.slice(-max) : all;
  }

  /* ---------- the next line: Gloo finishes the sentence you're on (or writes the one after it) ---------- */
  const NEXT_SYSTEM = [
    'You continue a student’s writing in their own voice. You will see where their text stops. Write only the words that come next.',
    'Rules:',
    '- If their last sentence is unfinished, finish it. If it is finished, write the next sentence.',
    '- 6 to 25 words. One sentence at most, or the end of one plus a short next one.',
    '- Match their tone, tense, vocabulary and level. Plain, natural words. No fancy vocabulary they would not use.',
    '- Stay on their topic and follow their argument. Do not invent statistics, quotes, names or dates.',
    '- Never repeat words they already wrote. Do not start with “…”.',
    '- Output only the continuation text: no quotes, no labels, no explanations.',
  ].join('\n');
  const NEXT_EXAMPLES = [
    {
      role: 'user',
      content:
        'Document: “Why breaks matter” (writing)\nTheir text so far:\n<<<\nMost students think studying longer means learning more. But the research says the opposite. Taking short breaks while studying\n>>>\nWrite what comes next.',
    },
    { role: 'assistant', content: 'gives your brain time to store what you just learned.' },
    {
      role: 'user',
      content:
        'Document: “Lab report” (writing)\nTheir text so far:\n<<<\nWe measured the period of the pendulum for five different lengths.\n>>>\nWrite what comes next.',
    },
    { role: 'assistant', content: 'As the string got longer, the period increased, which matches what we predicted.' },
  ];
  /* ctx: { doc, kind, goal, step, before (their text up to where they stopped), around (other text on screen) } */
  function nextPrompt(ctx) {
    ctx = ctx || {};
    const lines = [];
    lines.push(`Document: “${ctx.doc || 'their document'}”${ctx.kind ? ` (${ctx.kind})` : ''}`);
    if (ctx.goal) lines.push(`What they’re working on: ${ctx.goal}${ctx.step ? ` (current step: ${ctx.step})` : ''}`);
    if (ctx.around) lines.push('Other text on their screen, for context:', '<<<', String(ctx.around).slice(-1800), '>>>');
    lines.push('Their text so far:', '<<<', String(ctx.before || '').slice(-1200), '>>>', 'Write what comes next.');
    return lines.join('\n');
  }
  function nextMessages(ctx) {
    return [{ role: 'system', content: NEXT_SYSTEM }, ...NEXT_EXAMPLES, { role: 'user', content: nextPrompt(ctx) }];
  }
  // tidy what the model wrote: one line, no quotes or labels, no repeat of their last words, not too long
  function cleanNext(raw, before) {
    let t = clean(raw)
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)[0];
    if (!t) return '';
    t = t
      .replace(/^(continuation|next|answer|output)\s*:\s*/i, '')
      .replace(/^[“"'‘]+|[”"'’]+$/g, '')
      .replace(/^\.{2,}|^…/, '')
      .trim();
    // the model sometimes starts by repeating the end of their text: drop the overlap
    const b = String(before || '')
      .replace(/\s+/g, ' ')
      .trim();
    const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
    const bw = b.split(' ').map(bare),
      tw = t.split(' ');
    for (let k = Math.min(8, tw.length - 1, bw.length); k >= 2; k--) {
      if (bw.slice(-k).join(' ') === tw.slice(0, k).map(bare).join(' ')) {
        // keep punctuation that came right after the repeated words ("week," -> ",")
        const tail = (tw[k - 1].match(/[^\p{L}\p{N}']+$/u) || [''])[0];
        t = tail + (tail ? ' ' : '') + tw.slice(k).join(' ');
        t = t.replace(/^([,;:.!?]+)\s/, '$1 ');
        break;
      }
    }
    if (b && t.toLowerCase().startsWith(b.slice(-40).toLowerCase())) t = t.slice(b.slice(-40).length).trim();
    // at most ~30 words, cut at the end of a sentence when it runs long
    const words = t.split(/\s+/);
    if (words.length > 30) {
      t = words.slice(0, 30).join(' ');
      const end = Math.max(t.lastIndexOf('. '), t.lastIndexOf('! '), t.lastIndexOf('? '));
      t = end > 20 ? t.slice(0, end + 1) : t.replace(/[,;:]?\s*\S*$/, '…');
    }
    if (t.split(/\s+/).filter(Boolean).length < 2) return '';
    return t;
  }
  // what to type so it reads right after their text: a space unless they ended with one, or the words start with punctuation
  function joinNext(before, cont) {
    const b = String(before || ''),
      c = String(cont || '');
    if (!c) return '';
    if (!b || /\s$/.test(b) || /^[,.;:!?)\]’”'"]/.test(c)) return c;
    return ' ' + c;
  }

  const WHY = {
    quiet: 'They have stopped typing for a few minutes.',
    search: 'They keep switching to search and answer sites.',
    long: 'The current step is taking much longer than planned.',
  };

  /* q: what they asked (may be empty when they tapped "Give me ideas").
     ctx: { work: { label, kind }, plan: { goal, steps }, step, why, hasImage, here (the lines they were just typing) } */
  function buildPrompt(q, ctx) {
    ctx = ctx || {};
    const lines = [];
    if (ctx.work && ctx.work.label && ctx.work.label !== 'this')
      lines.push(`They are working on: “${ctx.work.label}”${ctx.work.kind && ctx.work.kind !== 'general' ? ` (${ctx.work.kind})` : ''}.`);
    if (ctx.plan && ctx.plan.goal && ctx.planFits !== false)
      lines.push(`Their focus plan: “${ctx.plan.goal}”.${ctx.step ? ` Current step: “${ctx.step}”.` : ''}`);
    if (ctx.why && WHY[ctx.why]) lines.push(WHY[ctx.why]);
    if (ctx.work && KIND[ctx.work.kind]) lines.push(KIND[ctx.work.kind]);
    if (ctx.here)
      lines.push('Where they were just working (the lines they typed most recently):', '<<<', String(ctx.here).slice(-800), '>>>');
    if (ctx.hasImage) lines.push('A picture of their work window is attached too.');
    lines.push('');
    lines.push(
      q && q.trim()
        ? `They asked: ${q.trim()}`
        : 'They are stuck. Give them 2–3 specific ideas to get moving again, based on what they are working on.',
    );
    return lines.join('\n').trim();
  }

  // local models sometimes "think out loud" first; keep only the answer
  function clean(text) {
    return String(text || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/^[\s\S]*?<\/think>/i, (m) => (/<think>/i.test(m) ? m : ''))
      .replace(/^#+\s*/gm, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/^\s*[*•]\s+/gm, '- ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /* Picks the best installed model: one that can see images first (so it can read your screen),
     then a good text model. models: [{ name, vision }] */
  const PREFER = [
    'gemma3',
    'qwen2.5vl',
    'qwen3-vl',
    'llama3.2-vision',
    'minicpm-v',
    'llava',
    'llama3.2',
    'llama3.1',
    'qwen3',
    'qwen2.5',
    'gemma2',
    'mistral',
    'phi4',
    'phi3',
  ];
  function pickModel(models, wanted) {
    const ok = (models || []).filter((m) => m && m.name && !/embed|nomic|bge|all-minilm|whisper/i.test(m.name));
    if (wanted) {
      const w = ok.find((m) => m.name === wanted || m.name.split(':')[0] === wanted);
      if (w) return w;
    }
    const rank = (m) => {
      const base = m.name.split(':')[0].split('/').pop();
      const i = PREFER.findIndex((p) => base === p || base.startsWith(p));
      return (m.vision ? 0 : 100) + (i < 0 ? 50 : i);
    };
    return ok.sort((a, b) => rank(a) - rank(b))[0] || null;
  }

  const api = { SYSTEM, KIND, buildPrompt, clean, cleanScreen, pickModel, NEXT_SYSTEM, nextPrompt, nextMessages, cleanNext, joinNext };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.SW = root.SW || {};
    root.SW.Helper = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

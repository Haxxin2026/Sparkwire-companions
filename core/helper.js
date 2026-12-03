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
    'Style: warm, direct and specific. Plain text, no markdown headings, under 130 words. Use short lines starting with “- ” for lists. No emojis. Don’t repeat their question back.',
  ].join('\n');

  const WHY = {
    quiet: 'They have stopped typing for a few minutes.',
    search: 'They keep switching to search and answer sites.',
    long: 'The current step is taking much longer than planned.',
  };

  /* q: what they asked (may be empty when they tapped "Give me ideas").
     ctx: { work: { label, kind }, plan: { goal, steps }, step, why, hasImage } */
  function buildPrompt(q, ctx) {
    ctx = ctx || {};
    const lines = [];
    if (ctx.work && ctx.work.label && ctx.work.label !== 'this')
      lines.push(`They are working on: “${ctx.work.label}”${ctx.work.kind && ctx.work.kind !== 'general' ? ` (${ctx.work.kind})` : ''}.`);
    if (ctx.plan && ctx.plan.goal && ctx.planFits !== false)
      lines.push(`Their focus plan: “${ctx.plan.goal}”.${ctx.step ? ` Current step: “${ctx.step}”.` : ''}`);
    if (ctx.why && WHY[ctx.why]) lines.push(WHY[ctx.why]);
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

  const api = { SYSTEM, buildPrompt, clean, pickModel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.SW = root.SW || {};
    root.SW.Helper = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

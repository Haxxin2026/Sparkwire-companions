/* The words Gloo sends to the AI when you ask for help. Gloo is a coach: it gives ideas, questions and next steps,
   and explains things, but it doesn't write your essay or hand over finished answers to graded work.
   Pure functions, tested in tools/test-ai.js. */
(function (root) {
  const SYSTEM = [
    'You are Gloo, a small, friendly study buddy that lives on a student’s desktop.',
    'You help students get unstuck and keep going. You are a coach, not a ghostwriter:',
    '- Give ideas, angles, questions to think about, outlines, and the next small step.',
    '- Explain concepts and point out what to check, but do not write the student’s essay, application or graded answers for them.',
    '- If they ask you to write it for them, give 2–3 directions they could take instead, and at most one short example phrase clearly labelled “for example”.',
    '- Use what you can see in the screenshot (if there is one) to be specific to their actual work. Quote at most a few words from it.',
    'Style: warm and direct, plain text, no markdown headings, at most 120 words, short lines starting with “- ” for lists. No emojis.',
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
    if (ctx.hasImage) lines.push('A screenshot of their screen is attached.');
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

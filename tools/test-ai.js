/* Checks "what am I working on", the AI prompt, and the Ollama connection against a fake local server.
   Usage: node tools/test-ai.js */
const http = require('http'),
  Module = require('module');
const C = require('../core/context.js'),
  H = require('../core/helper.js');
let fail = 0,
  n = 0;
const eq = (name, got, want) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail++;
    console.log('FAIL', name, '\n   want', JSON.stringify(want), '\n   got ', JSON.stringify(got));
  }
};

// ---- what are you working on ----
const W = (app, title, url) => C.workFrom({ app, title, url });
eq('google doc', W('Google Chrome', 'Common App supplement - Google Docs', 'https://docs.google.com/document/d/1/edit'), {
  label: 'Common App supplement',
  kind: 'writing',
});
eq('google doc via title only', W('Google Chrome', 'History essay - Google Docs - Google Chrome', ''), {
  label: 'History essay',
  kind: 'writing',
});
eq('untitled doc', W('Google Chrome', 'Untitled document - Google Docs', 'https://docs.google.com/document/d/2'), {
  label: 'your document',
  kind: 'writing',
});
eq('word', W('Microsoft Word', 'Why MIT.docx - Word', ''), { label: 'Why MIT', kind: 'writing' });
eq('slides', W('Google Chrome', 'Bio presentation - Google Slides', 'https://docs.google.com/presentation/d/3'), {
  label: 'Bio presentation',
  kind: 'project',
});
eq('desmos', W('Safari', 'Graphing Calculator', 'https://www.desmos.com/calculator'), { label: 'Graphing Calculator', kind: 'problems' });
eq('vs code', W('Code', 'main.py — rat-lab — Visual Studio Code', ''), { label: 'main.py — rat-lab', kind: 'project' });
eq('pdf', W('Preview', 'Chapter 4.pdf', ''), { label: 'Chapter 4', kind: 'reading' });
eq('title says essay', W('TextEdit', 'Scholarship essay draft', ''), { label: 'Scholarship essay draft', kind: 'writing' });
eq('nothing', C.workFrom({ app: '', title: '', url: '' }), null);

// ---- does the plan fit the work? ----
const physics = { goal: 'Physics project', kind: 'problems', steps: [{ t: 'Gather your notes and formulas' }, { t: 'Physics project' }] };
const essay = { goal: 'Finish my Common App essay', kind: 'writing', steps: [{ t: 'Write your main point in one sentence' }] };
eq('physics plan vs essay doc', C.planFits(physics, { label: 'Common App supplement', kind: 'writing' }), false);
eq('essay plan vs essay doc', C.planFits(essay, { label: 'Common App supplement', kind: 'writing' }), true);
eq(
  'same kind, different words',
  C.planFits({ goal: 'Write my history paper', kind: 'writing' }, { label: 'your document', kind: 'writing' }),
  true,
);
eq('shared word wins', C.planFits(physics, { label: 'Physics lab report', kind: 'writing' }), true);
eq('general work fits anything', C.planFits(physics, { label: 'Canvas', kind: 'general' }), true);
eq('no work known', C.planFits(physics, null), true);

// ---- the prompt ----
const p = H.buildPrompt('', {
  work: { label: 'Common App supplement', kind: 'writing' },
  plan: physics,
  planFits: false,
  why: 'quiet',
  hasImage: true,
});
eq('names the work', p.includes('“Common App supplement”'), true);
eq('leaves out a plan that does not fit', p.includes('Physics'), false);
eq('says why', p.includes('stopped typing'), true);
eq('mentions the picture', p.includes('picture of their work window'), true);
eq('default ask', p.includes('2–3 specific ideas'), true);
eq(
  'user question kept',
  H.buildPrompt('give me some ideas for my intro', {}).endsWith('They asked: give me some ideas for my intro'),
  true,
);
eq('coach not ghostwriter', /not a ghostwriter/.test(H.SYSTEM) && /not finished text/.test(H.SYSTEM), true);
eq('never claims it cannot see', /Never say you can’t see their screen/.test(H.SYSTEM), true);
eq('clean think', H.clean('<think>hmm</think>\n**Try** this:\n* one\n* two'), 'Try this:\n- one\n- two');
eq('clean unclosed think prefix', H.clean('ok so</think>Answer'), 'Answer');

// ---- picking a model ----
const pick = (ms, w) => (H.pickModel(ms, w) || {}).name;
eq('vision first', pick([{ name: 'llama3.2:3b' }, { name: 'gemma3:4b', vision: true }]), 'gemma3:4b');
eq('known text model over unknown', pick([{ name: 'mystery:7b' }, { name: 'qwen2.5:7b' }]), 'qwen2.5:7b');
eq('skip embeddings', pick([{ name: 'nomic-embed-text' }, { name: 'mistral:7b' }]), 'mistral:7b');
eq('user choice wins', pick([{ name: 'gemma3:4b', vision: true }, { name: 'llama3.1:8b' }], 'llama3.1:8b'), 'llama3.1:8b');
eq('none', H.pickModel([], ''), null);

// ---- talking to Ollama (a fake one on a random port) ----
(async () => {
  let lastBody = null;
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (req.url === '/api/tags')
        return res.end(JSON.stringify({ models: [{ name: 'llama3.2:3b' }, { name: 'gemma3:4b' }, { name: 'nomic-embed-text' }] }));
      if (req.url === '/api/show') {
        const m = JSON.parse(body).model;
        return res.end(JSON.stringify({ capabilities: m.startsWith('gemma3') ? ['completion', 'vision'] : ['completion'] }));
      }
      if (req.url === '/api/chat') {
        lastBody = JSON.parse(body);
        res.writeHead(200, { 'content-type': 'application/x-ndjson' });
        const parts = ['<think>plan</think>', 'Try starting ', 'with the moment ', 'you first **modded** Minecraft.'];
        let i = 0;
        const t = setInterval(() => {
          if (i < parts.length) res.write(JSON.stringify({ message: { content: parts[i++] }, done: false }) + '\n');
          else {
            res.end(JSON.stringify({ done: true }) + '\n');
            clearInterval(t);
          }
        }, 5);
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  process.env.GLOO_OLLAMA = 'http://127.0.0.1:' + srv.address().port;
  const load = Module._load;
  Module._load = function (r, ...rest) {
    return r === 'electron' ? { net: { fetch: (...a) => fetch(...a) } } : load.call(this, r, ...rest);
  };
  const ai = require('../desktop/ai.js');
  const st = await ai.status('', true);
  eq('status running', st.running, true);
  eq('status picks vision model', [st.model, st.vision], ['gemma3:4b', true]);
  const seen = [];
  const r = await ai.ask({ prompt: 'help', image: 'AAAA' }, (t) => seen.push(t));
  eq('streamed answer', r.text, 'Try starting with the moment you first modded Minecraft.');
  eq('streamed in pieces', seen.length >= 3, true);
  eq('sent the screenshot', lastBody.messages[lastBody.messages.length - 1].images, ['AAAA']);
  eq('sent the coach rules', lastBody.messages[0].role === 'system' && lastBody.messages[0].content.includes('Gloo'), true);
  srv.close();
  // nothing listening
  process.env.GLOO_OLLAMA = 'http://127.0.0.1:9';
  delete require.cache[require.resolve('../desktop/ai.js')];
  const ai2 = require('../desktop/ai.js');
  eq('no ollama', (await ai2.status('', true)).running, false);
  const e = await ai2.ask({ prompt: 'x' }).catch((x) => x.code);
  eq('no ollama error code', e, 'no-ollama');
  console.log(fail ? `\n${fail} of ${n} failing` : `All ${n} AI checks passed`);
  process.exit(fail ? 1 : 0);
})();

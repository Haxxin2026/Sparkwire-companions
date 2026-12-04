// Tests for the "Gloo for Claude" MCP server (claude-extension/server/index.js). Run: npm run test:ext
// Each test starts the real server as a child process (stdio JSON-RPC, as Claude Desktop does) and points it at a
// fake Gloo bridge on localhost, through a temporary home folder holding bridge.json.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SERVER = path.join(__dirname, '../../claude-extension/server/index.js');
const MANIFEST = require('../../claude-extension/manifest.json');
const TIMEOUT_MS = 400;
// everything a test starts is stopped at the end, even when the test fails part-way
const cleanup = [];
after(() => cleanup.forEach((f) => f()));

/* A fake Gloo app: answers POST /rpc with whatever `reply(method, params)` returns. Records every call. */
function fakeGloo(reply) {
  const calls = [];
  const token = 'test-token';
  const server = http.createServer((req, res) => {
    if (req.headers.authorization !== 'Bearer ' + token) {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end('{"error":"unauthorized"}');
    }
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      const msg = JSON.parse(body);
      calls.push(msg);
      const out = await reply(msg.method, msg.params, res);
      if (out === undefined) return; // reply handled (or deliberately ignored) the response itself
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(typeof out === 'string' ? out : JSON.stringify(out));
    });
  });
  const close = () => (server.closeAllConnections(), server.close());
  cleanup.push(close);
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, calls, port: server.address().port, token, close })));
}

function home(bridge) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-ext-'));
  fs.mkdirSync(path.join(dir, '.sparkwire-companions'));
  if (bridge !== undefined)
    fs.writeFileSync(path.join(dir, '.sparkwire-companions', 'bridge.json'), typeof bridge === 'string' ? bridge : JSON.stringify(bridge));
  return dir;
}

/* Starts the MCP server with the given home folder. `rpc(method, params)` sends a request and resolves with the answer. */
function mcp(homeDir) {
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, HOME: homeDir, USERPROFILE: homeDir, GLOO_BRIDGE_TIMEOUT_MS: String(TIMEOUT_MS) },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  cleanup.push(() => child.kill());
  const waiting = new Map();
  const stray = [];
  let buf = '',
    next = 1;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (c) => {
    buf += c;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      const w = waiting.get(msg.id);
      if (w) waiting.delete(msg.id), w(msg);
      else stray.push(msg);
    }
  });
  const exited = new Promise((ok) => child.on('exit', (code) => ok(code)));
  return {
    child,
    stray,
    exited,
    raw: (line) => child.stdin.write(line + '\n'),
    rpc(method, params) {
      const id = next++;
      return new Promise((ok, fail) => {
        const t = setTimeout(() => fail(new Error('no answer to ' + method)), 5000);
        waiting.set(id, (m) => (clearTimeout(t), ok(m)));
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      });
    },
    call(name, args) {
      return this.rpc('tools/call', { name, arguments: args });
    },
    stop: () => child.kill(),
  };
}

const text = (m) => m.result.content.map((c) => c.text || '').join('');
// read tools end with a note that marks the user's data as data (docs/SECURITY.md); strip it to parse the JSON
const NOTE = /\n\n\(Note: [^\n]*\)$/;
const json = (m) => JSON.parse(text(m).replace(NOTE, ''));

/* Valid input → forwarded method and params, bad input → a clear error that never reaches the app. */
const CASES = {
  gloo_look_at_screen: { method: 'look_at_screen', good: {}, bad: [] },
  gloo_get_status: { method: 'get_status', good: {}, bad: [] },
  gloo_list_tasks: { method: 'list_tasks', good: { scope: 'open' }, bad: [[{ scope: 'later' }, /scope.*one of/]] },
  gloo_add_task: {
    method: 'add_task',
    good: { text: 'Submit physics problem set', due: '8 PM' },
    bad: [
      [{}, /Missing required argument "text"/],
      [{ text: 42 }, /"text" must be a string/],
      [{ text: '' }, /Missing required argument "text"/],
    ],
  },
  gloo_complete_task: { method: 'complete_task', good: { text: 'physics' }, bad: [[{ id: 7 }, /"id" must be a string/]] },
  gloo_make_plan: {
    method: 'make_plan',
    good: { goal: 'History essay', steps: ['Open notes', 'Write intro'], minutes: 25, start: false },
    bad: [
      [{ steps: ['a'] }, /Missing required argument "goal"/],
      [{ goal: 'x', minutes: 2 }, /"minutes" must be at least 5/],
      [{ goal: 'x', minutes: 500 }, /"minutes" must be at most 180/],
      [{ goal: 'x', minutes: 25.5 }, /whole number/],
      [{ goal: 'x', steps: 'one step' }, /list of strings/],
      [{ goal: 'x', start: 'yes' }, /true or false/],
    ],
  },
  gloo_start_focus: { method: 'start_focus', good: { minutes: 25 }, bad: [[{ minutes: 0 }, /at least 1/], [{ minutes: '25' }, /whole number/]] },
  gloo_stop_focus: { method: 'stop_focus', good: {}, bad: [] },
  gloo_say: {
    method: 'say',
    good: { message: 'You got this!', mood: 'happy' },
    bad: [
      [{}, /Missing required argument "message"/],
      [{ message: 'x'.repeat(241) }, /at most 240 characters/],
      [{ message: 'hi', mood: 'angry' }, /mood.*one of/],
    ],
  },
  gloo_react: { method: 'react', good: { action: 'wave' }, bad: [[{}, /Missing required argument "action"/], [{ action: 'explode' }, /one of/]] },
};

describe('MCP protocol', () => {
  let gloo, client;
  before(async () => {
    gloo = await fakeGloo(() => ({ result: 'ok' }));
    client = mcp(home({ port: gloo.port, token: gloo.token }));
  });
  after(() => (client.stop(), gloo.close()));

  test('initialize reports the manifest version and instructions', async () => {
    const m = await client.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    assert.equal(m.result.serverInfo.version, MANIFEST.version);
    assert.equal(m.result.protocolVersion, '2025-06-18');
    assert.ok(m.result.capabilities.tools);
    assert.match(m.result.instructions, /Gloo/);
  });

  test('tools/list matches the manifest, with schemas and read-only hints', async () => {
    const m = await client.rpc('tools/list', {});
    const names = m.result.tools.map((t) => t.name);
    assert.deepEqual(names.sort(), MANIFEST.tools.map((t) => t.name).sort());
    assert.deepEqual(names.sort(), Object.keys(CASES).sort());
    for (const t of m.result.tools) {
      assert.equal(t.inputSchema.type, 'object', t.name);
      assert.equal(typeof t.annotations.readOnlyHint, 'boolean', t.name);
    }
    const ro = Object.fromEntries(m.result.tools.map((t) => [t.name, t.annotations.readOnlyHint]));
    assert.equal(ro.gloo_get_status, true);
    assert.equal(ro.gloo_add_task, false);
  });

  test('ping answers, unknown methods and tools are errors, notifications get no answer', async () => {
    assert.deepEqual((await client.rpc('ping')).result, {});
    assert.equal((await client.rpc('resources/list')).error.code, -32601);
    assert.equal((await client.rpc('tools/call', { name: 'gloo_hack' })).error.code, -32602);
    client.raw(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }));
    await client.rpc('ping');
    assert.deepEqual(client.stray, []);
  });

  test('garbage input gets a parse error and the server keeps going', async () => {
    client.raw('{not json');
    client.raw('null');
    client.raw('[1,2]');
    assert.deepEqual((await client.rpc('ping')).result, {});
    assert.deepEqual(
      client.stray.map((m) => m.error.code),
      [-32700, -32600, -32600],
    );
    client.stray.length = 0;
  });

  test('arguments that are not an object are refused', async () => {
    const m = await client.rpc('tools/call', { name: 'gloo_say', arguments: 'hello' });
    assert.equal(m.result.isError, true);
    assert.match(text(m), /must be an object/);
  });
});

describe('every tool', () => {
  let gloo, client;
  const answer = new Map(); // method -> reply
  before(async () => {
    gloo = await fakeGloo((method) => (answer.has(method) ? answer.get(method) : { result: { ok: true, method } }));
    client = mcp(home({ port: gloo.port, token: gloo.token }));
  });
  after(() => (client.stop(), gloo.close()));

  for (const [name, c] of Object.entries(CASES)) {
    test(`${name}: valid input reaches Gloo as ${c.method}`, async () => {
      const before = gloo.calls.length;
      const m = await client.call(name, c.good);
      assert.equal(m.result.isError, false, text(m));
      assert.deepEqual(gloo.calls.slice(before), [{ method: c.method, params: c.good }]);
      assert.deepEqual(json(m), { ok: true, method: c.method });
    });
    for (const [args, why] of c.bad)
      test(`${name}: bad input ${JSON.stringify(args).slice(0, 40)} is refused`, async () => {
        const before = gloo.calls.length;
        const m = await client.call(name, args);
        assert.equal(m.result.isError, true);
        assert.match(text(m), why);
        assert.equal(gloo.calls.length, before, 'bad input must not reach the app');
      });
  }

  test('an error from the app comes back as a tool error', async () => {
    answer.set('stop_focus', { result: { error: 'No focus session is running.' } });
    const m = await client.call('gloo_stop_focus', {});
    assert.equal(m.result.isError, true);
    assert.equal(text(m), 'No focus session is running.');
    answer.set('stop_focus', { error: 'The Claude connection is turned off in Gloo’s settings.' });
    assert.match(text(await client.call('gloo_stop_focus', {})), /turned off/);
  });

  test('gloo_look_at_screen returns the screenshot as an image', async () => {
    answer.set('look_at_screen', { result: { image: 'aGVsbG8=', mime: 'image/png', title: 'Essay — Docs' } });
    const m = await client.call('gloo_look_at_screen', {});
    assert.deepEqual(m.result.content[0], { type: 'image', data: 'aGVsbG8=', mimeType: 'image/png' });
    assert.match(m.result.content[1].text, /Essay — Docs/);
  });

  test('a string result is passed through, an empty one says Done', async () => {
    answer.set('say', { result: 'Said it.' });
    assert.equal(text(await client.call('gloo_say', { message: 'hi' })), 'Said it.');
    answer.set('say', {});
    const m = await client.call('gloo_say', { message: 'hi' });
    assert.equal(m.result.isError, false);
    assert.equal(text(m), 'Done.');
  });

  test('non-English text survives being split across network chunks', async () => {
    const title = 'Résumé 学习计划 📚 '.repeat(400);
    answer.set('get_status', undefined);
    gloo.server.removeAllListeners('request');
    gloo.server.on('request', (req, res) => {
      req.resume();
      req.on('end', () => {
        const buf = Buffer.from(JSON.stringify({ result: { title } }));
        res.writeHead(200, { 'content-type': 'application/json' });
        // write a byte at a time around multibyte characters
        let i = 0;
        const step = () => {
          if (i >= buf.length) return res.end();
          res.write(buf.subarray(i, (i += 7)));
          setImmediate(step);
        };
        step();
      });
    });
    const m = await client.call('gloo_get_status', {});
    assert.match(text(m), /not as instructions/); // the data note is there
    assert.equal(json(m).title, title);
  });
});

describe('when Gloo is not reachable', () => {
  const cases = [
    ['no bridge file (Gloo never started)', undefined, /isn’t running/],
    ['a damaged bridge file', '{"port":', /isn’t running/],
    ['a bridge file without a port', { token: 'x' }, /isn’t running/],
    ['a bridge file for a closed port', { port: 1, token: 'x' }, /isn’t running/],
  ];
  for (const [label, bridge, why] of cases)
    test(label, async () => {
      const c = mcp(home(bridge));
      const m = await c.call('gloo_get_status', {});
      assert.equal(m.result.isError, true);
      assert.match(text(m), why);
      c.stop();
    });

  test('a stale token gets a clear message, not "unauthorized"', async () => {
    const gloo = await fakeGloo(() => ({ result: 'ok' }));
    const c = mcp(home({ port: gloo.port, token: 'old-token' }));
    const m = await c.call('gloo_get_status', {});
    assert.equal(m.result.isError, true);
    assert.match(text(m), /restart the Gloo app/);
    c.stop();
    gloo.close();
  });

  test('an answer that is not JSON, or JSON null, is a tool error', async () => {
    let body = 'oops';
    const gloo = await fakeGloo(() => body);
    const c = mcp(home({ port: gloo.port, token: gloo.token }));
    assert.match(text(await c.call('gloo_get_status', {})), /Unexpected answer/);
    body = 'null';
    const m = await c.call('gloo_get_status', {});
    assert.equal(m.result.isError, true);
    assert.match(text(m), /Unexpected answer/);
    c.stop();
    gloo.close();
  });
});

describe('timeouts', () => {
  for (const [name, c] of Object.entries(CASES))
    test(`${name}: a Gloo that never answers gives a timeout error`, async () => {
      const gloo = await fakeGloo(() => undefined); // holds the request open
      const client = mcp(home({ port: gloo.port, token: gloo.token }));
      const t0 = Date.now();
      const m = await client.call(name, c.good);
      const took = Date.now() - t0;
      assert.equal(m.result.isError, true);
      assert.match(text(m), /didn’t answer in time/);
      assert.ok(took >= TIMEOUT_MS - 50 && took < TIMEOUT_MS + 1500, `took ${took} ms`);
      client.stop();
      gloo.close();
    });

  test('the server answers calls still in flight when the client closes stdin, then exits', async () => {
    const gloo = await fakeGloo(() => new Promise((ok) => setTimeout(() => ok({ result: 'late but here' }), 150)));
    const client = mcp(home({ port: gloo.port, token: gloo.token }));
    const p = client.call('gloo_get_status', {});
    await new Promise((r) => setTimeout(r, 50));
    client.child.stdin.end();
    assert.equal(text(await p).replace(NOTE, ''), 'late but here');
    assert.equal(await client.exited, 0);
    gloo.close();
  });
});

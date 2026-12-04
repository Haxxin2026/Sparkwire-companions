const test = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { RUNS } = require('./_env.js');
const D = require('../../core/distract.js');

const ALL = Object.entries(D.GROUPS).flatMap(([g, G]) => G.sites.map((s) => ({ g, s })));
const withDomain = ALL.filter(({ s }) => s.domains.length);
const label = fc.stringMatching(/^[a-z]{2,8}$/).filter((x) => x !== 'music' && x !== 'tv');
const win = fc.record({ app: fc.option(fc.string()), title: fc.option(fc.string()), url: fc.option(fc.oneof(fc.webUrl(), fc.string())), bid: fc.option(fc.string()) }, { requiredKeys: [] });
const rect = fc.record({ x: fc.integer({ min: -500, max: 3000 }), y: fc.integer({ min: -500, max: 2000 }), w: fc.integer({ min: -10, max: 3000 }), h: fc.integer({ min: -10, max: 2000 }) });

test('match never throws on any window and returns a string', () => {
  fc.assert(
    fc.property(win, fc.option(fc.string()), fc.boolean(), (w, extra, music) => typeof D.match(w, { extra, allowMusic: music }) === 'string'),
    { numRuns: RUNS * 2 },
  );
  assert.equal(D.match(null), '');
  assert.equal(D.match(undefined, undefined), '');
});

test('every listed site is caught on its own domain and its subdomains', () => {
  fc.assert(
    fc.property(fc.constantFrom(...withDomain), fc.nat(), fc.option(label), fc.webPath(), ({ s }, i, sub, path) => {
      const d = s.domains[i % s.domains.length];
      const url = 'https://' + (sub ? sub + '.' : 'www.') + d + path;
      return D.match({ url }) === s.name;
    }),
    { numRuns: RUNS },
  );
});

test('a look-alike domain is not that site', () => {
  fc.assert(
    fc.property(fc.constantFrom(...withDomain), fc.nat(), ({ s }, i) => {
      const d = s.domains[i % s.domains.length];
      return D.match({ url: 'https://zzq' + d + '/' }) !== s.name && D.match({ url: 'https://' + d + '.zzq.example/' }) !== s.name;
    }),
    { numRuns: RUNS },
  );
});

test('switching a group off lets its sites through; music always wins while allowed', () => {
  fc.assert(
    fc.property(fc.constantFrom(...withDomain), ({ g, s }) => D.match({ url: 'https://' + s.domains[0] + '/' }, { groups: { [g]: false } }) !== s.name),
    { numRuns: RUNS },
  );
  assert.equal(D.match({ url: 'https://music.youtube.com/watch?v=1' }), '');
  assert.equal(D.match({ url: 'https://music.youtube.com/watch?v=1' }, { allowMusic: false }), 'YouTube');
  assert.equal(D.match({ app: 'Spotify' }), '');
  assert.equal(D.match({ app: 'Discord.exe' }), 'Discord');
  assert.equal(D.match({ app: 'launcher', bid: 'C:\\Games\\Steam\\steam.exe' }), D.match({ app: 'steam' }));
  assert.equal(D.match({ bid: 'com.hnc.Discord.helper' }), 'Discord');
});

test('titles: only a whole piece of the title counts', () => {
  assert.deepEqual(D.titleParts('(3) Home / X - Google Chrome'), ['home', 'x']);
  assert.equal(D.match({ title: 'Home - YouTube - Google Chrome' }), 'YouTube');
  assert.equal(D.match({ title: 'Netflix case study.docx' }), '');
  assert.equal(D.match({ title: 'Cats on Instagram' }), 'Instagram');
  // a real address beats the title
  assert.equal(D.match({ title: 'YouTube', url: 'https://docs.google.com/x' }), '');
});

test('the user list: words, domains and odd characters', () => {
  assert.equal(D.match({ url: 'https://news.ycombinator.com/' }, { extra: 'ycombinator.com' }), 'ycombinator.com');
  assert.equal(D.match({ app: 'Slack' }, { extra: 'slack, mail' }), 'Slack');
  assert.equal(D.match({ title: 'Inbox - Mail' }, { extra: 'mail' }), 'Mail');
  assert.equal(D.match({ title: 'Gmail' }, { extra: 'mail' }), ''); // whole words only
  assert.equal(D.match({ url: 'https://example.com' }, { extra: D.OLD_DEFAULT }), '');
  fc.assert(
    fc.property(fc.string(), fc.string(), (extra, title) => typeof D.match({ title }, { extra, groups: { social: false, video: false, games: false, chat: false } }) === 'string'),
    { numRuns: RUNS },
  );
  assert.equal(D.match({ title: 'c++ (draft)' }, { extra: 'c++' }), 'C++');
});

test('hostOf lowercases, drops www and the port, and rejects non-URLs', () => {
  assert.equal(D.hostOf('HTTPS://WWW.YouTube.com:443/watch'), 'youtube.com');
  assert.equal(D.hostOf('youtube.com'), '');
  assert.equal(D.hostOf(null), '');
  fc.assert(
    fc.property(fc.webUrl(), (u) => {
      const h = D.hostOf(u);
      return h === h.toLowerCase() && !h.startsWith('www.') && !/[/?#:]/.test(h) && h.length > 0;
    }),
    { numRuns: RUNS },
  );
});

test('exposed is a share between 0 and 1', () => {
  fc.assert(
    fc.property(rect, fc.array(rect, { maxLength: 5 }), (r, front) => {
      const v = D.exposed(r, front);
      return v >= 0 && v <= 1;
    }),
    { numRuns: RUNS },
  );
  const r = { x: 0, y: 0, w: 1000, h: 800 };
  assert.equal(D.exposed(r, []), 1);
  assert.equal(D.exposed(r, [r]), 0);
  assert.equal(D.exposed(r, [{ x: 0, y: 0, w: 500, h: 800 }]), 0.5);
  assert.equal(D.exposed(null, []), 0);
});

test('background finds a visible distraction next to work, and ignores covered or tiny ones', () => {
  const front = { app: 'Pages', bounds: { x: 0, y: 0, w: 960, h: 1000 } };
  const yt = { app: 'Chrome', url: 'https://youtube.com/watch', bounds: { x: 960, y: 0, w: 960, h: 1000 } };
  assert.equal(D.background(front, [yt], {}, { w: 1920, h: 1000 }).name, 'YouTube');
  assert.equal(D.background(front, [{ ...yt, bounds: { x: 0, y: 0, w: 960, h: 1000 } }], {}, { w: 1920, h: 1000 }), null);
  assert.equal(D.background(front, [{ ...yt, bounds: { x: 960, y: 0, w: 100, h: 100 } }], {}), null);
  assert.equal(D.background(front, [{ ...yt, bounds: { x: 1900, y: 0, w: 960, h: 1000 } }], {}, { w: 1920, h: 1000 }), null);
  assert.equal(D.background(front, null), null);
  fc.assert(
    fc.property(fc.array(fc.record({ url: fc.constantFrom('https://youtube.com', 'https://docs.google.com', ''), bounds: rect }), { maxLength: 6 }), fc.boolean(), (others, z) => {
      const b = D.background(front, others, { zOrdered: z }, { w: 1920, h: 1080 });
      return b === null || (b.name === 'YouTube' && b.bounds.w >= 200 && b.bounds.h >= 140);
    }),
    { numRuns: RUNS },
  );
});

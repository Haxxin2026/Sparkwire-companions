// The live "Gloo downloads" page, served by the counter worker at / and /dashboard.
// The page reads /data on the same origin and redraws every 5 minutes. No cookies, no third-party anything.
// Client code avoids backticks so it can live inside String.raw below.

export const DASH_HTML = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gloo downloads</title><meta name="robots" content="noindex">
<style>
:root{--bg:#fbf8f3;--panel:#fff;--fg:#2b2622;--mut:#7a7068;--line:#ebe4da;--a:#5fb87a;--b:#9bd3ad;--c:#e6a15a}
@media (prefers-color-scheme:dark){:root{--bg:#1c1a18;--panel:#262320;--fg:#f1ece6;--mut:#a39a91;--line:#38332e;--a:#6cc487;--b:#3f7a52;--c:#e0a565}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
main{max-width:1040px;margin:0 auto;padding:28px 18px 48px}
h1{font:600 28px/1.2 ui-rounded,-apple-system,sans-serif;margin:0 0 4px}h2{font-size:15px;font-weight:600;margin:0 0 10px}
.mut{color:var(--mut)}.small{font-size:13px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:20px 0}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px}
.k{font-size:13px;color:var(--mut)}.v{font:600 30px/1.1 ui-rounded,-apple-system,sans-serif;margin-top:6px;font-variant-numeric:tabular-nums}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;margin-bottom:12px}
svg{display:block;width:100%;height:auto}svg text{fill:var(--mut);font-size:11px}
table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}td.n,th.n{text-align:right}
.key{display:inline-block;width:10px;height:10px;border-radius:3px;margin:0 4px 0 10px;vertical-align:-1px}
.empty{color:var(--mut);font-size:13px;padding:20px 0}
</style></head><body><main>
<h1>Gloo downloads</h1>
<p class="mut small" id="status">Loading…</p>
<h2>Real downloads <span class="small mut">(people whose browser followed a download link; bots and link checkers left out)</span></h2>
<div class="tiles">
 <div class="card"><div class="k">Real downloads (unique people, all time)</div><div class="v" id="r-total">–</div></div>
 <div class="card"><div class="k">Real: Mac</div><div class="v" id="r-mac">–</div></div>
 <div class="card"><div class="k">Real: Windows</div><div class="v" id="r-win">–</div></div>
 <div class="card"><div class="k">Real downloads today</div><div class="v" id="r-today">–</div></div>
 <div class="card"><div class="k">Bot and automated requests (all time)</div><div class="v" id="r-bot">–</div></div>
</div>
<div class="grid">
 <div class="card"><h2>Real downloads per day <span class="small mut">unique people</span></h2><div id="c-real"></div></div>
 <div class="card"><h2>Real downloads by platform and source</h2><table><thead><tr><th>Platform</th><th>Source</th><th class="n">People</th><th class="n">Bot requests</th></tr></thead><tbody id="real-tb"></tbody></table></div>
</div>
<h2 style="margin-top:24px">GitHub count <span class="small mut">(includes bots and updates)</span></h2>
<div class="tiles">
 <div class="card"><div class="k">GitHub count (includes bots and updates)</div><div class="v" id="t-total">–</div></div>
 <div class="card"><div class="k">GitHub: Mac</div><div class="v" id="t-mac">–</div></div>
 <div class="card"><div class="k">GitHub: Windows</div><div class="v" id="t-win">–</div></div>
</div>
<div class="card" style="margin-bottom:12px"><h2>GitHub count over time (includes bots and updates)</h2><div id="c-hourly"></div></div>
<div class="grid">
 <div class="card"><h2>GitHub count by installer</h2><div id="c-plat"></div></div>
 <div class="card"><h2>Every release (GitHub count)</h2><table><thead><tr><th>Release</th><th>Published</th><th class="n">Downloads</th></tr></thead><tbody id="rel"></tbody></table></div>
</div>
<h2 style="margin-top:24px">Old counter <span class="small mut">(download-page beacon, 4 Dec 2026 until the /get/ links went live)</span></h2>
<div class="grid">
 <div class="card"><div class="k">Old counter: unique downloaders (all time)</div><div class="v" id="t-uniq">–</div><div class="k" style="margin-top:18px">Old counter: today</div><div class="v" id="t-today">–</div></div>
 <div class="card"><h2>Old counter per day <span class="small mut"><span class="key" style="background:var(--b)"></span>all<span class="key" style="background:var(--a)"></span>unique people</span></h2><div id="c-daily"></div></div>
</div>
<p class="mut small" style="margin-top:16px">Real downloads are counted by gloo-dl's /get/ links, which then send the browser on to the newest GitHub release. A request counts as a person only when it is a real browser navigation (not a HEAD request) from a browser that isn't a known bot, crawler, link preview or scanner; everything else is counted as a bot. The GitHub count is GitHub's public number for the .dmg and .exe files, refreshed every hour; it also includes app updates, repeat downloads and automated fetches. The old counter was a one-time ping from the download pages. Unique people are counted per day with a code that changes daily and can't be traced back to anyone; no cookies or IP addresses are stored.</p>
</main><script src="/dash.js"></script></body></html>`;

export const DASH_JS = String.raw`(function () {
  var NS = 'http://www.w3.org/2000/svg';
  var fmt = new Intl.NumberFormat('en-US');
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, parent, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function svg(box, w, h) { box.replaceChildren(); return el('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img' }, box); }
  function empty(box, msg) { box.replaceChildren(); var p = document.createElement('div'); p.className = 'empty'; p.textContent = msg; box.appendChild(p); }
  function ago(iso) {
    var m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago';
  }

  function line(box, pts) {
    if (pts.length < 2) return empty(box, pts.length ? 'Started tracking at ' + new Date(pts[0].hour).toLocaleString() + ' (' + fmt.format(pts[0].total) + '). The line fills in hour by hour.' : 'No data yet.');
    var W = 960, H = 220, L = 50, B = 24, T = 10;
    var s = svg(box, W, H);
    var t0 = Date.parse(pts[0].hour), t1 = Date.parse(pts[pts.length - 1].hour);
    var lo = Math.min.apply(null, pts.map(function (p) { return p.total; })), hi = Math.max.apply(null, pts.map(function (p) { return p.total; }));
    if (hi === lo) { hi += 1; lo = Math.max(0, lo - 1); }
    function x(t) { return L + (W - L - 10) * (t - t0) / Math.max(1, t1 - t0); }
    function y(v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); }
    [lo, (lo + hi) / 2, hi].forEach(function (v) {
      el('line', { x1: L, x2: W - 10, y1: y(v), y2: y(v), stroke: 'var(--line)' }, s);
      el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, s, fmt.format(Math.round(v)));
    });
    [t0, t1].forEach(function (t, i) { el('text', { x: x(t), y: H - 6, 'text-anchor': i ? 'end' : 'start' }, s, new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric' })); });
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + x(Date.parse(p.hour)).toFixed(1) + ' ' + y(p.total).toFixed(1); }).join(' ');
    el('path', { d: d, fill: 'none', stroke: 'var(--a)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, s);
    var last = pts[pts.length - 1];
    el('circle', { cx: x(t1), cy: y(last.total), r: 4, fill: 'var(--a)' }, s);
  }

  function realDaily(box, rows) {
    var by = {};
    rows.forEach(function (r) { var d = by[r.day] || (by[r.day] = 0); by[r.day] = d + (+r.uniq); });
    var days = Object.keys(by).sort().slice(-30);
    if (!days.length) return empty(box, 'No real downloads counted yet.');
    var W = 460, H = 200, L = 30, B = 22, T = 8, max = Math.max.apply(null, days.map(function (d) { return by[d]; })) || 1;
    var s = svg(box, W, H), bw = (W - L) / days.length;
    el('text', { x: L - 4, y: T + 8, 'text-anchor': 'end' }, s, fmt.format(max));
    el('text', { x: L - 4, y: H - B, 'text-anchor': 'end' }, s, '0');
    days.forEach(function (d, i) {
      var h = (H - T - B) * by[d] / max, bx = L + i * bw + bw * 0.15, w = bw * 0.7;
      el('rect', { x: bx, y: H - B - h, width: w, height: h, rx: 2, fill: 'var(--a)' }, s).appendChild(document.createElementNS(NS, 'title')).textContent = d + ': ' + by[d] + ' people';
    });
    el('text', { x: L, y: H - 6 }, s, days[0].slice(5));
    if (days.length > 1) el('text', { x: W, y: H - 6, 'text-anchor': 'end' }, s, days[days.length - 1].slice(5));
  }

  function daily(box, rows) {
    var by = {};
    rows.forEach(function (r) { var d = by[r.day] || (by[r.day] = { hits: 0, uniq: 0 }); d.hits += +r.hits; d.uniq += +r.uniq; });
    var days = Object.keys(by).sort().slice(-30);
    if (!days.length) return empty(box, 'No site downloads yet. The counter started on 4 Dec 2026.');
    var W = 460, H = 200, L = 30, B = 22, T = 8, max = Math.max.apply(null, days.map(function (d) { return by[d].hits; })) || 1;
    var s = svg(box, W, H), bw = (W - L) / days.length;
    el('text', { x: L - 4, y: T + 8, 'text-anchor': 'end' }, s, fmt.format(max));
    el('text', { x: L - 4, y: H - B, 'text-anchor': 'end' }, s, '0');
    days.forEach(function (d, i) {
      var h1 = (H - T - B) * by[d].hits / max, h2 = (H - T - B) * by[d].uniq / max, bx = L + i * bw + bw * 0.15, w = bw * 0.7;
      el('rect', { x: bx, y: H - B - h1, width: w, height: h1, rx: 2, fill: 'var(--b)' }, s).appendChild(document.createElementNS(NS, 'title')).textContent = d + ': ' + by[d].hits + ' downloads, ' + by[d].uniq + ' people';
      el('rect', { x: bx + w * 0.2, y: H - B - h2, width: w * 0.6, height: h2, rx: 2, fill: 'var(--a)' }, s);
    });
    el('text', { x: L, y: H - 6 }, s, days[0].slice(5));
    if (days.length > 1) el('text', { x: W, y: H - 6, 'text-anchor': 'end' }, s, days[days.length - 1].slice(5));
  }

  function bars(box, items) {
    if (!items.length) return empty(box, 'No data yet.');
    var W = 460, rowH = 30, L = 150, H = items.length * rowH + 4, max = items[0][1] || 1, s = svg(box, W, H);
    items.forEach(function (it, i) {
      var y = i * rowH + 4, w = (W - L - 60) * it[1] / max;
      el('text', { x: L - 8, y: y + 16, 'text-anchor': 'end' }, s, it[0]);
      el('rect', { x: L, y: y + 3, width: Math.max(2, w), height: rowH - 10, rx: 4, fill: 'var(--a)' }, s);
      el('text', { x: L + w + 6, y: y + 16 }, s, fmt.format(it[1]));
    });
  }

  function draw(j) {
    var rel = (j.github && j.github.releases) || [], plat = {}, total = 0, mac = 0, win = 0;
    rel.forEach(function (r) { r.assets.forEach(function (a) { total += a.count; if (a.platform === 'Windows') win += a.count; else mac += a.count; plat[a.platform] = (plat[a.platform] || 0) + a.count; }); });
    var today = new Date().toISOString().slice(0, 10), uniq = 0, td = 0;
    j.daily.forEach(function (r) { uniq += +r.uniq; if (r.day === today) td += +r.hits; });
    $('t-total').textContent = j.github ? fmt.format(total) : '–';
    $('t-mac').textContent = j.github ? fmt.format(mac) : '–';
    $('t-win').textContent = j.github ? fmt.format(win) : '–';
    $('t-uniq').textContent = fmt.format(uniq);
    // real downloads: /get/ redirects. People = human unique per day; test rows (?from=test) are left out.
    var get = (j.get || []).filter(function (r) { return r.source !== 'test'; }), human = get.filter(function (r) { return r.kind === 'human'; });
    var rt = 0, rm = 0, rw = 0, rtd = 0, bot = 0, NAMES = { mac: 'Mac (Apple Silicon)', 'mac-intel': 'Mac (Intel)', windows: 'Windows' }, combo = {};
    get.forEach(function (r) {
      var k = r.platform + '|' + r.source, c = combo[k] || (combo[k] = { p: r.platform, s: r.source, people: 0, bots: 0 });
      if (r.kind === 'human') {
        c.people += +r.uniq; rt += +r.uniq; if (r.platform === 'windows') rw += +r.uniq; else rm += +r.uniq; if (r.day === today) rtd += +r.uniq;
      } else { c.bots += +r.hits; bot += +r.hits; }
    });
    $('r-total').textContent = fmt.format(rt);
    $('r-mac').textContent = fmt.format(rm);
    $('r-win').textContent = fmt.format(rw);
    $('r-today').textContent = fmt.format(rtd);
    $('r-bot').textContent = fmt.format(bot);
    realDaily($('c-real'), human);
    var rtb = $('real-tb'), list = Object.keys(combo).map(function (k) { return combo[k]; }).sort(function (a, b) { return b.people - a.people || b.bots - a.bots; });
    rtb.replaceChildren();
    if (!list.length) { var er = document.createElement('tr'), ec = document.createElement('td'); ec.colSpan = 4; ec.className = 'mut'; ec.textContent = 'Nothing counted yet.'; er.appendChild(ec); rtb.appendChild(er); }
    list.forEach(function (c) {
      var tr = document.createElement('tr');
      [NAMES[c.p] || c.p, c.s, fmt.format(c.people), fmt.format(c.bots)].forEach(function (v, i) { var td = document.createElement('td'); td.textContent = v; if (i > 1) td.className = 'n'; tr.appendChild(td); });
      rtb.appendChild(tr);
    });
    $('t-today').textContent = fmt.format(td);
    $('status').textContent = 'Live. GitHub counts ' + (j.github ? 'updated ' + ago(j.github.at) : 'not fetched yet') + '; real downloads are up to the minute. This page refreshes itself every 5 minutes.';
    line($('c-hourly'), j.hourly);
    daily($('c-daily'), j.daily);
    bars($('c-plat'), Object.keys(plat).map(function (k) { return [k, plat[k]]; }).sort(function (a, b) { return b[1] - a[1]; }));
    var tb = $('rel');
    tb.replaceChildren();
    rel.forEach(function (r) {
      var tr = document.createElement('tr'), n = r.assets.reduce(function (s, a) { return s + a.count; }, 0);
      [r.release, r.published, fmt.format(n)].forEach(function (v, i) { var td = document.createElement('td'); td.textContent = v; if (i === 2) td.className = 'n'; tr.appendChild(td); });
      tb.appendChild(tr);
    });
  }

  function load() {
    fetch('/data', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(draw)
      .catch(function () { $('status').textContent = 'Could not load the numbers just now. Trying again in 5 minutes.'; });
  }
  load();
  setInterval(load, 300000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();`;

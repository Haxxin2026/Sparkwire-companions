/* Local error log. Gloo never sends it anywhere: it's a plain text file in the app's data folder
   (…/Sparkwire Companions/logs/gloo.log) that someone can choose to attach to a bug report.
   It holds what went wrong in the code and where, never what the person was doing: quoted text (goals, window and
   tab titles, plan steps), web addresses, email addresses and the home folder path are scrubbed from every line.
   The file rolls over at 256 KB and one old copy is kept, so it never grows past about half a megabyte. */
const fs = require('fs'),
  path = require('path'),
  os = require('os');

const APP_ROOT = path.resolve(__dirname, '..');
const HOME = os.homedir();

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
// one line of text, safe to keep: no personal data, no line breaks, bounded length
function scrub(text, max) {
  let s = String(text == null ? '' : text);
  // code locations stay useful: the app's own files become relative paths, everything else under home becomes ~
  if (APP_ROOT.length > 1) s = s.replace(new RegExp(escapeRe(APP_ROOT), 'g'), '<app>');
  if (HOME && HOME.length > 1) s = s.replace(new RegExp(escapeRe(HOME), 'g'), '~');
  s = s
    // web addresses (not the file:// paths of Gloo's own code)
    .replace(/\b(?!file:)[a-z][a-z0-9+.-]*:\/\/[^\s)'"<>]*/gi, '<url>')
    .replace(/\bwww\.[^\s)'"<>]+/gi, '<url>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
    // V8's "(reading 'x')" names a property in the code, so it stays; any other quoted text may be the user's words
    .replace(/(\((?:reading|setting) )'([\w$]{1,40})'\)/g, '$1‹$2›)')
    .replace(/"[^"\n]*"|'[^'\n]*'|“[^”\n]*”|‘[^’\n]*’|`[^`\n]*`|«[^»\n]*»/g, (q) => q[0] + '…' + q[q.length - 1])
    .replace(/‹([\w$]+)›/g, "'$1'")
    .replace(/\s+/g, ' ')
    .trim();
  const n = max || 400;
  return s.length > n ? s.slice(0, n) + '…' : s;
}
// "at fn (file:///…/desktop/overlay.js:12:3)" lines only, at most a few
function stackOf(err, frames) {
  const st = err && typeof err === 'object' && typeof err.stack === 'string' ? err.stack : '';
  return st
    .split('\n')
    .filter((l) => /^\s*at\s/.test(l))
    .slice(0, frames || 8)
    .map((l) => scrub(l, 200));
}

function create(dir, opts) {
  opts = opts || {};
  const maxBytes = opts.maxBytes || 256 * 1024,
    perMinute = opts.perMinute || 60,
    file = path.join(dir, opts.name || 'gloo.log'),
    old = file.replace(/\.log$/, '') + '.1.log';
  let windowStart = 0,
    count = 0,
    dropped = 0,
    ready = false;
  function rotate() {
    try {
      if (fs.statSync(file).size >= maxBytes) fs.renameSync(file, old);
    } catch (e) {
      /* no file yet */
    }
  }
  function append(line) {
    try {
      if (!ready) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        ready = true;
      }
      rotate();
      fs.appendFileSync(file, line + '\n', { mode: 0o600 });
    } catch (e) {
      /* logging must never be the thing that crashes Gloo */
    }
  }
  /* level: 'error' | 'warn' | 'info'. where: a short fixed label ('main', 'overlay', 'render-process-gone'…).
     what: an Error, or a message string. Only the error's type, scrubbed message and code locations are kept. */
  function write(level, where, what) {
    const now = Date.now();
    if (now - windowStart > 60000) {
      if (dropped) append(`${new Date(now).toISOString()} warn log: ${dropped} more lines dropped`);
      windowStart = now;
      count = 0;
      dropped = 0;
    }
    if (++count > perMinute) return void dropped++;
    const isErr = what && typeof what === 'object';
    const name = isErr ? scrub(what.name || 'Error', 40) : '';
    const msg = scrub(isErr ? what.message : what, 300);
    const head = `${new Date(now).toISOString()} ${level} ${scrub(where, 40)}: ${name ? name + ': ' : ''}${msg}`;
    append([head].concat(isErr ? stackOf(what).map((l) => '    ' + l) : []).join('\n'));
  }
  return {
    file,
    old,
    write,
    error: (where, what) => write('error', where, what),
    warn: (where, what) => write('warn', where, what),
    info: (where, what) => write('info', where, what),
  };
}

module.exports = { create, scrub, stackOf };

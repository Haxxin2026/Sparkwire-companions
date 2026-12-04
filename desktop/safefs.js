/* Crash-safe file writes. A write goes to a temporary file next to the target, is flushed to disk, then renamed over
   the target in one step, so a crash or power cut leaves either the old file or the new one, never half of each. */
const fs = require('fs'),
  path = require('path');

let seq = 0;
function writeAtomic(file, data, opts) {
  const mode = (opts && opts.mode) || 0o644;
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + process.pid + '.' + ++seq + '.tmp');
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'w', mode);
    fs.writeFileSync(fd, data);
    try {
      fs.fsyncSync(fd);
    } catch (e) {
      /* some file systems can't fsync; the rename is still atomic */
    }
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, file);
  } catch (e) {
    if (fd !== null)
      try {
        fs.closeSync(fd);
      } catch (e2) {}
    try {
      fs.unlinkSync(tmp);
    } catch (e2) {}
    throw e;
  }
}

// reads a JSON file; a missing or damaged file gives the fallback instead of throwing
function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return fallback;
  }
}

module.exports = { writeAtomic, readJSON };

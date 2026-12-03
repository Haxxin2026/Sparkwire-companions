/* Reads the text in a picture of your work window, on this computer, with macOS's own text recognition (the
   Vision framework, the same one behind Live Text). This is what lets even a small local AI know what's actually in
   your document. Nothing is saved or sent anywhere. macOS only; elsewhere it returns ''. */
const { execFile } = require('child_process');

// JavaScript for Automation, bridged to Vision. Lines come back top to bottom, then left to right.
const JXA = `ObjC.import('Foundation');
ObjC.import('Vision');
function run(argv) {
  var url = $.NSURL.fileURLWithPath(argv[0]);
  var req = $.VNRecognizeTextRequest.alloc.init;
  req.recognitionLevel = 0; // accurate
  req.usesLanguageCorrection = true;
  var h = $.VNImageRequestHandler.alloc.initWithURLOptions(url, $.NSDictionary.dictionary);
  h.performRequestsError($.NSArray.arrayWithObject(req), null);
  var res = req.results, out = [];
  if (!res || res.isNil()) return '[]';
  for (var i = 0; i < res.count; i++) {
    var o = res.objectAtIndex(i), c = o.topCandidates(1);
    if (!c.count) continue;
    var s = c.objectAtIndex(0).string.js, x = 0, y = 0;
    try { var b = o.boundingBox; x = b.origin.x; y = b.origin.y + b.size.height; } catch (e) {}
    out.push({ s: s, x: x, y: y });
  }
  return JSON.stringify(out);
}`;

function ocr(file, timeout) {
  if (process.platform !== 'darwin') return Promise.resolve('');
  return new Promise((res) =>
    execFile('osascript', ['-l', 'JavaScript', '-e', JXA, file], { timeout: timeout || 9000, maxBuffer: 4 << 20 }, (err, out) => {
      if (err) return res('');
      try {
        res(layout(JSON.parse(String(out))));
      } catch (e) {
        res('');
      }
    }),
  );
}

// put the recognized pieces back into reading order: rows top to bottom (Vision's y grows upward), then left to right
function layout(items) {
  const rows = [];
  items
    .filter((i) => i && i.s && i.s.trim())
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .forEach((i) => {
      const r = rows.find((r) => Math.abs(r.y - i.y) < 0.008);
      if (r) r.items.push(i);
      else rows.push({ y: i.y, items: [i] });
    });
  return rows
    .map((r) =>
      r.items
        .sort((a, b) => a.x - b.x)
        .map((i) => i.s.trim())
        .join('   '),
    )
    .join('\n');
}

module.exports = { ocr, layout };

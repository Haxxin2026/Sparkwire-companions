/* Tasks, reminders, wake/bedtime routines and a small rule-based language parser (no AI calls needed). */
(function (SW) {
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const NUMW = {
    a: 1,
    an: 1,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    ten: 10,
    fifteen: 15,
    twenty: 20,
    thirty: 30,
    forty: 40,
    'forty-five': 45,
    sixty: 60,
  };
  const num = (w) => (w in NUMW ? NUMW[w] : parseFloat(w));

  // Pull a time out of free text. Returns {due:ms|null, text:remaining}
  function extractTime(text, now = new Date()) {
    let s = ' ' + text + ' ',
      due = null,
      dayOff = null,
      hh = null,
      mm = 0,
      partDefault = null,
      rel = null;
    const cut = (re) => {
      const m = s.match(re);
      if (m) s = s.replace(m[0], ' ');
      return m;
    };
    let m;
    if ((m = cut(/\s(?:in|after)\s+half\s+an?\s+hour\b/i))) rel = 30;
    else if (
      (m = cut(
        /\s(?:in|after)\s+(an?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|forty-five|sixty|\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/i,
      ))
    )
      rel = num(m[1].toLowerCase()) * (/^h/i.test(m[2]) ? 60 : 1);
    if ((m = cut(/\s(tomorrow|tmrw|tmr)(\s+(morning|afternoon|evening|night))?\b/i))) {
      dayOff = 1;
      partDefault = m[3] ? m[3].toLowerCase() : 'morning';
    } else if ((m = cut(/\s(tonight)\b/i))) {
      dayOff = 0;
      partDefault = 'night';
    } else if ((m = cut(/\s(?:this\s+)?(morning|afternoon|evening)\b/i))) {
      dayOff = 0;
      partDefault = m[1].toLowerCase();
    } else if ((m = cut(/\s(today)\b/i))) dayOff = 0;
    else if ((m = cut(/\s(?:on\s+|next\s+|this\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i))) {
      const t = DAYS.indexOf(m[1].toLowerCase());
      dayOff = (t - now.getDay() + 7) % 7 || 7;
      partDefault = 'morning';
    }
    const beforeClock = s;
    if ((m = cut(/\s(?:at|by|@)\s*(noon|midday|midnight)\b/i))) {
      hh = /mid/.test(m[1]) && /night/.test(m[1]) ? 0 : 12;
    } else if (
      (m = cut(/\s(?:at|by|@|around)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?=\s|$)/i)) ||
      (m = cut(/\s(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=\s|$)/i))
    ) {
      hh = parseInt(m[1], 10);
      mm = m[2] ? parseInt(m[2], 10) : 0;
      const ap = m[3] ? m[3][0].toLowerCase() : null;
      if (hh > 23 || mm > 59) {
        // "page 7 at 25" or "7:75" is not a clock time: leave the words in the text
        s = beforeClock;
        hh = null;
        mm = 0;
      } else if (ap === 'p' && hh < 12) hh += 12;
      if (ap === 'a' && hh === 12) hh = 0;
      // "tonight at 9", "tomorrow evening at 7": the part of day already says PM
      if (hh != null && !ap && hh < 12 && /afternoon|evening|night/.test(partDefault || '')) hh += 12;
      if (hh != null && !ap && hh <= 12) {
        if (hh < 7) hh += 12;
        else if (dayOff == null || dayOff === 0) {
          const t = new Date(now);
          t.setHours(hh, mm, 0, 0);
          if (t <= now && hh + 12 < 24) {
            const t2 = new Date(now);
            t2.setHours(hh + 12, mm, 0, 0);
            if (t2 > now) hh += 12;
          }
        }
      }
    }
    if (rel != null) due = now.getTime() + rel * 60000;
    else if (hh != null || dayOff != null) {
      const d = new Date(now);
      d.setSeconds(0, 0);
      if (dayOff) d.setDate(d.getDate() + dayOff);
      if (hh == null) {
        const P = { morning: 9, afternoon: 15, evening: 19, night: 20 };
        hh = P[partDefault] || 9;
        mm = 0;
        if (dayOff === 0 && !partDefault) {
          hh = Math.min(23, now.getHours() + 1);
          mm = 0;
        }
      }
      d.setHours(hh, mm, 0, 0);
      if (dayOff == null && d <= now) {
        d.setDate(d.getDate() + 1);
        d.setHours(hh, mm, 0, 0); // again: on a DST night today's 2:00 may have become 3:00
      }
      due = d.getTime();
    }
    s = s
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\s+(at|on|by|for|in)$/i, '')
      .replace(/^(to|about|that)\s+/i, '')
      .trim();
    return { due, text: s };
  }

  function cap(s) {
    s = s.trim().replace(/[.!?]+$/, '');
    return s ? s[0].toUpperCase() + s.slice(1) : s;
  }

  function parse(input, now = new Date()) {
    const raw = String(input || '').trim();
    const s = raw
      .toLowerCase()
      .replace(/[.!?]+$/, '')
      .trim();
    if (!s) return { type: 'empty' };
    let m;
    if (/\b(pomodoro)\b/.test(s)) return { type: 'focus', min: 25 };
    if (
      (m = s.match(/\b(?:start|begin|do|set|run)\b.*?(\d+|half an?|an?|one|two)\s*-?\s*(hours?|hrs?|h|minutes?|mins?|m)\b/)) &&
      /(study|focus|session|work|timer|pomodoro|deep)/.test(s)
    ) {
      const n = /half/.test(m[1]) ? 0.5 : num(m[1]);
      return { type: 'focus', min: Math.round(n * (/^h/.test(m[2]) ? 60 : 1)) };
    }
    if ((m = s.match(/^(?:let'?s\s+)?(?:focus|study|work)\s+(?:for\s+)?(\d+|an?)\s*(hours?|hrs?|minutes?|mins?|m)\b/)))
      return { type: 'focus', min: Math.round(num(m[1]) * (/^h/.test(m[2]) ? 60 : 1)) };
    if (/^(start|begin)\b.*\b(stud|focus)/.test(s) || /^(let'?s )?(study|focus)( time| together)?$/.test(s))
      return { type: 'focus', min: null };
    if (/\b(stop|end|cancel)\b.*\b(session|timer|focus)\b/.test(s)) return { type: 'focusStop' };
    if (/(what|show|list|tell).*(today|to ?do|tasks?|my list|need to do|agenda|schedule)/.test(s) || /^(today|my tasks|agenda)$/.test(s))
      return { type: 'today' };
    if (
      (m = raw.match(/^(?:please\s+)?(?:add|put)\s+(.+?)\s+(?:to|on|in)\s+(?:my\s+)?(?:task|to-?do)s?(?:\s+list)?$/i)) ||
      (m = raw.match(/^(?:add|new)\s+(?:a\s+)?task:?\s+(.+)$/i)) ||
      (m = raw.match(/^(?:todo|to-do):\s*(.+)$/i))
    ) {
      const t = extractTime(m[1], now);
      return { type: 'add', text: cap(t.text.replace(/^my\s+/i, '')), due: t.due };
    }
    if ((m = raw.match(/^(?:please\s+)?(?:can you\s+)?remind\s+me\s+(?:to\s+|about\s+|that\s+)?(.+)$/i))) {
      const t = extractTime(m[1], now);
      if (!t.text) return { type: 'unknown' };
      return { type: 'remind', text: cap(t.text), due: t.due || now.getTime() + 60 * 60000, guessed: !t.due };
    }
    if (
      (m = s.match(
        /^(?:wake me(?: up)?|set (?:an |my )?(?:wake-?up )?alarm)(?:\s+(?:at|for))?\s+(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/,
      ))
    ) {
      let h = +m[1];
      const mi = m[2] ? +m[2] : 0,
        ap = m[3] ? m[3][0] : 'a';
      if (h > 24 || mi > 59) return { type: 'unknown' }; // "7:75" is not a time
      if (ap === 'p' && h < 12) h += 12;
      if (ap === 'a' && h === 12) h = 0;
      return { type: 'wake', hhmm: String(h % 24).padStart(2, '0') + ':' + String(mi).padStart(2, '0') };
    }
    if ((m = s.match(/^(?:set\s+)?(?:my\s+)?bedtime(?:\s+(?:to|at|for))?\s+(.+)$/))) {
      const t = extractTime(' at ' + m[1].replace(/^at\s+/, ''), now);
      if (t.due) {
        const d = new Date(t.due);
        return { type: 'bed', hhmm: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') };
      }
    }
    if (/^(hi|hey|hello|yo|hiya|good (morning|afternoon|evening))\b/.test(s)) return { type: 'chat', key: 'hello' };
    if (/how are you|how'?re you|how do you feel/.test(s)) return { type: 'chat', key: 'howareyou' };
    if (/joke|funny/.test(s)) return { type: 'chat', key: 'joke' };
    if (/\b(dance|party)\b/.test(s)) return { type: 'chat', key: 'dance' };
    if (/\b(trick|spin|flip|jump)\b/.test(s)) return { type: 'chat', key: 'trick' };
    if (/\b(sleep|nap|go to bed|good ?night)\b/.test(s)) return { type: 'chat', key: 'sleep' };
    if (/\b(wake up|good morning)\b/.test(s)) return { type: 'chat', key: 'wake' };
    if (/\b(i'?m|i am|feeling)\b.*\b(sad|tired|stressed|anxious|down|bad)\b/.test(s)) return { type: 'chat', key: 'comfort' };
    if (/\b(love you|you'?re cute|good (goo|boy|girl|job))\b/.test(s)) return { type: 'chat', key: 'love' };
    if (/\b(hungry|snack|eat|food|feed)\b/.test(s)) return { type: 'chat', key: 'feed' };
    if (/\b(thank|thanks|ty)\b/.test(s)) return { type: 'chat', key: 'thanks' };
    if (/\bhelp|what can you do\b/.test(s)) return { type: 'chat', key: 'help' };
    return { type: 'unknown' };
  }

  class Tasks extends SW.Emitter {
    constructor(store) {
      super();
      this.store = store;
    }
    get list() {
      return this.store.data.tasks;
    }
    add(text, due) {
      const t = { id: SW.uid(), text: String(text).slice(0, 140), due: due || null, done: false, notified: false, created: Date.now() };
      this.list.push(t);
      this.store.save();
      this.emit('change');
      return t;
    }
    toggle(id) {
      const t = this.list.find((x) => x.id === id);
      if (!t) return null;
      t.done = !t.done;
      t.doneAt = t.done ? Date.now() : null;
      this.store.save();
      this.emit('change');
      if (t.done) this.emit('done', t);
      return t;
    }
    remove(id) {
      const i = this.list.findIndex((x) => x.id === id);
      if (i >= 0) this.list.splice(i, 1);
      this.store.save();
      this.emit('change');
    }
    clearDone() {
      this.store.data.tasks = this.list.filter((t) => !t.done);
      this.store.save();
      this.emit('change');
    }
    today() {
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      return this.list.filter((t) => !t.done && (!t.due || t.due <= end.getTime())).sort((a, b) => (a.due || 9e15) - (b.due || 9e15));
    }
    sorted() {
      return this.list.slice().sort((a, b) => a.done - b.done || (a.due || 9e15) - (b.due || 9e15) || a.created - b.created);
    }
    // call every few seconds; fires reminders and routine moments
    check() {
      const now = Date.now(),
        d = this.store.data;
      for (const t of this.list)
        if (!t.done && t.due && !t.notified && t.due <= now) {
          t.notified = true;
          this.store.save();
          this.emit('remind', t);
        }
      const hm = (str) => {
        if (!str) return null;
        const [h, mi] = str.split(':').map(Number);
        const x = new Date();
        x.setHours(h, mi, 0, 0);
        return x.getTime();
      };
      const today = SW.dayKey(now);
      d.routine.fired = d.routine.fired || {};
      const w = hm(d.routine.wake);
      if (w && now >= w && now - w < 3 * 36e5 && d.routine.fired.wake !== today) {
        d.routine.fired.wake = today;
        this.store.save();
        this.emit('wake');
      }
      const b = hm(d.routine.bed);
      if (b && now >= b && now - b < 2 * 36e5 && d.routine.fired.bed !== today) {
        d.routine.fired.bed = today;
        this.store.save();
        this.emit('bed');
      }
    }
  }
  SW.Tasks = Tasks;
  SW.parseCommand = parse;
  SW.extractTime = extractTime;
})(window.SW);

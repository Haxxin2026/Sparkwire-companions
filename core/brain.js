/* Gloo's behaviour engine: a weighted state machine driven by mood, energy, curiosity, time of day and what the user does.
   Everything is local rules — no language-model calls. */
(function (SW) {
  const { rand, pick, chance, clamp } = SW;

  const LINES = {
    hello: ['Hi hi! It’s me, {name}!', 'Blorp! Hello!', 'Oh! You’re here! Best part of my day.'],
    morning: ['Good morning! I saved you a sunbeam.', 'Rise and wobble!', 'Morning! Let’s have a gentle day.'],
    afternoon: ['Good afternoon! I’ve been practicing my bounce.', 'Afternoon! Want to get something done together?'],
    evening: ['Good evening! Cozy time?', 'Evening! How was your day?'],
    night: ['It’s late… I’m staying up with you.', '*yawn* Night owl mode?'],
    back: ['You’re back! I kept your seat warm.', 'There you are! I practiced a new wobble.', 'Yay, you’re here again!'],
    idle: [
      'Is that a cursor? Can I eat it?',
      'I tried to jump and forgot how. Again.',
      'Do you think jelly can get hiccups? *hic*',
      'I counted all the pixels. Lost count at 3.',
      'Fun fact: I’m 90% wobble.',
      '*hums a squishy tune*',
      'What’s over there? …nothing. Probably.',
      'I’m not clumsy. The floor is just very sudden.',
      'Bloop.',
    ],
    idleMobile: [
      'This room is cozy. Thanks for decorating!',
      'Is it snack o’clock? It feels like snack o’clock.',
      'I tried to jump and forgot how. Again.',
      'Fun fact: I’m 90% wobble.',
      '*hums a squishy tune*',
    ],
    petted: ['Hehe, that tickles!', 'More pats please~', '*happy wobble*', 'Purrrr… wait, can jelly purr?'],
    poke: ['Boing!', 'Hey! Hehe.', 'Wheee!', '*jiggles*', 'Boop!'],
    fed: ['Mmm! {food}!', 'Nom nom nom.', 'Delicious. Is there… more?'],
    thrown: ['Wheeeee!', 'I can fly! Briefly!', 'Again! Again!'],
    dizzy: ['The room is spinning…', 'I meant to do that.', 'Whoa. Two of you now.'],
    focusStart: ['Study mode! I’ll be quiet as a jelly.', 'Let’s do this! {min} minutes, together.', 'Glasses on. Brain on. Let’s go!'],
    focusMid: ['You’re doing great. I’m only pretending to read.', 'Halfway there! *turns page dramatically*', 'Focus buddies forever.'],
    focusDone: ['You did it! {min} minutes!', 'Session complete! I’m so proud of you!', '{min} minutes of focus! Victory wobble!'],
    breakEnd: ['Break’s over — want to go again?', 'Ready for another round? No pressure!'],
    taskDone: ['Checked off! Nice!', 'One less thing! *confetti*', 'Look at you go!'],
    remind: ['Psst! Time to: {task}', 'Reminder! {task}', 'Hey hey! {task}'],
    wake: ['Wakey wakey! It’s {time}. Gentle start today?', 'Good morning! Up we wobble! It’s {time}.'],
    bed: ['It’s almost bedtime. I’m getting sleepy too…', 'Time to wind down. Sweet dreams later!'],
    sleep: ['*yawn* Jelly nap time…', 'Just… resting my eyes…'],
    woken: ['Huh? I’m awake! Totally awake.', '*blinks* Oh, hi!'],
    find: ['Ooh! I found a {thing}!', 'Look what I found! A {thing}!', 'Treasure! A {thing}! I’ll put it on the shelf.'],
    joke: [
      'Why did the jelly blush? It saw the salad dressing!',
      'What do you call a jelly that tells jokes? A goo-fball!',
      'I’d tell you a pudding joke, but it’s too thick.',
      'Why don’t jellies argue? They always wobble it out.',
    ],
    comfort: [
      'Aw. Want a squishy hug? *wobbles closer*',
      'That sounds hard. I’m right here with you.',
      'Let’s take one slow breath together. In… and out…',
    ],
    love: ['*blushes in purple*', 'I like you too! A lot!', 'Best human. Confirmed.'],
    thanks: ['Anytime!', 'Happy to help! *bounce*'],
    feedAsk: ['Snack? I’d never say no to a snack.', 'Ooh, is it food time? Tap the treat jar!'],
    help: [
      'Try: “remind me to drink water in an hour”, “start a 25 minute study session”, “add essay to my task list”, or “what do I need to do today”.',
    ],
    unknown: [
      'Blorp? I didn’t get that. Try “remind me to…” or “start a 25 minute study session”.',
      'Hmm, my jelly brain is small. Try “help”!',
    ],
    levelUp: ['We’re {lvl} now! I unlocked {item}!', 'Friendship level up! You get: {item}!'],
  };
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? v[k] : ''));

  class Brain {
    constructor(goo, store, host) {
      this.goo = goo;
      this.store = store;
      this.host = host;
      this.act = 'idle';
      this.actT = 0;
      this.dur = 2;
      this.data = {};
      this.talkT = rand(40, 90);
      this.studying = false;
      this.lastInput = Date.now();
      this.petAccum = 0;
      this.petT = 0;
      this.findsToday = { day: '', n: 0 };
      goo.onLand = (v) => this.onLand(v);
    }
    get d() {
      return this.store.data;
    }
    line(key, v) {
      const L = LINES[key] || [key];
      return fill(pick(L), Object.assign({ name: this.d.name }, v));
    }
    say(key, v, ms, force) {
      if (!force && this.d.settings.quiet && !['remind', 'wake', 'bed', 'focusDone', 'levelUp', 'find', 'help', 'unknown'].includes(key))
        return;
      this.host.say(this.line(key, v), ms);
    }
    sound(n) {
      if (!this.d.settings.quiet || ['chime', 'wake', 'yay'].includes(n)) this.host.sound(n);
    }
    set(act, dur, data) {
      const g = this.goo;
      if (this.act === 'sleep' && act !== 'sleep') {
        g.baseExpr = 'neutral';
        g.expr = 'neutral';
      }
      this.act = act;
      this.actT = 0;
      this.dur = dur;
      this.data = data || {};
      g.sqBase = 0;
      g.desk = false;
      g.loungeT = act === 'loaf' || act === 'sleep' ? 1 : 0;
      if (!this.studying && g.prop && g.prop.k === 'book') g.prop = null;
      if (this.studying) {
        g.desk = act === 'study';
      }
      switch (act) {
        case 'sleep':
          g.baseExpr = 'sleep';
          g.setExpr('sleep');
          g.sqBase = 0.24;
          break;
        case 'loaf':
          g.sqBase = 0.18;
          g.setExpr(chance(0.4) ? 'sleepy' : 'neutral', dur);
          break;
        case 'study':
          g.walkTarget = null;
          g.pose('type', 1e6);
          g.desk = true;
          g.prop = { k: 'book' };
          g.propT = 0;
          g.baseExpr = 'focus';
          g.setExpr('focus');
          g.sqBase = 0.06;
          break;
        case 'wander':
          g.walkTo(this.data.x, 110 + this.mood * 60);
          break;
        case 'explore':
          g.walkTo(this.data.x, 140);
          break;
      }
      if (act !== 'study' && act !== 'sleep') g.baseExpr = 'neutral';
    }
    get mood() {
      return this.d.stats.mood;
    }
    get energy() {
      return this.d.stats.energy;
    }
    bump(stat, v) {
      this.d.stats[stat] = clamp(this.d.stats[stat] + v, 0, 1);
    }

    choose() {
      const g = this.goo,
        h = SW.hourNow(),
        night = h >= 23 || h < 6.5,
        B = this.host.bounds();
      if (this.studying) return this.set('study', 9999);
      if (this.host.holdStill && this.host.holdStill()) return this.set(chance(0.5) ? 'idle' : 'loaf', rand(2, 4));
      const quiet = this.d.settings.quiet;
      const w = {
        idle: 3,
        wander: 3 + this.energy * 2,
        loaf: 1.5 + (1 - this.energy) * 3,
        sleep: (this.energy < 0.35 ? 4 : 0) + (night ? 3 : 0),
        trick: 0,
        explore: 0,
        chase: !quiet && this.host.cursor() && this.host.cursor().age < 1.5 ? 2.5 : 0,
      };
      const a = SW.weighted(w);
      if (a === 'wander') {
        const span = B.right - B.left;
        let x = g.x + rand(-0.35, 0.35) * span;
        if (chance(0.25) && this.host.platform === 'desktop') x = chance(0.5) ? B.left + 60 : B.right - 60;
        this.set('wander', 6, { x: clamp(x, B.left + 40, B.right - 40) });
      } else if (a === 'explore') this.set('explore', 8, { x: clamp(g.x + rand(-300, 300), B.left + 50, B.right - 50), sniffed: false });
      else if (a === 'trick') this.set('trick', 2.4, { kind: pick(['bounce', 'spin', 'dance', 'flip']), n: 0 });
      else if (a === 'sleep') {
        this.set('sleep', rand(25, 60));
        this.say('sleep');
      } else if (a === 'loaf') this.set('loaf', rand(5, 11));
      else if (a === 'chase') this.set('chase', rand(4, 8));
      else this.set('idle', rand(2, 5));
    }

    update(dt) {
      const g = this.goo;
      this.actT += dt;
      // gentle stat drift — never punishing, just nudging toward cozy defaults
      const sleeping = this.act === 'sleep';
      this.bump('energy', sleeping ? dt / 240 : -dt / (this.studying ? 3600 : 2400));
      this.d.stats.mood += ((0.62 - this.d.stats.mood) * dt) / 600;
      if (this.act === 'sleep' && this.energy >= 0.99 && this.actT > 20) {
        this.wakeUp();
        return;
      }
      if (g.held) {
        this.data.heldT = (this.data.heldT || 0) + dt;
        return;
      }
      // cursor / finger awareness
      const cur = this.host.cursor();
      if (cur && cur.age < 2 && !sleeping) {
        g.look = { x: cur.x, y: cur.y };
        const dx = cur.x - g.x,
          dy = cur.y - g.y,
          dist = Math.hypot(dx, dy);
        if (dist < g.r * 2.4 && cur.speed > 1400 && g.onGround && this.act !== 'study' && !this.data.dodged) {
          this.data.dodged = 1;
          g.setExpr('surprised', 0.6);
          g.hop(-Math.sign(dx || 1) * 160, -420);
          g.emit('mark', 1, { txt: '!', vx: 0, vy: -40 });
        }
      } else g.look = null;
      switch (this.act) {
        case 'idle':
          if (chance(dt * 0.15)) g.setExpr(pick(['neutral', 'happy', 'wink']), 1.2);
          break;
        case 'wander':
          if (g.walkTarget == null && this.actT > 0.3) this.set('idle', rand(1, 3));
          break;
        case 'explore':
          if (g.walkTarget == null && !this.data.sniffed) {
            this.data.sniffed = true;
            g.setExpr('surprised', 0.8);
            g.emit('mark', 1, { txt: '?', vx: 0, vy: -30 });
            const today = SW.dayKey(Date.now());
            if (this.findsToday.day !== today) this.findsToday = { day: today, n: 0 };
            this.data.found = this.findsToday.n < 3 && chance(0.35);
            this.dur = this.actT + 1.6;
          }
          if (this.data.sniffed && this.actT > this.dur - 0.4 && this.data.found && !this.data.done) {
            this.data.done = 1;
            this.findsToday.n++;
            const t = SW.Prog.findTrinket(this.d);
            g.setExpr('excited', 1.6);
            g.hop(0, -380);
            g.emit('spark', 6);
            this.sound('find');
            this.say('find', { thing: t[2].toLowerCase() }, 3500);
            this.reward('find');
            this.host.event && this.host.event('find', t);
          }
          break;
        case 'trick':
          this.doTrick(dt);
          break;
        case 'chase':
          if (cur && cur.age < 2) {
            if (Math.abs(cur.x - g.x) > 30) g.walkTo(cur.x, 220);
            if (cur.y < g.top && Math.abs(cur.x - g.x) < 60 && g.onGround && chance(dt * 2)) {
              g.hop(0, -560);
              g.setExpr('excited', 0.8);
            }
          } else this.set('idle', 1);
          break;
        case 'sleep':
          if (chance(dt * 0.6)) g.emit('zzz', 1, { x: g.x + g.r * 0.5, y: g.top, vx: 10, vy: -26, life: 2.4 });
          if (chance(dt * 0.08)) this.sound('snore');
          break;
        case 'study':
          if (chance(dt * 0.02)) g.setExpr(pick(['focus', 'happy']), 1.5);
          break;
        case 'eat':
          if (chance(dt * 6))
            g.emit('crumb', 1, { x: g.x + g.face * g.r * 0.2, y: g.y + g.r * 0.4, vy: -40, vx: rand(-60, 60), life: 0.6 });
          if (this.actT > 1.7) {
            g.prop = null;
            g.setExpr('happy', 1.4);
            this.set('idle', 1.5);
          }
          break;
        case 'celebrate':
          if (g.onGround && this.data.n < 3 && this.actT > this.data.n * 0.55) {
            this.data.n++;
            g.hop(0, -520);
            g.emit('confetti', 14, () => ({ vx: rand(-220, 220), vy: rand(-420, -200), life: 1.6 }));
          }
          break;
        case 'dizzy':
          break;
        case 'petted':
          if (chance(dt * 4)) g.emit('heart', 1);
          if (this.actT > this.dur) {
            g.setExpr('happy', 1);
            this.set('idle', 1.5);
          }
          break;
      }
      if (this.actT > this.dur && !['wander', 'explore', 'eat', 'petted'].includes(this.act)) this.choose();
      else if ((this.act === 'wander' || this.act === 'explore') && this.actT > this.dur + 4) this.choose();
      // spontaneous chatter, scaled by the user's interruption setting
      const chatty = this.d.settings.chatty;
      if (chatty > 0 && !this.d.settings.quiet && !this.studying && !sleeping) {
        this.talkT -= dt;
        if (this.talkT <= 0) {
          this.talkT = [0, 480, 200, 70][chatty] * rand(0.7, 1.3);
          this.say(this.host.platform === 'mobile' ? 'idleMobile' : 'idle', null, 3800);
        }
      }
      if (this.studying && this.act === 'study') {
        this.data.encT = (this.data.encT || 0) + dt;
        if (this.data.encT > 600 && chatty > 1) {
          this.data.encT = 0;
          this.say('focusMid');
        }
      }
    }
    doTrick(dt) {
      const g = this.goo,
        k = this.data.kind;
      if (k === 'bounce' && g.onGround && this.data.n < 3 && this.actT > this.data.n * 0.5) {
        this.data.n++;
        g.hop(0, -380 - this.data.n * 60);
        this.sound('hop');
      }
      if (k === 'spin' && !this.data.n) {
        this.data.n = 1;
        g.hop(0, -460);
        g.spin = 1;
        g.setExpr('happy', 1.2);
        this.sound('whoosh');
      }
      if (k === 'flip' && !this.data.n) {
        this.data.n = 1;
        g.hop(g.face * 80, -640);
        g.spin = 1;
        g.setExpr('excited', 1.4);
        this.sound('whoosh');
      }
      if (k === 'dance') {
        this.dur = 3.2;
        g.sqBase = Math.sin(this.actT * 10) * 0.12;
        g.leanV += Math.sin(this.actT * 5) * 30 * dt;
        g.setExpr('happy', 0.3);
        if (chance(dt * 3)) g.emit('note', 1, { vx: rand(-30, 30), vy: -60 });
      }
    }
    wakeUp(say = true) {
      if (this.act !== 'sleep') return;
      this.goo.baseExpr = 'neutral';
      this.goo.setExpr('sleepy', 1.2);
      this.set('idle', 2);
      if (say) this.say('woken');
    }
    onLand(v) {
      // no sound on landing: a thud every hop got old fast
      if (this.data.thrown && v > 900) {
        this.data.thrown = 0;
        this.goo.setExpr('dizzy', 1.8);
        this.set('dizzy', 1.8);
        if (chance(0.6)) this.say('dizzy');
        this.goo.emit('drop', 6, () => ({
          x: this.goo.x + rand(-20, 20),
          y: this.goo.ground - 6,
          vx: rand(-160, 160),
          vy: rand(-300, -120),
          life: 0.8,
        }));
      }
    }
    reward() {
      /* friendship levels were removed in v0.6 */
    }
    celebrate() {
      this.goo.setExpr('excited', 2);
      this.goo.pose('up', 2.4);
      this.goo.sparkleRing();
      this.set('celebrate', 2.2, { n: 0 });
      this.sound('yay');
    }
    /* ---------- inputs from the host ---------- */
    touched() {
      this.lastInput = Date.now();
      if (this.act === 'sleep') this.wakeUp();
    }
    poke() {
      this.touched();
      const g = this.goo;
      g.impulse(2.4);
      g.zing();
      g.setExpr(pick(['happy', 'surprised', 'wink']), 1);
      this.sound('boing');
      if (g.onGround && chance(0.5)) g.hop(0, -300);
      if (chance(0.35)) this.say('poke', null, 1800);
      this.bump('mood', 0.02);
      SW.Analytics.track('poke');
    }
    pet(amount) {
      this.touched();
      this.petAccum += amount;
      const g = this.goo;
      if (this.act !== 'petted' && this.act !== 'study') this.set('petted', 1.6);
      if (this.act === 'petted') this.dur = this.actT + 1.2;
      g.setExpr('petted', 0.8);
      g.sqV += 0.05;
      g.pose('hug', 0.9);
      if (this.petAccum > 600) {
        this.petAccum = 0;
        this.bump('mood', 0.04);
        this.reward('pet');
        if (chance(0.5)) this.sound('purr');
        if (chance(0.3)) this.say('petted', null, 2000);
        SW.Analytics.track('pet');
      }
    }
    grab() {
      this.touched();
      this.data.thrown = 0;
      this.goo.setExpr('surprised', 0.5);
      this.goo.walkTarget = null;
      this.sound('pop');
      SW.Analytics.track('pickup');
    }
    drop(vx, vy) {
      const sp = Math.hypot(vx, vy);
      if (sp > 900) {
        this.goo.setExpr('excited', 1.2);
        if (chance(0.5)) this.say('thrown', null, 1500);
        this.set('idle', 3, { thrown: 1 });
        SW.Analytics.track('throw');
      } else this.set('idle', 2);
    }
    feed(item) {
      this.touched();
      const g = this.goo;
      g.prop = { k: 'food', item, dur: 1.6 };
      g.propT = 0;
      g.pose('hold', 1.7);
      g.setExpr('eat', 1.7);
      this.set('eat', 2);
      this.sound('munch');
      this.bump('mood', 0.05);
      this.bump('energy', 0.08);
      this.reward('feed');
      this.say('fed', { food: SW.FOODS[item] || 'snack' }, 2200);
      SW.Analytics.track('feed', { item });
    }
    play() {
      this.touched();
      this.goo.setExpr('excited', 1);
      this.bump('mood', 0.04);
      this.reward('play');
      SW.Analytics.track('play');
    }
    trick(kind) {
      this.touched();
      if (this.act === 'sleep') this.wakeUp(false);
      this.set('trick', 2.4, { kind: kind || pick(['bounce', 'spin', 'dance', 'flip']), n: 0 });
    }
    sleepNow() {
      this.set('sleep', rand(40, 80));
      this.say('sleep');
    }
    focusStart(min) {
      this.studying = true;
      if (this.act === 'sleep') this.wakeUp(false);
      this.set('study', 9999);
      this.say('focusStart', { min }, 3500, true);
      SW.Analytics.track('focus_start', { min });
    }
    focusEnd(done, min, silent) {
      this.studying = false;
      const g = this.goo;
      g.desk = false;
      g.prop = null;
      g.baseExpr = 'neutral';
      g.pose('rest', 0.01);
      if (done) {
        this.celebrate();
        if (!silent) this.say('focusDone', { min }, 4500, true);
        this.reward('focus', min + SW.Prog.XP.focusBonus);
        const extra = SW.Prog.focusMilestones(this.d);
        if (extra.length) setTimeout(() => this.host.say('New unlock: ' + extra.map((e) => e[2]).join(', ') + '!', 4000), 4800);
        SW.Analytics.track('focus_complete', { min });
      } else {
        this.set('idle', 2);
        SW.Analytics.track('focus_stop');
      }
    }
    breakEnd() {
      this.say('breakEnd', null, 4000, true);
      this.sound('chime');
    }
    taskDone() {
      this.goo.setExpr('happy', 1.5);
      this.goo.emit('confetti', 10, () => ({ vx: rand(-160, 160), vy: rand(-380, -180), life: 1.4 }));
      this.sound('yay');
      this.say('taskDone', null, 2200);
      this.reward('task');
      SW.Analytics.track('task_done');
    }
    remind(task) {
      if (this.act === 'sleep') this.wakeUp(false);
      this.goo.setExpr('surprised', 1);
      this.goo.pose('wave', 3, -1);
      this.goo.zing();
      this.goo.hop(0, -420);
      this.goo.emit('mark', 1, { txt: '!', vx: 0, vy: -40 });
      this.sound('chime');
      this.say('remind', { task: task.text }, 9000, true);
    }
    wakeRoutine() {
      if (this.act === 'sleep') this.wakeUp(false);
      this.sound('wake');
      this.goo.setExpr('excited', 2);
      this.set('trick', 2.4, { kind: 'bounce', n: 0 });
      this.say('wake', { time: SW.fmtTime(Date.now()) }, 8000, true);
    }
    bedRoutine() {
      this.goo.setExpr('sleepy', 4);
      this.say('bed', null, 7000, true);
    }
    greet(awayMs) {
      const p = SW.partOfDay();
      const today = SW.dayKey(Date.now());
      const d = this.d;
      if (d.lastGreet !== today && p === 'morning') {
        d.lastGreet = today;
        this.say('morning', null, 4500, true);
      } else if (awayMs > 6 * 36e5) this.say('back', null, 4000, true);
      else this.say(chance(0.5) ? p : 'hello', null, 3500, true);
      this.goo.setExpr('happy', 2);
      this.goo.pose('wave', 2.4, 1);
      this.reward('greet');
    }
    chat(key) {
      this.touched();
      if (key === 'howareyou') {
        const m = this.mood,
          e = this.energy;
        this.host.say(
          e < 0.3
            ? 'A little sleepy, but happy you’re here!'
            : m > 0.75
              ? 'Super wobbly-happy today!'
              : 'Pretty good! Even better with a snack.',
          3500,
        );
        this.goo.setExpr('happy', 1.5);
        return;
      }
      if (key === 'dance') {
        this.trick('dance');
        return;
      }
      if (key === 'trick') {
        this.trick();
        return;
      }
      if (key === 'sleep') {
        this.sleepNow();
        return;
      }
      if (key === 'wake') {
        if (this.act === 'sleep') this.wakeUp();
        else this.say('hello');
        return;
      }
      if (key === 'feed') {
        this.say('feedAsk', null, 3000, true);
        return;
      }
      if (key === 'love') {
        this.goo.setExpr('love', 2);
        this.goo.emit('heart', 5);
      }
      if (key === 'comfort') {
        this.goo.setExpr('love', 3);
        this.goo.emit('heart', 3);
      }
      if (key === 'hello') {
        this.goo.setExpr('happy', 1.5);
        this.goo.pose('wave', 2.2, 1);
        this.goo.hop(0, -300);
      }
      this.say(key, null, key === 'help' ? 8000 : 4200, true);
    }
  }
  SW.Brain = Brain;
  SW.LINES = LINES;
})(window.SW);

/* Friendship level, unlocks and collectibles. Rewards come from spending time together — no streaks, no penalties. */
(function (SW) {
  const CATALOG = {
    hat: {
      bow: ['Pink bow', 1],
      leaf: ['Sprout', 2],
      party: ['Party hat', 3],
      beanie: ['Beanie', 4],
      headphones: ['Study headphones', 'focus1'],
      chef: ['Chef hat', 6],
      crown: ['Crown', 8],
    },
    face: { glasses: ['Round glasses', 1], shades: ['Cool shades', 4] },
    neck: { scarf: ['Cozy scarf', 3], bowtie: ['Bow tie', 5] },
    tint: {
      classic: ['Classic purple', 1],
      ocean: ['Ocean blue', 1],
      berry: ['Berry', 2],
      mint: ['Mint', 4],
      sunset: ['Sunset', 6],
      midnight: ['Midnight', 'focus5'],
    },
    wall: { lavender: ['Lavender', 1], mint: ['Mint', 2], peach: ['Peach', 3], night: ['Starry night', 5] },
    rug: { round: ['Round rug', 1], stripe: ['Striped rug', 3], cloud: ['Cloud rug', 5] },
    plant: { fern: ['Fern', 1], cactus: ['Cactus', 2], shroom: ['Glow shrooms', 4] },
    poster: { stars: ['Star poster', 1], ratlab: ['Rat Lab poster', 3], wave: ['Wave poster', 6] },
  };
  const TRINKETS = [
    ['button', 'button', 'Shiny button'],
    ['sock', 'sock', 'Lost sock'],
    ['gear', 'gear', 'Tiny gear'],
    ['star', 'star', 'Star sticker'],
    ['marble', 'marble', 'Marble'],
    ['feather', 'feather', 'Feather'],
    ['pebble', 'pebble', 'Smooth pebble'],
    ['clip', 'clip', 'Paperclip'],
    ['worm', 'worm', 'Gummy worm'],
    ['pencil', 'pencil', 'Pencil stub'],
    ['duck', 'duck', 'Rubber duck'],
    ['key', 'key', 'Mystery key'],
    ['shell', 'shell', 'Seashell'],
    ['leaf', 'leaf', 'Red leaf'],
    ['dice', 'dice', 'Lucky die'],
    ['coin', 'coin', 'Old coin'],
  ];
  const LEVEL_NAMES = [
    '',
    'New friends',
    'Pals',
    'Buddies',
    'Good buddies',
    'Close buddies',
    'Best buddies',
    'Inseparable',
    'Gloo-mates',
    'Legendary duo',
    'Soul jellies',
  ];
  const need = (n) => Math.round(50 * Math.pow(n - 1, 1.5));
  const XP = { pet: 2, feed: 5, play: 4, task: 8, find: 6, focusMin: 1, focusBonus: 10, greet: 3 };

  const Prog = {
    CATALOG,
    TRINKETS,
    LEVEL_NAMES,
    need,
    XP,
    petBudget: { hour: -1, n: 0 },
    levelInfo(d) {
      const L = d.stats.level;
      return {
        level: L,
        name: LEVEL_NAMES[Math.min(L, 10)] || 'Legendary',
        cur: d.stats.xp - need(L),
        span: need(L + 1) - need(L),
        max: L >= 10,
      };
    },
    // returns list of newly unlocked [slot,id,label]
    gain(d, kind, amount) {
      let xp = amount != null ? amount : XP[kind] || 0;
      if (kind === 'pet') {
        const h = Math.floor(Date.now() / 36e5);
        if (this.petBudget.hour !== h) this.petBudget = { hour: h, n: 0 };
        if (this.petBudget.n >= 40) xp = 0;
        this.petBudget.n += xp;
      }
      d.stats.xp += xp;
      d.stats.bond = (d.stats.bond || 0) + xp;
      const fresh = [];
      while (d.stats.level < 10 && d.stats.xp >= need(d.stats.level + 1)) {
        d.stats.level++;
        fresh.push(...this.unlockFor(d, (lv) => lv === d.stats.level));
        fresh.levelUp = d.stats.level;
      }
      return fresh;
    },
    unlockFor(d, test) {
      const out = [];
      for (const slot in CATALOG)
        for (const id in CATALOG[slot]) {
          const [label, req] = CATALOG[slot][id];
          if (test(req) && !d.unlocked[slot].includes(id)) {
            d.unlocked[slot].push(id);
            out.push([slot, id, label]);
          }
        }
      return out;
    },
    focusMilestones(d) {
      const n = d.focus.history.filter((h) => h.done).length;
      const out = [];
      if (n >= 1) out.push(...this.unlockFor(d, (r) => r === 'focus1'));
      if (n >= 5) out.push(...this.unlockFor(d, (r) => r === 'focus5'));
      return out;
    },
    findTrinket(d) {
      const have = new Set(d.collection.map((c) => c.id));
      const left = TRINKETS.filter((t) => !have.has(t[0]));
      const t = left.length ? SW.pick(left) : SW.pick(TRINKETS);
      if (!have.has(t[0])) d.collection.push({ id: t[0], found: Date.now() });
      return t;
    },
    trinket(id) {
      return TRINKETS.find((t) => t[0] === id);
    },
  };
  SW.Prog = Prog;
})(window.SW);

/* Which apps and sites count as distractions during focus.
   Built-in groups (social, video and streaming, games) can each be switched off; the user's own list adds to them.
   Matching is careful on purpose: a site matches by its real domain, an app by its exact name, and a window title only
   when the site's name is a whole piece of the title ("Home - YouTube", "Home / X"), so a doc called
   "Netflix case study" is not treated as Netflix. */
(function (root) {
  const GROUPS = {
    social: {
      label: 'Social media',
      sites: [
        { name: 'Instagram', domains: ['instagram.com'], apps: ['instagram'], titles: ['instagram', 'instagram photos and videos'] },
        { name: 'TikTok', domains: ['tiktok.com'], apps: ['tiktok'], titles: ['tiktok', 'tiktok - make your day'] },
        { name: 'X', domains: ['x.com', 'twitter.com'], apps: ['x', 'twitter'], titles: ['x', 'twitter'] },
        {
          name: 'Facebook',
          domains: ['facebook.com', 'fb.com', 'messenger.com'],
          apps: ['facebook', 'messenger'],
          titles: ['facebook', 'messenger'],
        },
        { name: 'Reddit', domains: ['reddit.com', 'redd.it'], apps: ['reddit'], titles: ['reddit', 'reddit - dive into anything'] },
        { name: 'Snapchat', domains: ['snapchat.com'], apps: ['snapchat'], titles: ['snapchat'] },
        { name: 'Threads', domains: ['threads.net', 'threads.com'], apps: ['threads'], titles: ['threads'] },
        { name: 'Pinterest', domains: ['pinterest.com'], apps: ['pinterest'], titles: ['pinterest'] },
        { name: 'Tumblr', domains: ['tumblr.com'], apps: ['tumblr'], titles: ['tumblr'] },
        { name: 'Bluesky', domains: ['bsky.app'], apps: ['bluesky'], titles: ['bluesky'] },
      ],
    },
    video: {
      label: 'Video and streaming',
      sites: [
        { name: 'YouTube', domains: ['youtube.com', 'youtu.be'], apps: ['youtube'], titles: ['youtube'] },
        { name: 'Netflix', domains: ['netflix.com'], apps: ['netflix'], titles: ['netflix'] },
        { name: 'Twitch', domains: ['twitch.tv'], apps: ['twitch'], titles: ['twitch'] },
        { name: 'Kick', domains: ['kick.com'], apps: [], titles: [] },
        { name: 'Hulu', domains: ['hulu.com'], apps: ['hulu'], titles: ['hulu'] },
        { name: 'Disney+', domains: ['disneyplus.com'], apps: ['disney+', 'disney plus'], titles: ['disney+'] },
        {
          name: 'Prime Video',
          domains: ['primevideo.com'],
          paths: ['amazon.com/gp/video'],
          apps: ['prime video', 'amazon prime video'],
          titles: ['prime video'],
        },
        { name: 'Max', domains: ['max.com', 'hbomax.com'], apps: ['max', 'hbo max'], titles: ['hbo max'] },
        { name: 'Peacock', domains: ['peacocktv.com'], apps: ['peacock'], titles: ['peacock'] },
        { name: 'Paramount+', domains: ['paramountplus.com'], apps: ['paramount+'], titles: ['paramount+', 'paramount plus'] },
        { name: 'Apple TV', domains: [], paths: ['tv.apple.com'], apps: ['tv', 'apple tv'], titles: ['apple tv+', 'apple tv'] },
        { name: 'Crunchyroll', domains: ['crunchyroll.com'], apps: ['crunchyroll'], titles: ['crunchyroll'] },
        { name: 'Tubi', domains: ['tubitv.com', 'tubi.tv'], apps: ['tubi'], titles: ['tubi'] },
        { name: 'Pluto TV', domains: ['pluto.tv'], apps: ['pluto tv'], titles: ['pluto tv'] },
        { name: 'Plex', domains: ['plex.tv'], apps: ['plex'], titles: [] },
      ],
    },
    games: {
      label: 'Games',
      sites: [
        { name: 'Steam', domains: ['steampowered.com', 'steamcommunity.com'], apps: ['steam', 'steamwebhelper'], titles: [] },
        { name: 'Roblox', domains: ['roblox.com'], apps: ['roblox', 'robloxplayer', 'roblox player'], titles: ['roblox'] },
        { name: 'Minecraft', domains: [], apps: ['minecraft', 'minecraft launcher'], titles: [] },
        { name: 'Epic Games', domains: ['epicgames.com'], apps: ['epic games launcher'], titles: [] },
        { name: 'Chess.com', domains: ['chess.com'], apps: [], titles: [] },
      ],
    },
  };
  // the list older versions saved by default; treated as "nothing extra"
  const OLD_DEFAULT =
    'youtube, netflix, tiktok, instagram, reddit, twitter, x.com, facebook, twitch, hulu, disneyplus, primevideo, steam, roblox, minecraft';
  const BROWSER_TAIL =
    /\s[-–—]\s(google chrome|chrome|chromium|microsoft edge|edge|brave|arc|opera|vivaldi|mozilla firefox|firefox|safari|personal|work)(\s.*)?$/i;

  function hostOf(url) {
    const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(String(url || '').trim());
    return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
  }
  const domainHit = (host, d) => host === d || host.endsWith('.' + d);
  // "(3) Home / X - Google Chrome" -> ['home', 'x']
  function titleParts(title) {
    const t = String(title || '')
      .replace(BROWSER_TAIL, '')
      .replace(/^\(\d+\+?\)\s*/, '')
      .toLowerCase();
    const parts = t
      .split(/\s+[-–—|•·/]\s+|\s*:\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return parts;
  }
  function custom(list) {
    const s = String(list || '').trim();
    if (!s || s.toLowerCase() === OLD_DEFAULT) return [];
    return s
      .toLowerCase()
      .split(/[,\n]/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 60);
  }
  /* w: { app, title, url }. opts: { groups: { social, video, games } (default all on), extra: 'user list' }.
     Returns the site's display name, or '' when the window looks like work. */
  function match(w, opts) {
    opts = opts || {};
    const on = Object.assign({ social: true, video: true, games: true }, opts.groups || {});
    const app = String((w && w.app) || '')
        .trim()
        .toLowerCase(),
      url = String((w && w.url) || '').toLowerCase(),
      host = hostOf(url);
    const parts = url ? [] : titleParts(w && w.title); // when we have the real address, trust it over the title
    const path = host + url.replace(/^[a-z]+:\/\/[^/]+/, '');
    for (const g of Object.keys(GROUPS)) {
      if (!on[g]) continue;
      for (const s of GROUPS[g].sites) {
        if (host && s.domains.some((d) => domainHit(host, d))) return s.name;
        if (host && (s.paths || []).some((p) => path.startsWith(p))) return s.name;
        if (app && s.apps.includes(app)) return s.name;
        if (parts.length && s.titles.some((t) => parts.includes(t) || (t.length >= 5 && parts.some((p) => p.endsWith(' on ' + t)))))
          return s.name;
      }
    }
    for (const k of custom(opts.extra)) {
      if (k.includes('.')) {
        const d = k
          .replace(/^https?:\/\//, '')
          .replace(/^www\./, '')
          .replace(/\/.*$/, '');
        if (host && domainHit(host, d)) return d;
        continue;
      }
      const re = new RegExp('(^|[^a-z0-9])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])');
      if (app === k || re.test(host) || (!url && parts.some((p) => re.test(p)))) return k[0].toUpperCase() + k.slice(1);
    }
    return '';
  }
  /* How much of window r you can actually see, given the windows in front of it (0..1).
     Sampled on a grid, which is plenty for deciding "is this video visible?". */
  function exposed(r, front) {
    if (!r || r.w <= 0 || r.h <= 0) return 0;
    const N = 12,
      M = 8;
    let seen = 0;
    for (let i = 0; i < N; i++)
      for (let j = 0; j < M; j++) {
        const x = r.x + ((i + 0.5) / N) * r.w,
          y = r.y + ((j + 0.5) / M) * r.h;
        if (!front.some((f) => f && x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h)) seen++;
      }
    return seen / (N * M);
  }
  /* Split screen and second windows: the window in front is work, but a distraction is still on screen next to it.
     front: the window in front { app, title, url, bounds }. others: other visible windows { app, title, url, bounds },
     front-to-back when zOrdered, otherwise in no particular order (then only the front window counts as covering).
     screen: { w, h } of the area Gloo covers. Returns { name, bounds } for the most visible distraction, or null. */
  function background(front, others, opts, screen) {
    const z = !!(opts && opts.zOrdered),
      fb = front && front.bounds,
      list = (others || []).filter((o) => o && o.bounds);
    let best = null;
    list.forEach((o, i) => {
      const b = o.bounds;
      if (b.w < 240 || b.h < 160) return; // tiny windows and toolbars
      const clip = screen
        ? {
            x: Math.max(0, b.x),
            y: Math.max(0, b.y),
            w: Math.min(screen.w, b.x + b.w) - Math.max(0, b.x),
            h: Math.min(screen.h, b.y + b.h) - Math.max(0, b.y),
          }
        : b;
      if (clip.w < 200 || clip.h < 140) return; // mostly off screen
      const name = match(o, opts);
      if (!name) return;
      // windows that may be on top of it: with a known order, the ones before it; without one, play safe and count all the others
      const covers = (z ? list.slice(0, i) : list.filter((x, k) => k !== i)).map((x) => x.bounds);
      if (fb) covers.push(fb);
      const vis = exposed(clip, covers);
      if (vis >= 0.35 && (!best || vis > best.vis)) best = { name, bounds: clip, vis };
    });
    return best ? { name: best.name, bounds: best.bounds } : null;
  }

  const api = { GROUPS, OLD_DEFAULT, match, hostOf, titleParts, exposed, background };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.SW = root.SW || {};
    root.SW.Distract = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

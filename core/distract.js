/* Which apps and sites count as distractions during focus.
   Built-in groups (social, video and streaming, games, messaging) can each be switched off; the user's own list adds to them.
   Music apps and sites are allowed by default.
   Matching is careful on purpose: a site matches by its real domain, an app by its exact name, and a window title only
   when the site's name is a whole piece of the title ("Home - YouTube", "Home / X"), so a doc called
   "Netflix case study" is not treated as Netflix. */
(function (root) {
  // s(name, domains, apps, titles, bundles, paths): one site or app. Apps match by exact name or macOS bundle ID.
  const S = (name, domains, apps, titles, bundles, paths) => ({
    name,
    domains: domains || [],
    apps: apps || [],
    titles: titles || [],
    bundles: bundles || [],
    paths: paths || [],
  });
  const GROUPS = {
    social: {
      label: 'Social media',
      sites: [
        S('Instagram', ['instagram.com'], ['instagram'], ['instagram', 'instagram photos and videos'], ['com.burbn.instagram']),
        S('TikTok', ['tiktok.com'], ['tiktok'], ['tiktok', 'tiktok - make your day'], ['com.zhiliaoapp.musically']),
        S(
          'X',
          ['x.com', 'twitter.com', 't.co'],
          ['x', 'twitter', '𝕏'],
          ['x', 'twitter'],
          ['com.atebits.tweetie2', 'com.twitter.twitter-mac', 'maccatalyst.com.atebits.tweetie2'],
        ),
        S('Facebook', ['facebook.com', 'fb.com', 'fb.watch'], ['facebook'], ['facebook'], ['com.facebook.facebook']),
        S('Reddit', ['reddit.com', 'redd.it'], ['reddit'], ['reddit', 'reddit - dive into anything'], ['com.reddit.reddit']),
        S('Snapchat', ['snapchat.com'], ['snapchat'], ['snapchat'], ['com.toyopagroup.picaboo']),
        S('Threads', ['threads.net', 'threads.com'], ['threads'], ['threads'], ['com.burbn.barcelona']),
        S('Pinterest', ['pinterest.com', 'pin.it'], ['pinterest'], ['pinterest'], ['pinterest']),
        S('Tumblr', ['tumblr.com'], ['tumblr'], ['tumblr']),
        S('Bluesky', ['bsky.app'], ['bluesky'], ['bluesky'], ['xyz.blueskyweb.app']),
        S('LinkedIn feed', [], [], [], [], ['linkedin.com/feed']),
        S('9GAG', ['9gag.com'], [], ['9gag']),
        S('Imgur', ['imgur.com'], [], []),
        S('BeReal', ['bereal.com'], ['bereal'], []),
        S('Quora', ['quora.com'], [], []),
      ],
    },
    video: {
      label: 'Video and streaming',
      sites: [
        // YouTube Music is music, so it's allowed (see MUSIC below); everything else on YouTube is video
        S('YouTube', ['youtube.com', 'youtu.be', 'youtube-nocookie.com'], ['youtube'], ['youtube'], ['com.google.ios.youtube']),
        S('Netflix', ['netflix.com'], ['netflix'], ['netflix'], ['com.netflix.netflix']),
        S('Twitch', ['twitch.tv'], ['twitch'], ['twitch'], ['tv.twitch']),
        S('Kick', ['kick.com'], ['kick'], ['kick']),
        S('Hulu', ['hulu.com'], ['hulu'], ['hulu'], ['com.hulu.plus']),
        S('Disney+', ['disneyplus.com'], ['disney+', 'disney plus'], ['disney+'], ['com.disney.disneyplus']),
        S(
          'Prime Video',
          ['primevideo.com'],
          ['prime video', 'amazon prime video'],
          ['prime video'],
          ['com.amazon.aiv.aivapp'],
          ['amazon.com/gp/video', 'amazon.com/prime-video'],
        ),
        S('Max', ['max.com', 'hbomax.com', 'hbo.com'], ['max', 'hbo max'], ['hbo max'], ['com.wbd.stream', 'com.hbo.hbonow']),
        S('Peacock', ['peacocktv.com'], ['peacock'], ['peacock'], ['com.peacocktv.peacock']),
        S('Paramount+', ['paramountplus.com'], ['paramount+'], ['paramount+', 'paramount plus'], ['com.cbsvideo.app']),
        S('Apple TV', [], ['tv', 'apple tv'], ['apple tv+', 'apple tv'], ['com.apple.tv'], ['tv.apple.com']),
        S('Crunchyroll', ['crunchyroll.com'], ['crunchyroll'], ['crunchyroll'], ['com.crunchyroll.iphone']),
        S('Tubi', ['tubitv.com', 'tubi.tv'], ['tubi'], ['tubi']),
        S('Pluto TV', ['pluto.tv'], ['pluto tv'], ['pluto tv']),
        S('Plex', ['plex.tv'], ['plex'], [], ['tv.plex.desktop']),
        S('YouTube TV', [], [], ['youtube tv'], [], ['tv.youtube.com']),
        S('Sling TV', ['sling.com'], ['sling'], ['sling tv']),
        S('Fubo', ['fubo.tv'], ['fubo'], ['fubo']),
        S('ESPN', ['espn.com', 'espnplus.com'], ['espn'], ['espn']),
        S('DAZN', ['dazn.com'], ['dazn'], ['dazn']),
        S('Discovery+', ['discoveryplus.com'], ['discovery+'], ['discovery+']),
        S('Vimeo', [], [], [], [], ['vimeo.com/watch']),
        S('Dailymotion', ['dailymotion.com'], [], ['dailymotion']),
        S('Rumble', ['rumble.com'], [], ['rumble']),
        S('Bilibili', ['bilibili.com', 'bilibili.tv'], [], ['bilibili']),
        S('Funimation', ['funimation.com'], [], ['funimation']),
        S('VLC / movie player', [], ['vlc', 'iina', 'infuse'], [], ['org.videolan.vlc', 'com.colliderli.iina', 'com.firecore.infuse']),
      ],
    },
    games: {
      label: 'Games',
      sites: [
        S(
          'Steam',
          ['steampowered.com', 'steamcommunity.com'],
          ['steam', 'steamwebhelper', 'steam helper'],
          [],
          ['com.valvesoftware.steam'],
        ),
        S(
          'Roblox',
          ['roblox.com'],
          ['roblox', 'robloxplayer', 'roblox player', 'robloxplayerbeta'],
          ['roblox'],
          ['com.roblox.roblox', 'com.roblox.robloxplayer'],
        ),
        S('Minecraft', [], ['minecraft', 'minecraft launcher'], ['minecraft'], ['com.mojang.minecraftlauncher']),
        S(
          'Epic Games',
          ['epicgames.com', 'fortnite.com'],
          ['epic games launcher', 'epicgameslauncher', 'fortnite', 'fortniteclient-win64-shipping'],
          ['fortnite'],
          ['com.epicgames.epicgameslauncher'],
        ),
        S(
          'Riot Games',
          [],
          ['riot client', 'riotclientservices', 'league of legends', 'leagueclient', 'valorant', 'valorant-win64-shipping'],
          ['league of legends', 'valorant'],
          ['com.riotgames.riotgames.riotclient', 'com.riotgames.leagueoflegends'],
        ),
        S('Battle.net', ['battle.net'], ['battle.net', 'overwatch'], [], ['net.battle.app']),
        S('Xbox / Game Pass', ['xbox.com'], ['xbox', 'xboxpcapp'], []),
        S('GeForce NOW', ['play.geforcenow.com'], ['geforcenow', 'geforce now'], ['geforce now']),
        S('Chess', ['chess.com', 'lichess.org'], ['chess'], [], ['com.apple.chess']),
        S(
          'Browser games',
          [
            'poki.com',
            'crazygames.com',
            'coolmathgames.com',
            'miniclip.com',
            'agar.io',
            'slither.io',
            'krunker.io',
            'itch.io',
            'armorgames.com',
            'kongregate.com',
            'y8.com',
            'friv.com',
            'shellshock.io',
            'geoguessr.com',
            'neal.fun',
          ],
          [],
          [],
        ),
        S(
          'Clash / mobile games',
          [],
          ['clash royale', 'clash of clans', 'brawl stars', 'genshin impact'],
          [],
          ['com.supercell.scroll', 'com.supercell.magic', 'com.supercell.laser'],
        ),
      ],
    },
    chat: {
      label: 'Messaging',
      sites: [
        S('Discord', ['discord.com', 'discordapp.com', 'discord.gg'], ['discord'], ['discord'], ['com.hnc.discord']),
        S('WhatsApp', ['web.whatsapp.com'], ['whatsapp'], ['whatsapp'], ['net.whatsapp.whatsapp', 'desktop.whatsapp']),
        S('Telegram', ['web.telegram.org'], ['telegram'], ['telegram'], ['ru.keepcoder.telegram', 'org.telegram.desktop']),
        S('Messenger', ['messenger.com'], ['messenger'], ['messenger'], ['com.facebook.archon']),
        S('iMessage', [], ['messages'], [], ['com.apple.mobilesms']),
        S('GroupMe', ['web.groupme.com'], ['groupme'], ['groupme']),
      ],
    },
  };
  /* Music is allowed by default (it helps a lot of people focus). These win over the lists above,
     so music.youtube.com is fine while youtube.com is not. Turn off with { allowMusic: false }. */
  const MUSIC = [
    S('Spotify', ['spotify.com'], ['spotify'], ['spotify'], ['com.spotify.client']),
    S('Apple Music', [], ['music', 'itunes'], ['apple music'], ['com.apple.music', 'com.apple.itunes'], ['music.apple.com']),
    S('YouTube Music', [], ['youtube music'], ['youtube music'], ['com.google.ios.youtubemusic'], ['music.youtube.com']),
    S('SoundCloud', ['soundcloud.com'], ['soundcloud'], ['soundcloud']),
    S('Pandora', ['pandora.com'], ['pandora'], ['pandora']),
    S('Tidal', ['tidal.com'], ['tidal'], ['tidal'], ['com.tidal.desktop']),
    S('Deezer', ['deezer.com'], ['deezer'], ['deezer']),
    S('Amazon Music', [], ['amazon music'], ['amazon music'], ['com.amazon.music'], ['music.amazon.com']),
    S(
      'Brain.fm / focus music',
      ['brain.fm', 'focusatwill.com', 'endel.io', 'noisli.com', 'mynoise.net', 'lofi.cafe'],
      ['brain.fm', 'endel'],
      [],
    ),
    S('Podcasts', [], ['podcasts'], [], ['com.apple.podcasts']),
  ];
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
  // does window context c match site s?
  function hit(s, c) {
    if (c.host && s.domains.some((d) => domainHit(c.host, d))) return true;
    if (c.host && s.paths.some((p) => c.path.startsWith(p))) return true;
    if (c.app && s.apps.includes(c.app)) return true;
    if (c.bid && s.bundles.some((b) => c.bid === b || c.bid.startsWith(b + '.'))) return true;
    if (c.parts.length && s.titles.some((t) => c.parts.includes(t) || (t.length >= 5 && c.parts.some((p) => p.endsWith(' on ' + t)))))
      return true;
    return false;
  }
  /* w: { app, title, url, bid }. bid is the macOS bundle ID (or the program's path on Windows).
     opts: { groups: { social, video, games, chat } (all on by default), allowMusic (default true), extra: 'user list' }.
     Returns the site's display name, or '' when the window looks like work (or music). */
  function match(w, opts) {
    opts = opts || {};
    const on = Object.assign({ social: true, video: true, games: true, chat: true }, opts.groups || {});
    const app = String((w && w.app) || '')
        .trim()
        .toLowerCase()
        .replace(/\.exe$/, ''),
      url = String((w && w.url) || '').toLowerCase(),
      host = hostOf(url),
      rawBid = String((w && w.bid) || '').toLowerCase(),
      // on Windows the "bundle" is the program's path: use its file name as another app name
      exe = /[\\/]/.test(rawBid)
        ? rawBid
            .split(/[\\/]/)
            .pop()
            .replace(/\.exe$/, '')
        : '';
    const parts = url ? [] : titleParts(w && w.title); // when we have the real address, trust it over the title
    const c = { app, host, path: host + url.replace(/^[a-z]+:\/\/[^/]+/, ''), bid: exe ? '' : rawBid, parts };
    const cExe = exe ? Object.assign({}, c, { app: exe }) : null;
    const hits = (site) => hit(site, c) || (cExe && hit(site, cExe));
    if (opts.allowMusic !== false && MUSIC.some(hits)) return '';
    for (const g of Object.keys(GROUPS)) {
      if (!on[g]) continue;
      for (const site of GROUPS[g].sites) if (hits(site)) return site.name;
    }
    for (const r of customRules(opts.extra)) {
      if (r.d !== undefined) {
        if (host && domainHit(host, r.d)) return r.d;
        continue;
      }
      const k = r.k,
        re = r.re;
      if (app === k || re.test(host) || (!url && parts.some((p) => re.test(p)))) return k[0].toUpperCase() + k.slice(1);
    }
    return '';
  }
  /* The user's own list, parsed once: match() runs on every look at the window in front (about once a second during
     a session) and for every other visible window, so the list isn't split and turned into regexes each time. */
  let rulesFor = null,
    rules = [];
  function customRules(list) {
    if (list === rulesFor) return rules;
    rulesFor = list;
    rules = custom(list).map((k) =>
      k.includes('.')
        ? {
            k,
            d: k
              .replace(/^https?:\/\//, '')
              .replace(/^www\./, '')
              .replace(/\/.*$/, ''),
          }
        : { k, re: new RegExp('(^|[^a-z0-9])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])') },
    );
    return rules;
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
      if (vis >= 0.35 && (!best || vis > best.vis)) best = { name, bounds: clip, vis, app: o.app || '', url: o.url || '' };
    });
    return best ? { name: best.name, bounds: best.bounds, app: best.app, url: best.url } : null;
  }

  const api = { GROUPS, MUSIC, OLD_DEFAULT, match, hostOf, titleParts, exposed, background };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.SW = root.SW || {};
    root.SW.Distract = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* Checks which windows count as distractions. Usage: node tools/test-distract.js */
const { match } = require('../core/distract.js');
const W = (app, title, url = '') => ({ app, title, url });
const cases = [
  // browsers with a real address (macOS Chrome, Safari, Arc, Edge, Brave)
  [W('Google Chrome', 'Home - YouTube', 'https://www.youtube.com/'), 'YouTube'],
  [W('Google Chrome', 'lofi', 'https://m.youtube.com/watch?v=1'), 'YouTube'],
  [W('Arc', 'Instagram', 'https://www.instagram.com/reels/'), 'Instagram'],
  [W('Safari', 'TikTok - Make Your Day', 'https://www.tiktok.com/foryou'), 'TikTok'],
  [W('Google Chrome', 'Home / X', 'https://x.com/home'), 'X'],
  [W('Google Chrome', 'Twitter', 'https://twitter.com/someone'), 'X'],
  [W('Microsoft Edge', 'Netflix', 'https://www.netflix.com/browse'), 'Netflix'],
  [W('Brave Browser', 'Twitch', 'https://www.twitch.tv/directory'), 'Twitch'],
  [W('Google Chrome', 'Hulu | Home', 'https://www.hulu.com/hub/home'), 'Hulu'],
  [W('Google Chrome', 'Disney+', 'https://www.disneyplus.com/home'), 'Disney+'],
  [W('Google Chrome', 'Prime Video', 'https://www.amazon.com/gp/video/storefront'), 'Prime Video'],
  [W('Google Chrome', 'Max', 'https://play.max.com/'), 'Max'],
  [W('Google Chrome', 'Peacock', 'https://www.peacocktv.com/watch/home'), 'Peacock'],
  [W('Google Chrome', 'Paramount+', 'https://www.paramountplus.com/home/'), 'Paramount+'],
  [W('Safari', 'Apple TV+', 'https://tv.apple.com/us'), 'Apple TV'],
  [W('Google Chrome', 'Crunchyroll', 'https://www.crunchyroll.com/'), 'Crunchyroll'],
  [W('Google Chrome', 'Kick', 'https://kick.com/'), 'Kick'],
  [W('Google Chrome', 'Reddit', 'https://old.reddit.com/r/all'), 'Reddit'],
  [W('Google Chrome', 'Facebook', 'https://www.facebook.com/'), 'Facebook'],
  [W('Google Chrome', 'Threads', 'https://www.threads.net/'), 'Threads'],
  // no address (Firefox, Windows): title only, and only when the site's name is a whole piece of it
  [W('Google Chrome', '(3) Home / X - Google Chrome'), 'X'],
  [W('firefox', 'Taylor (@taylor) • Instagram photos and videos — Mozilla Firefox'), 'Instagram'],
  [W('chrome', 'lofi hip hop radio - YouTube - Google Chrome'), 'YouTube'],
  [W('msedge', 'Netflix - Microsoft Edge'), 'Netflix'],
  [W('chrome', 'TikTok - Make Your Day - Google Chrome'), 'TikTok'],
  [W('Firefox', 'Prime Video: The Show — Mozilla Firefox'), 'Prime Video'],
  [W('Firefox', 'r/AskReddit on Reddit — Mozilla Firefox'), 'Reddit'],
  [W('Firefox', 'Someone on X: "hello" / X — Mozilla Firefox'), 'X'],
  // native apps
  [W('Netflix', 'Netflix'), 'Netflix'],
  [W('TikTok', ''), 'TikTok'],
  [W('TV', 'Apple TV'), 'Apple TV'],
  [W('Steam', 'Library'), 'Steam'],
  [W('Discord', 'general'), ''],
  // work that must NOT be caught
  [W('Google Chrome', 'Netflix case study - Google Docs', 'https://docs.google.com/document/d/1'), ''],
  [W('Google Chrome', 'Netflix case study - Google Docs - Google Chrome'), ''],
  [W('Google Chrome', 'Dropbox', 'https://www.dropbox.com/home'), ''],
  [W('Google Chrome', 'Max flow min cut - Wikipedia', 'https://en.wikipedia.org/wiki/Max-flow'), ''],
  [W('Google Chrome', 'How YouTube recommends videos - Research paper - Google Docs - Google Chrome'), ''],
  [W('Google Chrome', 'Search', 'https://www.google.com/search?q=youtube+instagram+tiktok'), ''],
  [W('Notes', 'Notes on Max Weber'), ''],
  [W('Microsoft Word', 'Essay on X-rays.docx - Word'), ''],
  [W('Google Chrome', 'Mainstream media essay', 'https://docs.google.com/document/d/2'), ''],
  [W('Preview', 'steam engine diagram.pdf'), ''],
];
let fail = 0;
for (const [w, want] of cases) { const got = match(w); if (got !== want) { fail++; console.log('FAIL', JSON.stringify(w), 'want', JSON.stringify(want), 'got', JSON.stringify(got)); } }
// groups switch off, and the user's own list adds to them
const extra = [
  [match(W('Google Chrome', 'Home - YouTube', 'https://youtube.com/'), { groups: { video: false } }), ''],
  [match(W('Google Chrome', 'Instagram', 'https://instagram.com/'), { groups: { video: false } }), 'Instagram'],
  [match(W('Discord', 'general'), { extra: 'discord, espn.com' }), 'Discord'],
  [match(W('Google Chrome', 'ESPN', 'https://www.espn.com/nba'), { extra: 'discord, espn.com' }), 'espn.com'],
  [match(W('Google Chrome', 'Docs', 'https://docs.google.com/'), { extra: 'discord, espn.com' }), ''],
  [match(W('Google Chrome', 'Reddit', 'https://reddit.com/'), { groups: { social: false }, extra: 'youtube, netflix, tiktok, instagram, reddit, twitter, x.com, facebook, twitch, hulu, disneyplus, primevideo, steam, roblox, minecraft' }), ''],
];
extra.forEach(([got, want], i) => { if (got !== want) { fail++; console.log('FAIL option case', i, 'want', want, 'got', got); } });
const n = cases.length + extra.length;
console.log(fail ? `\n${fail} of ${n} failing` : `All ${n} distraction checks passed`); process.exit(fail ? 1 : 0);

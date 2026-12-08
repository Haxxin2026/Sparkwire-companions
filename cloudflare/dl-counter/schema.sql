-- Gloo download counter (Cloudflare D1). Cookie-free, privacy-friendly counts.
-- seen: one row per (day, platform, daily visitor code). Rows older than yesterday are deleted every night.
CREATE TABLE IF NOT EXISTS seen (day TEXT NOT NULL, p TEXT NOT NULL, h TEXT NOT NULL, PRIMARY KEY (day, p, h));
-- daily: the only thing kept long-term. hits = every download start, uniq = distinct visitors that day.
CREATE TABLE IF NOT EXISTS daily (day TEXT NOT NULL, p TEXT NOT NULL, hits INTEGER NOT NULL DEFAULT 0, uniq INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, p));
-- gh: the latest copy of GitHub's public installer download counts (one JSON row, refreshed every hour).
CREATE TABLE IF NOT EXISTS gh (k TEXT PRIMARY KEY, v TEXT NOT NULL, at TEXT NOT NULL);
-- gh_hourly: all-time installer downloads at each hour, for the "over time" chart.
CREATE TABLE IF NOT EXISTS gh_hourly (hour TEXT PRIMARY KEY, total INTEGER NOT NULL, mac INTEGER NOT NULL, win INTEGER NOT NULL);
-- /get/<platform> redirect counter (added Dec 2026). Additive: new tables only, existing data untouched.
-- get_seen: daily visitor codes for /get/, per (day, platform, kind). Deleted after 2 days, like seen.
CREATE TABLE IF NOT EXISTS get_seen (day TEXT NOT NULL, p TEXT NOT NULL, kind TEXT NOT NULL, h TEXT NOT NULL, PRIMARY KEY (day, p, kind, h));
-- dl: per-day /get/ totals. kind = human | bot; src = where the link was (?from=site, readme, ...).
-- hits = every request, uniq = distinct people that day (credited to the source of their first visit that day).
CREATE TABLE IF NOT EXISTS dl (day TEXT NOT NULL, p TEXT NOT NULL, kind TEXT NOT NULL, src TEXT NOT NULL, hits INTEGER NOT NULL DEFAULT 0, uniq INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, p, kind, src));

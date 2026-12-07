-- Gloo download counter (Cloudflare D1). Cookie-free, privacy-friendly counts.
-- seen: one row per (day, platform, daily visitor code). Rows older than yesterday are deleted every night.
CREATE TABLE IF NOT EXISTS seen (day TEXT NOT NULL, p TEXT NOT NULL, h TEXT NOT NULL, PRIMARY KEY (day, p, h));
-- daily: the only thing kept long-term. hits = every download start, uniq = distinct visitors that day.
CREATE TABLE IF NOT EXISTS daily (day TEXT NOT NULL, p TEXT NOT NULL, hits INTEGER NOT NULL DEFAULT 0, uniq INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, p));
-- gh: the latest copy of GitHub's public installer download counts (one JSON row, refreshed every hour).
CREATE TABLE IF NOT EXISTS gh (k TEXT PRIMARY KEY, v TEXT NOT NULL, at TEXT NOT NULL);
-- gh_hourly: all-time installer downloads at each hour, for the "over time" chart.
CREATE TABLE IF NOT EXISTS gh_hourly (hour TEXT PRIMARY KEY, total INTEGER NOT NULL, mac INTEGER NOT NULL, win INTEGER NOT NULL);

-- Per-day request counts for Goo's cloud brain. "who" is a daily code: SHA-256(secret salt, day, device id or IP).
-- No device ids, IPs, requests or answers are stored. Rows older than 2 days are deleted by the cron.
CREATE TABLE IF NOT EXISTS usage (
  day TEXT NOT NULL,
  who TEXT NOT NULL,
  turns INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, who)
);

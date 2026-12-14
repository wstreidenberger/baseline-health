-- Coach-Guthaben: Verbrauch je Nutzer und Monat (nur Zähler, nie Inhalte)
CREATE TABLE coach_usage (
  user_id TEXT NOT NULL, period TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0, input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read INTEGER NOT NULL DEFAULT 0, cache_write INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL,
  PRIMARY KEY (user_id, period));
CREATE INDEX coach_usage_period ON coach_usage(period);

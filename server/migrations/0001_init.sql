-- Baseline Cloud: Konten, Anmeldung, Missbrauchsschutz, Protokoll (ohne Gesundheitsinhalte).
-- Die Gesundheitsinhalte liegen ausschliesslich im Durable Object UserStore (Jurisdiktion eu).

CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  email          TEXT UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  google_sub     TEXT UNIQUE,
  created        INTEGER NOT NULL,
  last_login     INTEGER,
  last_sync      INTEGER
);

CREATE TABLE login_codes (
  id        TEXT PRIMARY KEY,
  rid       TEXT NOT NULL,
  email     TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  created   INTEGER NOT NULL,
  expires   INTEGER NOT NULL,
  attempts  INTEGER NOT NULL DEFAULT 0,
  used      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX login_codes_rid ON login_codes(rid, created);
CREATE INDEX login_codes_email ON login_codes(email, created);

CREATE TABLE pending_auth (
  id            TEXT PRIMARY KEY,
  request       TEXT NOT NULL,
  client_kind   TEXT NOT NULL,
  created       INTEGER NOT NULL,
  user_id       TEXT,
  email         TEXT,
  google_state  TEXT UNIQUE,
  google_verifier TEXT,
  google_nonce  TEXT
);
CREATE INDEX pending_auth_created ON pending_auth(created);

CREATE TABLE ratelimit (
  key          TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL
);

CREATE TABLE audit (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ts      INTEGER NOT NULL,
  user_id TEXT,
  event   TEXT NOT NULL,
  client  TEXT,
  detail  TEXT
);
CREATE INDEX audit_user ON audit(user_id, ts);
CREATE INDEX audit_ts ON audit(ts);

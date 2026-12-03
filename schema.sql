-- Remote Animal Management System: database schema (SQLite)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,                       -- salted PBKDF2, never plain text
  role          TEXT    NOT NULL CHECK (role IN ('Public user','Rescuer / Shelter','Administrator')),
  phone         TEXT    NOT NULL DEFAULT '—',
  created_at    INTEGER NOT NULL                        -- ms since epoch
);

CREATE TABLE IF NOT EXISTS reports (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind             TEXT    NOT NULL CHECK (kind IN ('Stray animal','Lost pet','Sighting')),
  animal_type      TEXT    NOT NULL CHECK (animal_type IN ('Dog','Cat','Cow','Bird','Other')),
  animal_condition TEXT    NOT NULL CHECK (animal_condition IN ('Injured','Weak','Hungry','Healthy')),
  location         TEXT    NOT NULL,
  description      TEXT    NOT NULL,
  photo            TEXT    NOT NULL DEFAULT '',           -- small JPEG as a data URL
  status           TEXT    NOT NULL DEFAULT 'New'
                   CHECK (status IN ('New','Help Requested','Rescue in Progress','Reunited','Resolved')),
  created_at       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS status_history (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id  INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  status     TEXT    NOT NULL,
  changed_by TEXT    NOT NULL,
  changed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_user   ON reports(user_id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
CREATE INDEX IF NOT EXISTS idx_history_report ON status_history(report_id);

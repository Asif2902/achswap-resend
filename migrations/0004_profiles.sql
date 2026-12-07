-- User profiles and optional per-user password overrides.
-- Safe to run repeatedly; does not alter existing mailbox tables.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS user_profiles (
  email TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL DEFAULT '',
  auto_signature INTEGER NOT NULL DEFAULT 0 CHECK (auto_signature IN (0, 1)),
  avatar_color TEXT NOT NULL DEFAULT '',
  password_hash TEXT,
  env_pass_hash TEXT,
  password_changed_at TEXT,
  token_version INTEGER NOT NULL DEFAULT 0 CHECK (token_version >= 0),
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO schema_migrations VALUES ('0004_profiles', strftime('%Y-%m-%dT%H:%M:%fZ','now'));
COMMIT;

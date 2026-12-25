
CREATE TABLE IF NOT EXISTS digest_runs (
  digest_date TEXT PRIMARY KEY,
  status TEXT NOT NULL
    CHECK (status IN ('processing', 'sent', 'failed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

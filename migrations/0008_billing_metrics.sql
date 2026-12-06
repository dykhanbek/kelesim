-- Final release: paid subscriptions (expiry), pilot attribution and success-metrics feedback.

-- Paid plans run until plan_expires_at (YYYY-MM-DD, inclusive), then fall back to Free.
-- NULL = no expiry (demo accounts and plans set before billing existed).
ALTER TABLE users ADD COLUMN plan_expires_at TEXT;
-- Day the renewal reminder was sent, so it goes out once per period.
ALTER TABLE users ADD COLUMN plan_reminded_on TEXT;
-- Acquisition channel from the sign-up link (?ref=telegram, ?utm_source=broker…), for pilot analysis.
ALTER TABLE users ADD COLUMN signup_source TEXT NOT NULL DEFAULT '';

-- In-product research data: usability survey (SUS + NPS) and the outcome of a finished deal.
CREATE TABLE IF NOT EXISTS feedback (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL,                 -- 'survey' | 'outcome'
  deal_id      TEXT REFERENCES deals(id) ON DELETE CASCADE,
  sus          REAL,                          -- System Usability Scale 0..100 (survey)
  nps          INTEGER,                       -- likelihood to recommend 0..10 (survey)
  answers_json TEXT NOT NULL DEFAULT '{}',
  comment      TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_survey ON feedback(user_id) WHERE kind = 'survey';
CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_outcome ON feedback(deal_id) WHERE kind = 'outcome';
CREATE INDEX IF NOT EXISTS idx_feedback_kind ON feedback(kind, created_at);

-- Supplier due diligence kept on the counterparty card (reused by the next deal with the same supplier).
ALTER TABLE counterparties ADD COLUMN reg_code TEXT NOT NULL DEFAULT '';
ALTER TABLE counterparties ADD COLUMN business_scope TEXT NOT NULL DEFAULT '';
ALTER TABLE counterparties ADD COLUMN diligence_json TEXT;

-- Adverse-media search results (GDELT), cached for a week per query.
CREATE TABLE IF NOT EXISTS media_cache (
  query      TEXT PRIMARY KEY,
  json       TEXT NOT NULL,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

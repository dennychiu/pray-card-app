CREATE TABLE applications_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  applicant_name TEXT NOT NULL,
  applicant_relation TEXT NOT NULL DEFAULT 'other',
  recipient_name TEXT NOT NULL,
  card_type TEXT NOT NULL,
  variant INTEGER,
  practices TEXT NOT NULL DEFAULT '[]',
  lunar_date TEXT,
  wish TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO applications_new (id, code, applicant_name, applicant_relation, recipient_name, card_type, variant, practices, lunar_date, wish, status, created_at, updated_at)
SELECT id, code, applicant_name, 'other', recipient_name, card_type, variant,
  CASE
    WHEN practice IS NULL OR practice = '' THEN '[]'
    WHEN practice LIKE '[%' THEN practice
    ELSE '["' || replace(replace(practice, '\', '\\'), '"', '\"') || '"]'
  END,
  NULL, wish, status, created_at, updated_at
FROM applications;
--> statement-breakpoint
DROP TABLE applications;
--> statement-breakpoint
ALTER TABLE applications_new RENAME TO applications;

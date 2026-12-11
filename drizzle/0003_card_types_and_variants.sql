CREATE TABLE applications_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  applicant_name TEXT NOT NULL,
  contact TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  card_type TEXT NOT NULL,
  variant INTEGER,
  wish TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO applications_new (id, code, applicant_name, contact, recipient_name, card_type, variant, wish, status, created_at, updated_at)
SELECT id, code, applicant_name, contact, recipient_name,
  CASE category
    WHEN '平安健康' THEN 'medicine'
    WHEN '闔家平安' THEN 'medicine'
    WHEN '事業順利' THEN 'career'
    WHEN '財源廣進' THEN 'career'
    WHEN '學業進步' THEN 'exam'
    ELSE 'birthday'
  END,
  NULL,
  wish, status, created_at, updated_at
FROM applications;
--> statement-breakpoint
DROP TABLE applications;
--> statement-breakpoint
ALTER TABLE applications_new RENAME TO applications;

ALTER TABLE applications ADD COLUMN line_user_id TEXT;
--> statement-breakpoint
CREATE TABLE practice_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_code TEXT NOT NULL,
  practice TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_date TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX practice_progress_code_idx ON practice_progress (application_code);
--> statement-breakpoint
INSERT INTO practice_progress (application_code, practice, completed, completed_date, created_at, updated_at)
SELECT a.code, je.value, 0, NULL, a.created_at, a.updated_at
FROM applications a, json_each(a.practices) je
WHERE a.card_type != 'ksitigarbha';
--> statement-breakpoint
INSERT INTO practice_progress (application_code, practice, completed, completed_date, created_at, updated_at)
SELECT a.code, '滅定業真言', 0, NULL, a.created_at, a.updated_at
FROM applications a
WHERE a.card_type = 'ksitigarbha';

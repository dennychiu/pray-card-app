DROP TABLE IF EXISTS entries;
--> statement-breakpoint
DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
CREATE TABLE applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  applicant_name TEXT NOT NULL,
  contact TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  category TEXT NOT NULL,
  wish TEXT NOT NULL,
  style TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

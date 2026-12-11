-- 線上祈福卡申請網站 — Neon / Supabase Postgres 建表 SQL
-- 欄位結構與目前 Muse 平台版（SQLite）完全對應：
--   applications（申請）、practice_progress（功課記錄）、admin_sessions（管理員工作階段）
-- 用法：在 Neon 控制台的 SQL Editor 整段貼上執行一次即可（或以 psql 連線執行本檔）。
-- 建表部分只建結構、不含資料；檔尾另有一句既有功課記錄補標已完成的 UPDATE
-- （冪等，可重複執行）。既有申請與功課記錄的搬移見 DEPLOY.md 第 5 步
-- 與 vercel/export-inserts.sql。

CREATE TABLE IF NOT EXISTS applications (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  applicant_name text NOT NULL,
  applicant_relation text NOT NULL DEFAULT 'other',
  recipient_name text NOT NULL,
  card_type text NOT NULL,
  variant integer,
  practices text NOT NULL DEFAULT '[]',
  lunar_date text,
  practice_duration_days integer,
  wish text NOT NULL,
  line_user_id text,
  status text NOT NULL DEFAULT 'received',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS practice_progress (
  id serial PRIMARY KEY,
  application_code text NOT NULL,
  practice text NOT NULL,
  completed boolean NOT NULL DEFAULT false,
  completed_date text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS practice_progress_code_idx
  ON practice_progress (application_code);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id serial PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  line_user_id text NOT NULL,
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

-- 功課默認居士已經完成（2026-12-11 起）：新申請送出時功課記錄即標記
-- 已完成、完成日期為送件當天，不用打勾。下面這句把「已經存在」的功課
-- 記錄一併補標為已完成，完成日期統一用該筆申請的送件日期（台北時區），
-- 與新申請的規則一致。冪等：可重複執行，結果不變。
-- 已上線的 Neon 資料庫請在 SQL Editor 執行本句一次（或整檔重跑），
-- 讓後台統計與小秘書的完成率一致。
UPDATE practice_progress pp
SET completed = true,
    completed_date = to_char(a.created_at AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD'),
    updated_at = now()
FROM applications a
WHERE a.code = pp.application_code
  AND (pp.completed = false
       OR pp.completed_date IS DISTINCT FROM to_char(a.created_at AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD'));

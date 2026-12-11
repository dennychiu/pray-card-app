-- 把目前 Muse 平台版（SQLite app.db）的既有資料，產生 Postgres 用的 INSERT 語句。
--
-- 用法（在本機或 Muse 環境對 app.db 唯讀執行；不要修改 app.db 本身）：
--   sqlite3 "file:app.db?mode=ro" < vercel/export-inserts.sql > vercel/data-inserts.sql
-- 產生的 vercel/data-inserts.sql 再到 Neon 控制台 SQL Editor 整段貼上執行，
-- 即可把現有的申請、功課記錄一筆不漏搬過去（id、編號、時間都原樣保留）。
--
-- 注意：以下每一條 SELECT 會輸出「一整句 INSERT ...; 」文字；
-- sqlite 的 quote() 會正確跳脫中文與引號；時間欄位原本是 epoch 毫秒，
-- 這裡用 to_timestamp(ms/1000.0) 轉成 Postgres 的 timestamptz。

.mode list
.separator ''

SELECT 'INSERT INTO applications (id, code, applicant_name, applicant_relation, recipient_name, card_type, variant, practices, lunar_date, practice_duration_days, wish, line_user_id, status, created_at, updated_at) VALUES ('
  || id || ', '
  || quote(code) || ', '
  || quote(applicant_name) || ', '
  || quote(applicant_relation) || ', '
  || quote(recipient_name) || ', '
  || quote(card_type) || ', '
  || coalesce(CAST(variant AS TEXT), 'NULL') || ', '
  || quote(practices) || ', '
  || coalesce(quote(lunar_date), 'NULL') || ', '
  || coalesce(CAST(practice_duration_days AS TEXT), 'NULL') || ', '
  || quote(wish) || ', '
  || coalesce(quote(line_user_id), 'NULL') || ', '
  || quote(status) || ', '
  || 'to_timestamp(' || created_at || ' / 1000.0), '
  || 'to_timestamp(' || updated_at || ' / 1000.0));'
FROM applications ORDER BY id;

SELECT 'INSERT INTO practice_progress (id, application_code, practice, completed, completed_date, created_at, updated_at) VALUES ('
  || id || ', '
  || quote(application_code) || ', '
  || quote(practice) || ', '
  || CASE WHEN completed <> 0 THEN 'true' ELSE 'false' END || ', '
  || coalesce(quote(completed_date), 'NULL') || ', '
  || 'to_timestamp(' || created_at || ' / 1000.0), '
  || 'to_timestamp(' || updated_at || ' / 1000.0));'
FROM practice_progress ORDER BY id;

-- 搬完資料後，把流水號序列推進到現有最大 id，之後的新申請才不會撞號。
-- （這三句是 Postgres 端執行，不由 sqlite 產生；直接附在這裡方便一併複製到
--   data-inserts.sql 的最後，或在 Neon SQL Editor 另外執行一次。）
--
-- SELECT setval('applications_id_seq', (SELECT max(id) FROM applications));
-- SELECT setval('practice_progress_id_seq', (SELECT max(id) FROM practice_progress));
-- SELECT setval('admin_sessions_id_seq', (SELECT coalesce(max(id), 1) FROM admin_sessions));

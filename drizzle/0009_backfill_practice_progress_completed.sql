-- 功課默認居士已經完成：既有功課記錄一併補標為已完成，完成日期統一
-- 用該筆申請的送件日期（台北時區，applications.created_at 為毫秒時間戳），
-- 與新申請「送出即完成、日期為送件當天」的規則一致，讓統計口徑相同。
-- 本句可重複執行、結果不變。
UPDATE practice_progress
SET completed = 1,
    completed_date = COALESCE(
      (
        SELECT date(a.created_at / 1000, 'unixepoch', '+8 hours')
        FROM applications a
        WHERE a.code = practice_progress.application_code
      ),
      completed_date
    ),
    updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE completed = 0
   OR completed_date IS NULL
   OR completed_date <> COALESCE(
        (
          SELECT date(a.created_at / 1000, 'unixepoch', '+8 hours')
          FROM applications a
          WHERE a.code = practice_progress.application_code
        ),
        completed_date
      );

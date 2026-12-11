# 部署步驟清單：Vercel 免費版（Hobby）＋ Neon 免費版

本專案已改成可部署到 Vercel 的結構，帳號請自己開、部署請自己按（本文件只帶你一步步做）：

- **前端**：同一個 React 前端，Vercel 以專用腳本 `client/build.vercel.mjs` 建置（SDK 的 buildClient 只准 Muse 平台呼叫，無法在 Vercel 上跑；本腳本以相同的 Bun.build 設定自行打包），輸出 `client/dist`，由 Vercel 當靜態網站供應。Muse 平台版仍走原來的 `client/build.mjs`，功能不受影響。
- **後端**：`api/actions.ts` 是 Vercel Serverless Function，有兩個載入層級的坑都踩過、勿重蹈：
  1. `api/` 內的相對 import 一律要帶 `.js` 副檔名（`./_lib/handlers.js`、`./db.js`）——Vercel 以 Node ESM 執行編譯後的 JS，無副檔名會在載入時 `ERR_MODULE_NOT_FOUND`、整個 function 回 500（2026-12-11 首次部署就踩到，已修復）。
  2. `api/actions.ts` 只能用**具名 HTTP 方法匯出**（`export async function POST(req: Request)`），**絕對不要用 `export default`**——Vercel 的 Node 執行環境把 default export 當成 Node 風格 `(req, res) => void` handler，函式回傳的 `Response` 會被忽略、res 又沒被寫入，請求會一路等到 30 秒 Runtime Timeout（runtime log 警告「default export returned a Response」；2026-12-11 第二次部署就踩到，已改具名匯出修復）。驗證這類問題不能只在本機 Node 直接呼叫 handler（本機呼叫預設匯出一切正常，測不到簽名被誤判），要用真實 Vercel 部署（或 Vercel 自己的 @vercel/node launcher）送 POST 實測。前端（`client/src/api.ts`）會依所在路徑判斷環境：在 Vercel（根目錄）直接呼叫 POST `/api/actions` 連到這個 function；在 Muse 平台（`/spaces/v2/…` 路徑）才用平台的 `./actions`，兩邊通訊格式相同（`{action, args}` → `{data}`）。`vercel.json` 另保留 `/actions` → `/api/actions` 的 rewrite 作為後備，建置指令與輸出目錄都設定好了。
- **資料庫**：改連外部 Postgres（建議 Neon 免費版），連線字串只從環境變數 `DATABASE_URL` 讀，程式碼裡沒有任何連線字串。資料表結構與現有完全相同（`vercel/schema.sql`：applications、practice_progress、admin_sessions），現有 15 筆申請與功課記錄可整批搬移（第 5 步）。
- **部署完成後**會得到公開 HTTPS 網址 `https://<專案名稱>.vercel.app`，這個網址就是之後要填進 LIFF 的 Endpoint URL。

---

## 需要開的帳號（都免費、都用 GitHub 登入即可）

| 帳號 | 用途 | 備註 |
|---|---|---|
| GitHub | 放程式碼，Vercel 從這裡自動部署 | 還沒有的話先到 github.com 註冊 |
| Vercel | 網站主機（Hobby 免費版） | 用 GitHub 帳號登入即開通，不用綁信用卡 |
| Neon | 資料庫（免費版） | neon.tech，用 GitHub 或 Google 登入 |

> Vercel Hobby 只限個人、非商業用途；本網站無收費無廣告，符合。若日後變成商業用途需升級 Pro（US$20/月）。Neon 免費版 0.5GB 儲存，對申請資料綽綽有餘；閒置時資料庫會自動休眠，下一個請求喚醒約多等 1 秒內，屬正常現象。

---

## 第 1 步：把程式碼放上 GitHub

1. 在 GitHub 建一個新的 repository（建議設 Private）。
2. 把本專案整個資料夾 push 上去。本專案已附 `.gitignore`：`node_modules`、建置產物、`.env.local`、`app.db`、之後產生的 `vercel/data-inserts.sql`（含居士資料）都不會被 commit，請勿手動強制加入。
3. 注意：`vendor/space-sdk/` 是刻意收進專案的 SDK 目錄版（前端建置需要它，Vercel 上沒有 Muse 平台的路徑），要整個資料夾正常 commit，不要刪。早期用的是單一壓縮檔 `vendor/space-sdk.tgz`，但 Vercel 建置時 `bun install` 解壓該壓縮檔失敗（ENOENT），2026-12-11 已改為目錄版，安裝時不再解壓任何壓縮檔；目錄內已裁掉本站用不到的 PDF 元件資產（dist/pdfjs-assets），其餘皆為原始 SDK 檔案。

## 第 2 步：在 Neon 建立資料庫

1. 登入 Neon → New Project，名稱任意（例如 `prayer-cards`）。
2. Region 選離使用者近的：`Asia Pacific (Singapore)` 或 `Asia Pacific (Tokyo)`。
3. 建好後進專案的 **SQL Editor**，把 `vercel/schema.sql` 的內容整段貼上執行一次（建立三張表，欄位與現有資料庫相同；這一步不含任何資料）。
4. 回專案 Dashboard 的 **Connection Details**：勾選 **Pooled connection**，複製連線字串（長得像 `postgresql://…-pooler.…neon.tech/…?sslmode=require`）。這串就是第 3 步要貼的 `DATABASE_URL`，請保管好，不要貼到公開的地方、不要寫進程式碼。

## 第 3 步：在 Vercel 匯入專案並設定

1. 登入 Vercel → **Add New → Project** → Import 第 1 步的 GitHub repository。
2. 設定畫面確認以下幾項（`vercel.json` 已寫好，多半會自動帶入）：
   - **Framework Preset**：Other
   - **Root Directory**：保持專案根目錄（不要改）
   - **Install Command**：`bun install`（專案有 bun.lock，Vercel 會自動用 Bun）
   - **Build Command**：`bun run build:vercel`
   - **Output Directory**：`client/dist`
3. **Environment Variables**（選 Production 環境）先加一支必填的：

   | 變數名稱 | 值 | 何時需要 |
   |---|---|---|
   | `DATABASE_URL` | 第 2 步複製的 Neon pooled 連線字串 | **必填，現在就加** |
   | `LINE_CHANNEL_ID` | 新 LIFF 所屬 LINE Login Channel 的 Channel ID | 之後 LIFF 做好再加 |
   | `LINE_LIFF_ID` | LIFF ID（如 `1234567890-AbCdEfGh`；前端以此初始化 LIFF SDK 自動登入） | 之後 LIFF 做好再加 |
   | `ADMIN_LINE_USER_IDS` | 授權管理員的 LINE userId（U 開頭；多人以逗號分隔） | 之後 LIFF 做好再加 |

4. 按 **Deploy**，等建置完成（約 1–3 分鐘），Vercel 會給你網址：`https://<專案名稱>.vercel.app`。

## 第 4 步：驗證部署成功

> 2026-12-11 已在本機以擬真部署環境（`client/dist` 靜態供應＋`api/actions.ts` function＋Postgres 資料庫）完整走完一次：送出申請（事業卡、地藏王菩薩卡自由天數）、以編號查詢、居士回報功課、管理員清單／統計／小秘書／匯出／改狀態／登出、未授權被擋下，共 33 項檢查全數通過。你實際部署後再照下面步驟確認一次即可。

1. 打開 `https://<專案名稱>.vercel.app`，選任意一張卡，送出一筆測試申請。
2. 用拿到的申請編號在「查詢」頁查詢，查得到、功課也建得出來，就代表前端、後端 function、Neon 資料庫三段都通了。
3. 可再到 Neon SQL Editor 執行 `SELECT count(*) FROM applications;` 對照筆數。
4. 測試資料要刪的話，在 Neon SQL Editor 依序執行（把編號換成測試那筆）：
   `DELETE FROM practice_progress WHERE application_code = 'QF-…';`
   `DELETE FROM applications WHERE code = 'QF-…';`

## 第 5 步：搬移現有 15 筆申請與功課記錄

現有資料在 Muse 平台版的 SQLite（`app.db`），用專案附的產生器把資料轉成 Postgres 的 INSERT 語句，一筆不漏搬過去（id、申請編號、時間、功課完成狀態都原樣保留）：

1. 在能讀到目前 `app.db` 的環境（Muse 環境或本機複本），於專案根目錄執行（唯讀開啟，不會改動原資料庫）：
   `sqlite3 "file:app.db?mode=ro" < vercel/export-inserts.sql > vercel/data-inserts.sql`
2. 打開產生的 `vercel/data-inserts.sql`，在檔案最後加上這三句（把流水號推進到現有最大 id，之後新申請才不會撞號）：
   `SELECT setval('applications_id_seq', (SELECT max(id) FROM applications));`
   `SELECT setval('practice_progress_id_seq', (SELECT max(id) FROM practice_progress));`
   `SELECT setval('admin_sessions_id_seq', (SELECT coalesce(max(id), 1) FROM admin_sessions));`
3. 到 Neon SQL Editor 把 `data-inserts.sql` 整段貼上執行。
4. 驗證：`SELECT count(*) FROM applications;` 應為當時實際筆數（目前 15 筆），`SELECT count(*) FROM practice_progress;` 應為功課記錄筆數（目前 17 筆）。
5. ⚠️ `data-inserts.sql` 含居士姓名與祈願內容，`.gitignore` 已排除它，**不要 commit 到 GitHub**。
6. ⚠️ 搬移完成、Vercel 版正式上線後，新申請只寫 Neon；Muse 裡的舊版不要再同時收件，兩邊資料會分岔、申請編號也會撞號。

## 第 6 步：LIFF 做好後接通管理員 LINE 登入

1. 在 LINE Developers 建立 LIFF，**Endpoint URL 填 `https://<專案名稱>.vercel.app`**，**Scopes 勾選 `openid` 與 `profile`**（沒有 openid 就拿不到 ID Token，無法自動登入）。
2. 到 Vercel 專案 **Settings → Environment Variables**（Production＋Preview）填入 `LINE_CHANNEL_ID`（Login Channel 的 Channel ID）與 `LINE_LIFF_ID`（LIFF ID），再到 **Deployments** 對最新一筆按 **Redeploy**（環境變數要重新部署才會生效）。兩支缺任一支，管理頁都會顯示「LINE 登入尚未接通」。
3. 用 LINE 開啟 LIFF 連結 `https://liff.line.me/<LIFF ID>?tab=manage`：會直接進到管理登入頁並自動以 LINE 登入驗證。若你的帳號還不在授權清單，頁面會直接顯示你的 **LINE userId**（U 開頭）並可一鍵複製——不必再去別處找。
4. 把複製到的 userId 填入 Vercel 環境變數 `ADMIN_LINE_USER_IDS`（多人以逗號分隔），Redeploy 後重新用 LINE 開啟上面的連結，即可自動登入後台。只有清單內的 LINE 帳號能進後台，居士一樣只能用申請編號看自己那一筆。
5. 不在 LINE 裡開啟網站進管理頁時，頁面會顯示引導說明與 LIFF 連結（可複製傳到 LINE 裡點開）；手動貼 ID Token 的欄位保留為備用。

## 日後更新網站

把改好的程式碼 push 到 GitHub 的 main 分支，Vercel 會自動重新建置部署，不需手動操作。環境變數有改，一樣要 Redeploy 才生效。

### 功課默認已完成（2026-12-11 變更）

功課統計改為默認居士已經完成：送出申請時，每筆功課記錄直接標記已完成、完成日期為送件當天（台北時區），居士與管理員都不用打勾；查詢頁與後台申請清單直接顯示功課已完成與完成日期，後台統計與小秘書照常顯示（全部完成），未完成居士清單為空。

已上線的 Neon 資料庫還要補標「已經存在」的功課記錄：在 Neon SQL Editor 執行 `vercel/schema.sql` 檔尾的 UPDATE 一次（或整檔重跑，該句冪等），完成日期會用該筆申請的送件日期。Muse 平台版的既有記錄由 migration `drizzle/0009_backfill_practice_progress_completed.sql` 自動補標，不需手動處理。

## 常見問題

- **建置日誌出現 `error: ENOENT extracting tarball from @hatch/space-sdk`**：這是舊版用壓縮檔供應 SDK 時的錯誤，2026-12-11 已改為目錄版（`vendor/space-sdk/`）並更新 `bun.lock`。確認 GitHub 上的程式碼已換成新版（vendor 底下是資料夾、不是 .tgz 檔）後，直接 Redeploy 即可。
- **打開網站送出申請出現「資料庫尚未設定」**：`DATABASE_URL` 沒設或設錯環境（要勾 Production），設好後 Redeploy。
- **送出申請出現「資料庫設定格式不正確」**：`DATABASE_URL` 的值不是連線字串本身——常見是誤貼成 Neon 的 CLI 指令或其他文字（2026-12-11 實際發生過：值被貼成 `neon init -y --org-id …` 指令，網站所有查 DB 的動作都失敗）。到 Neon 主控台該專案的 **Connection Details**，勾 **Pooled connection**，複製 `postgresql://…-pooler.…neon.tech/…?sslmode=require` 整串貼回 Vercel 的 `DATABASE_URL`（Production＋Preview 都要），再 Redeploy。
- **第一個請求比較慢**：Neon 免費版閒置休眠喚醒中，再試一次即可。
- **想綁自己的網域**：Vercel 專案 Settings → Domains 可加自訂網域（免費、自動 HTTPS）；綁好後 LIFF 的 Endpoint URL 改填自訂網域即可。
- **Supabase 也可以**：若改用 Supabase，把 `DATABASE_URL` 換成 Supabase 的 pooled 連線字串（Transaction pooler，port 6543）即可，`vercel/schema.sql` 照樣在 Supabase 的 SQL Editor 執行；程式碼不用改。

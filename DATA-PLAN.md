# Data Plan

No external data sources: the artifact is populated by user input and its own actions.

## Vercel 部署準備（2026-12-11 新增，未實際部署）

使用者選定 Vercel 免費版（Hobby）＋外部免費 Postgres（Neon 或 Supabase）部署，帳號由使用者自己開、本次未代為開帳號或部署。部署後網址 `https://<專案>.vercel.app` 供日後填入 LIFF Endpoint URL。

- 雙軌並存：Muse 平台版維持 `server/src/`（SQLite＋ctx.db）不變、照常運作；新增 Vercel 版在 `api/`：`api/actions.ts`（Serverless Function 入口，通訊格式與平台版相同：POST {action,args} → {data}；錯誤 {error}、欄位驗證為 `invalid args: <issues JSON>`）、`api/_lib/handlers.ts`（12 個 action 邏輯移植，含管理員授權把關）、`api/_lib/db.ts`（drizzle pg-core 三表，欄位與 SQLite 版一一對應；`DATABASE_URL` 只從環境變數讀，未設定直接報可讀錯誤；`LINE_CHANNEL_ID`／`ADMIN_LINE_USER_IDS` 改讀環境變數，未設定時行為與目前相同＝未接通、後台上鎖）。
- 前端 endpoint（2026-12-11 修正）：先前版本前端只呼叫 SDK 預設的 `./actions`，在 Vercel 上要靠 rewrite 才通、且未經證實。改為 `client/src/api.ts` 以 `window.location.pathname` 判斷環境：含 `/spaces/`（Muse daemon 路由）用 SDK 預設 `./actions`；其餘（Vercel 根目錄）直接以 `/api/actions` 為 endpoint 呼叫 Serverless Function。`vercel.json` 的 `/actions` → `/api/actions` rewrite 保留作後備。建置產物已確認含 `/api/actions` 與環境判斷邏輯。
- `vercel.json`：install `bun install`、build `bun run build:vercel`（即 `bun ./client/build.mjs`）、output `client/dist`、rewrite `/actions` → `/api/actions`、function maxDuration 30。
- SDK 供應：前端建置依賴 `@hatch/space-sdk`，原 `file:/opt/hatch/...` 絕對路徑在 Vercel 不存在。2026-12-11 第一次實際部署時 `bun install` 在 Vercel 上解壓 tarball 失敗（`error: ENOENT extracting tarball from @hatch/space-sdk`，本機同版 bun 全新安裝卻成功，遠端原因不可考），改採目錄版 vendoring：SDK 解壓後收進 `vendor/space-sdk/`（89 個文字檔；裁掉本站用不到的 `dist/pdfjs-assets` 二進位資產 194 檔），package.json 改指 `file:./vendor/space-sdk`，安裝時只複製目錄、不解壓任何壓縮檔，bun.lock 已同步更新。
- Vercel 建置腳本（2026-12-11 修正）：實查 SDK 的 `buildClient` 帶有平台 guard（無 `HATCH_SPACES_BUILD_DRIVER=1` 直接退出），原本的 `build:vercel`（共用 `client/build.mjs`）就算 install 過關也會在 Vercel 建置階段失敗，先前本機驗證用的是平台建置產物、未揭露此點。改為 Vercel 專用 `client/build.vercel.mjs`：以與 buildClient 相同的 Bun.build 設定（入口、minify、production define、platformVersion 編入、資產命名、建置後 `./assets/` 網址修正）自行打包，tailwind 外掛改列直接 devDependency `bun-plugin-tailwind@0.0.15`；SDK 僅作為一般套件被 bundle（client RPC／QueryClient／fields macro 照常運作）。Muse 平台版維持 `client/build.mjs` 不變。已在本機以全新目錄擬真 Vercel 流程驗證：`bun install`（97 套件）成功、`bun run build:vercel` 成功產出 client/dist（13 張卡圖雜湊與平台版一致、bundle 含 `/api/actions` 與 macro 欄位限制 maxLength 30／4096）、api 型別檢查通過。
- 套件：新增 `@neondatabase/serverless` 1.2.2（Neon HTTP 驅動，serverless 無連線池問題；Supabase 亦可，換 pooled 連線字串即可）與 dev 型別 `@types/node`。
- 建表與搬移：`vercel/schema.sql` 為 Postgres 版三表 DDL（欄位結構保留，不含資料）；`vercel/export-inserts.sql` 以 sqlite3 唯讀開啟 app.db 產生 Postgres INSERT（to_timestamp 轉 epoch 毫秒、附 setval 推進序列），現有 15 筆申請／17 筆功課記錄（以搬移當時實際筆數為準）由使用者依 DEPLOY.md 第 5 步搬移；產生的 `vercel/data-inserts.sql` 含個資，已列入 `.gitignore` 不進 GitHub。
- 部署清單：`DEPLOY.md`（需開帳號 GitHub／Vercel／Neon、Neon 建表、Vercel 匯入與三支環境變數設定、驗證、資料搬移、LIFF 接通、Hobby/Neon 免費額度與注意事項）；`.env.example` 列出三支環境變數與格式。
- 已驗證：api 型別檢查通過；api 打包後本機實測 405／未知 action／getAuthConfig（無環境變數時 liffReady=false、adminCount=0；設了 LINE_CHANNEL_ID＋ADMIN_LINE_USER_IDS 後為 true／2）／invalid args 格式與平台版一致／DATABASE_URL 未設定回可讀錯誤／verifyLineAdmin 未接通誠實回報。2026-12-11 再以擬真部署環境完整驗證前端接通新後端：本機以 PGlite（Postgres 引擎）跑 `vercel/schema.sql` 建表、經 Neon HTTP 協定（官方 neonConfig.fetchEndpoint 設定點導向本機端點）讓 `api/_lib/db.ts` 連上、靜態供應建置產物 `client/dist` 並依 vercel.json 路由處理 `/api/actions` 與 rewrite 後備 `/actions`，以 SDK 相同請求格式走完 33 項檢查全數通過——送出申請（事業卡兩項功課、地藏王菩薩卡自由天數 21 天）、未選功課與懺悔法門非開放日被擋下、編號查詢、功課自動建檔、居士回報完成（completed 與日期正確回讀）、假管理員 token 被擋下、種入管理員工作階段後 session 狀態／清單／後台統計／小秘書（含未完成清單與天數）／匯出／改狀態／登出全通、GET 回 405、未知 action 回 400。未驗證（需使用者帳號）：Neon 實際連線往返與 Vercel 實際部署，依 DEPLOY.md 第 2–4 步由使用者完成。

## 授權結構：居士只看自己的、管理員 LINE 登入看全部（2026-12-11 新增）

- 權限模型：居士（未登入）只能以申請編號查到自己那一筆（含功課記錄唯讀顯示），不能列出全部、不能看統計／小秘書／匯出。管理員可看全部（申請清單、後台統計、小秘書、匯出 Excel、改狀態），且伺服器端逐一驗證，不是只靠前端隱藏。
- 伺服器把關：`listApplications`、`getAdminStats`、`getPracticeStats`、`exportApplications`、`updateStatus` 都必填 `adminToken` 並先呼叫 `requireAdmin`（查工作階段＋未過期）才放行；`updatePracticeProgress` 帶 adminToken 時（後台路徑）同樣先驗證，不帶時是居士路徑——以申請編號＋記錄 id 驗證歸屬，只能改該編號的那一筆。`lookupApplications` 維持只回傳該編號的一筆。
- 管理員登入＝LINE 登入（等 LIFF）：`verifyLineAdmin` 向 LINE 官方端點 `https://api.line.me/oauth2/v2.1/verify` 驗證 ID Token（iss、aud＝Channel ID、exp），再比對 `server/src/schema.ts` 的 `ADMIN_LINE_USER_IDS` 授權清單，通過才建立工作階段。通過後發給隨機 token，資料庫 `admin_sessions` 表（migration 0008）只存 SHA-256 雜湊、LINE userId、顯示名稱與到期時間（7 天）；`adminSessionStatus` 查效期、`adminLogout` 刪除工作階段。
- 尚未接通（誠實狀態）：`LINE_CHANNEL_ID` 目前為 null、`ADMIN_LINE_USER_IDS` 為空清單——使用者之後才提供 LIFF ID、Channel ID 與授權管理員的 LINE userId，在那之前沒有任何人能登入後台。管理頁改為登入閘門：未授權只顯示登入區與「LINE 登入尚未接通」狀態（`getAuthConfig` 回傳 liffReady／adminCount），不載入也不顯示任何後台資料；Channel ID 設定後，登入區改為 ID Token 驗證表單（LIFF 頁面日後自動帶入憑證亦走同一支 action）。
- 居士未來以 LINE 登入後「只看自己綁定的申請」：沿用 applications.line_user_id 預留欄位綁定後，以登入者的 userId 撈自己的申請，再以申請編號接上同一批功課記錄；本次先完成授權結構與管理員路徑，居士 LINE 登入待 LIFF 接通時一併啟用。

## 後台統計、Excel 匯出與小秘書（2026-12-11 新增）

- 統計：新 action `getAdminStats`（唯讀）回傳總筆數、各卡片筆數、各狀態筆數、功課總項數／已完成數／完成率（一位小數百分比），管理頁頂部獨立統計區呈現，與申請清單分開。
- 匯出 Excel：新 action `exportApplications`（唯讀，回傳全部申請＋功課記錄）＋前端以 `xlsx`（SheetJS 0.18.5，`bun add xlsx`）在瀏覽器產生 .xlsx 下載，欄位：申請編號、申請人稱呼、為誰申請、祈福對象、卡片、款式、功課清單、功課期間天數、功課完成狀態與日期（每項「名稱：已完成（日期）／未完成」以分號串連）、農曆日期、祈願內容、處理狀態、申請時間（台北時間 YYYY/MM/DD HH:mm:ss 字串，中文以 UTF-8 寫入，欄寬已設定）。匯出不寫入任何資料。
- 小秘書：管理頁內獨立入口「小秘書 · 功課統計 →」，點入切換到專頁（與統計區／申請清單分開，有返回按鈕）。新 action `getPracticeStats`（唯讀）回傳：各功課項目 total/completed/incomplete/rate、各卡片功課 total/completed/incomplete/rate、未完成清單（申請編號、祈福對象、申請人、卡片、未完成項目、已完成／總數）。

## 地藏王菩薩卡功課期間天數（2026-12-11 新增，自由填寫）

- 僅地藏王菩薩業障減輕加持卡：applications 新增 `practice_duration_days`（migration 0007，integer nullable）。功課為滅定業真言 1,000 遍/天（代親友持誦 108 遍/天），期間由居士在申請表單以數字自由填寫（必填、正整數 1–999，不提供固定選項清單，想填幾天就填幾天）；其他卡一律存 NULL。既有紀錄（含既有一筆地藏卡）此欄為 NULL，顯示時略過，不回填假天數。
- 顯示：成功頁、查詢頁（PrayerCard 內「功課期間」列＋摘要下方）、管理頁逐筆、小秘書未完成清單（有值時）皆可見；Excel 匯出新增「功課期間天數」欄（地藏卡為數字，其他卡空白）。

## 功課記錄（2026-12-11 新增）

- 新表 `practice_progress`（migration 0006）：每筆申請的每個功課項目一列，欄位只有完成打勾（completed）與完成日期（completed_date，YYYY-MM-DD），不記遍數／次數。以申請編號 `application_code` 為鍵，管理員後台與居士查詢頁共用同一批記錄（action `updatePracticeProgress` 以編號＋記錄 id 驗證歸屬）。
- 建檔時機：送出申請時依所選功課自動建列（地藏王菩薩卡功課固定為「滅定業真言」一項，其 practices 存的是迴向方式；懺悔法門無功課不建列）；既有申請由 migration 0006 以 `json_each(practices)` 回填為未開始（completed=0、日期 NULL），不改寫既有申請的功課清單、編號、款式、農曆日期與狀態。
- 三階段狀態維持管理員手動切換，不因功課完成自動推進。
- 2026-12-11 變更（使用者指定）：功課統計默認居士已經完成——送出申請時建列即標記 completed=1、completed_date 為送件當天（台北時區，與生日卡農曆日期同一個送件時刻換算）；既有記錄由 migration 0009 補標已完成（完成日期統一用該筆申請送件日期），Vercel/Neon 版對應 SQL 在 `vercel/schema.sql` 檔尾（冪等，需在 Neon SQL Editor 執行一次）。查詢頁與後台申請清單移除打勾操作，改唯讀顯示已完成與完成日期；後台統計、小秘書照常（全部完成、未完成清單為空）。`updatePracticeProgress` action 保留作修正用，UI 不再呼叫。
- LINE LIFF 預留：applications 新增 `line_user_id` 欄位（migration 0006），目前一律 NULL、不蒐集任何聯絡方式；日後居士以 LINE 登入綁定後寫入，「我的申請」可用它撈出申請，再以申請編號接上同一批功課記錄。

## User-supplied card artwork (2026-12-10)

The user uploaded 9 real card images in chat; they are copied into `client/src/assets/` and imported by the client (no remote URLs):

- `birthday-1.jpg` — 生日祈福卡款式一：粉色花朵、兩尊小地藏、HAPPY Birthday、右上紅金壽字 (source file AC4F4F50-…-88A2CC33-…). 
- `birthday-2.jpg` — 生日祈福卡款式二：紅底金壽字、兩尊小地藏 (2B36D827-…-ECFF747A-…).
- `birthday-3.jpg` — 生日祈福卡款式三：粉紅壽字、三尊小地藏 (613ECB8C-…-4A0466D8-…).
- `exam.jpg` — 金榜題名卡：金身菩薩騎諦聽、「考試順利 金榜題名」(A87D46E1-…-88EAF67B-…).
- `career.jpg` — 事業加持卡：紅面關公、「事業順利」(5C8A0CFD-…-B10754AE-…).
- `repentance-1.jpg` — 懺悔法門「感恩 Gratitude」：金身菩薩、粉蓮花 (324BB129-…-CBB93306-…).
- `repentance-2.jpg` — 懺悔法門「發願 Making Vows」：金身菩薩、紫色蓮花 (45AB3704-…-DC016B64-…).
- `repentance-3.jpg` — 懺悔法門「懺悔 To Repent」：金身菩薩、粉蓮花 (E0596E51-…-5E6D5F79-…).
- `medicine.jpg` — 藥師佛平安健康卡：白色藥師琉璃光如來、藍底 (FD4098EE-…-DB4A82D5-…).

## 使用者補充卡面圖（2026-12-11）

使用者再傳 4 張圖，七種卡至此全數有真實圖稿，程式卡面退場：

- `deceased-1.jpg` — 故亡親友祈福卡款式一「阿彌陀佛」：粉紅底、金身阿彌陀佛、右側紅字「阿彌陀佛」，左側「故亡」下方白色橫長條（來源 upload.jpg，1376×768）。
- `deceased-2.jpg` — 故亡親友祈福卡款式二「大願地藏菩薩」：淺藍底、右側藍字，左側同式白色橫長條（來源 upload-d4f93225.jpg，1376×768）。
- `deceased-3.jpg` — 故亡親友祈福卡款式三「天冠彌勒菩薩」：金黃底、右側紅字，左側同式白色橫長條（來源 upload-8ebf1e3c.jpg，1376×768）。
- `ksitigarbha.jpg` — 地藏王菩薩業障減輕加持卡：紅底、金色地藏菩薩種子字造型、左上「地藏菩薩」、下方金字《地藏菩薩滅定業真言》唵 鉢囉末鄰陀寧 娑婆訶、左側白色直長條（來源 -.png，1413×1020，轉存 JPEG）。

故亡親友祈福卡改為三款隨機：伺服器 `RANDOM_CARD_TYPES` 加入 `deceased`，送出時抽選並以 variant 固定，成功頁／查詢／管理頁顯示同一款；既有 variant 為 null 的舊紀錄顯示款式一。

姓名位置（量測後定義於 `App.tsx` 的 `nameSlot`，百分比）：

- 故亡親友三款：橫式印在左側白色長條內，置中；款式一 left 6.8／top 41.8／w 19.2／h 6.8（紫字）、款式二 left 4.6／top 44.6／w 19.8／h 6.9（藍字）、款式三 left 4.6／top 46.4／w 18.8／h 6.2（綠字）。
- 地藏王菩薩卡：直式印在左側白色直長條內（left 7.2／top 54.5／w 6.0／h 34.5，深紅字）。

## 卡面姓名印製位置（2026-12-10 量測）

祈福對象姓名直接印在卡面留白處（預覽、成功、查詢、管理一致），座標以像素量測原圖（1206×852/854）後換算為百分比，定義在 `App.tsx` 的 `nameSlot`：

- 事業加持卡／金榜題名卡：左側白條「懺悔弟子—虔誠頂禮」之間（白條 x 57–108，空白 y 412–619），直式。
- 懺悔法門三款：左側白條同位置（感恩／發願 x 346–396、空白 y 358–589；懺悔 x 277–329、空白 y 410–640），直式。
- 生日祈福卡三款：第二行「雲端般若堂學員」（x 660–916）之後的留白（至 x 約 1090），橫式同色同級；第三行「農曆 ＿ 月份壽星」的空位是農曆月份欄，不放姓名。
- 藥師佛平安健康卡：左下角藍色菱格線（藍線，x 約 80–252、y 約 783–807）正上方橫式置中印上（x 6.6%–20.9%、y 84.3%–91.1%），該處底色為淺藍白漸層，故用深藍字。2026-12-10 依使用者指示由左側直式白字改至此處。
- 故亡親友／地藏王菩薩：2026-12-11 起改用真實圖稿，姓名位置見下方「使用者補充卡面圖」一節。
- 生日祈福卡月份欄（2026-12-10 補）：第三行「農曆 ＿ 月份壽星」的空位（量測 x 60.8–67.0%、y 63.3–67.5%）印受理日農曆月份，`App.tsx` 的 `monthSlot`（left 60.4、top 61.8、width 6.8、height 7.2，同姓名金色 #95712c）。月份一律用阿拉伯數字：伺服器 `taipeiLunarDateLabel` 改用 `getMonth()` 絕對值產生「農曆11月初二」，不再用冬月／臘月等月名；早期已存成傳統月名的紀錄，前端 `displayLunarDate`／`lunarMonthNumber` 顯示時轉成數字。預覽時月份欄用瀏覽器內建中國農曆（Intl ca-chinese、Asia/Taipei）取今天的月份數字。
- 下載圖片（2026-12-10 補）：卡面姓名／月份是疊在原圖上的文字，長按原圖下載只會存到原始卡圖。故正式卡片（有申請編號）加「下載祈福卡圖片」按鈕，用 canvas 依同一個 nameSlot／monthSlot 座標把原圖、姓名、月份合成一張 PNG 下載；無圖稿的程式卡面則依版面資訊畫成 PNG。
- 合成圖顯示與下載修正（2026-12-10 再補）：使用者回報下載按鍵在 iPhone 上按了沒反應（舊作法只靠程式觸發 `<a download>`，在 App 內嵌瀏覽器會被擋下）。改版後：(1) 預覽、成功畫面、查詢結果顯示的卡片本身改用 `ComposedCardImage` 元件——先以 canvas 合成（姓名、生日卡月份燒進圖裡）再以單一 `<img>`（blob URL）顯示，長按儲存存下的就是有姓名的那張；合成中先顯示原疊字版卡面當後備。故亡親友／地藏王菩薩兩張無圖稿卡也統一改用 canvas 合成圖顯示（不再用 DOM 程式卡面）。(2) 下載按鈕改三段式 `presentCardImage`：先試 Web Share API 傳檔案（iOS 分享面板可「儲存影像」）、桌面瀏覽器走 `<a download>`、都不行時顯示明確提示請使用者長按卡片圖片儲存，保證按下去一定有回應。

## 管理員 LIFF 自動登入（2026-12-11 補）

- 前端管理登入頁接上官方 LIFF SDK（LINE CDN script `https://static.line-scdn.net/liff/edge/2/sdk.js`，只有接通且進管理頁才載入；不用 npm `@line/liff`，其 bundle 含 eval() 會被 Muse 平台封閉打包拒絕）：LIFF ID 由後端 `getAuthConfig` 回傳（Vercel 環境變數 `LINE_LIFF_ID`，不寫死前端；Muse 平台版 `LINE_LIFF_ID` 保持 null、顯示尚未接通、行為不變）。`liffReady` 改為 Channel ID 與 LIFF ID 都設定才為 true。
- 在 LINE 內開啟（`liff.isInClient()`）：`liff.init` 後未登入先 `liff.login()`，已登入取 `liff.getIDToken()` 呼叫 `verifyLineAdmin` 自動完成登入；主動登出後不立刻自動登入回去（等使用者按「使用 LINE 登入」）。不在 LINE 內開啟：顯示引導說明與 LIFF 連結 `https://liff.line.me/<LIFF ID>?tab=manage`（可複製；`?tab=manage` 讓開啟後直接落在管理登入頁，前端 `initialTab()` 認 `tab` 與 `liff.state` 兩種參數形式）。
- `verifyLineAdmin`（平台版與 Vercel 版同步）回傳改為判別聯合：授權通過 `{authorized:true, token, displayName}`；ID Token 驗證通過但不在授權清單 `{authorized:false, lineUserId, displayName}`，登入頁直接顯示該 userId 並提供複製（供加入 `ADMIN_LINE_USER_IDS`），不再只丟錯誤訊息。手動貼 ID Token 保留為備用，走同一支 action、同樣顯示 userId。
- 部署文件同步：DEPLOY.md 第 6 步與環境變數表、`.env.example` 新增 `LINE_LIFF_ID`（Scopes 需勾 openid＋profile）。

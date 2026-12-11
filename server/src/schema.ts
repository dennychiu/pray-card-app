import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const CARD_TYPES = [
  "birthday",
  "career",
  "exam",
  "medicine",
  "deceased",
  "ksitigarbha",
  "repentance",
] as const;

export type CardType = (typeof CARD_TYPES)[number];

/** 三款隨機設計的卡片：送出時隨機抽選一款，variant 記錄抽到的款式編號（1–3）。 */
export const RANDOM_CARD_TYPES: readonly CardType[] = ["birthday", "deceased", "repentance"];

/** 懺悔法門每月開放申請的日期（1 日至 10 日）。 */
export const REPENTANCE_OPEN_DAYS = { from: 1, to: 10 } as const;

/**
 * 每張卡申請時可選的項目（存入 practices 欄位，JSON 陣列）：
 * 多數卡片是「功課」且可複選；地藏王菩薩業障減輕加持卡的功課固定為滅定業真言，
 * 改為擇一選「迴向方式」；懺悔法門沒有功課選項（空陣列）。
 */
export const CARD_PRACTICES: Record<CardType, readonly string[]> = {
  birthday: ["地藏菩薩聖號 1080 遍", "地藏經一部", "大悲咒 7 遍", "報父母恩咒 1080 遍"],
  career: ["地藏聖號 1,080 遍", "地藏經一部", "大悲咒 7 遍"],
  exam: ["地藏聖號 1,080 遍", "地藏經一部", "大悲咒 7 遍"],
  medicine: [
    "地藏聖號 1,080 遍",
    "地藏經一部",
    "大悲咒 7 遍",
    "心經 1 部",
    "南無藥師琉璃光如來聖號（或南無消災延壽藥師佛聖號）1,080 遍",
    "藥師經一部",
    "藥師灌頂真言 108 遍",
  ],
  deceased: ["地藏聖號 1,080 遍", "地藏經一部", "大悲咒 7 遍"],
  ksitigarbha: ["自行迴向", "交給當家師父迴向"],
  repentance: [],
};

/**
 * 每張卡的功課選擇方式：
 * - "multiple"：功課可複選，至少選一項（生日、事業、金榜題名、藥師佛、故亡者）。
 * - "single"：擇一（地藏王菩薩卡選的是迴向方式，不是功課）。
 * - "none"：沒有功課選項（懺悔法門）。
 */
export const PRACTICE_MODES = {
  birthday: "multiple",
  career: "multiple",
  exam: "multiple",
  medicine: "multiple",
  deceased: "multiple",
  ksitigarbha: "single",
  repentance: "none",
} as const satisfies Record<CardType, "multiple" | "single" | "none">;

/** 申請人與祈福對象的關係：為自己申請，或代親友申請。 */
export const APPLICANT_RELATIONS = ["self", "other"] as const;

export const STATUSES = ["received", "processing", "completed"] as const;

/* ---------------- 授權：管理員 LINE 登入 ---------------- */

/**
 * LINE Login 的 Channel ID：管理員登入時，伺服器拿它向 LINE 官方端點驗證
 * ID Token 的 aud 是否為本頻道。使用者預計在新的 LIFF 做好後提供 LIFF ID
 * 與 Channel ID；在提供之前保持 null，代表「LINE 登入尚未接通」——登入
 * 驗證 action 會直接回報未接通，管理頁登入區也顯示等待接通的狀態，
 * 後台（清單／統計／小秘書／匯出）維持上鎖，不假裝已接通。
 * LIFF ID 本身只在前端 LIFF SDK 初始化時使用，不影響伺服器驗證。
 */
export const LINE_CHANNEL_ID: string | null = null;

/**
 * LIFF ID：前端管理員登入頁拿它初始化 LIFF SDK（liff.init），在 LINE
 * 內開啟時自動取得 ID Token 完成登入。由 getAuthConfig 回傳給前端，
 * 不寫死在前端程式碼裡。Muse 平台版保持 null（管理頁顯示「尚未
 * 接通」、不載入 LIFF SDK，行為不變）；Vercel 版改由環境變數
 * LINE_LIFF_ID 提供（見 api/_lib/db.ts）。
 */
export const LINE_LIFF_ID: string | null = null;

/**
 * 授權管理員的 LINE 帳號清單（LINE userId，如 "Uxxxxxxxx…"）：
 * 只有在這份清單中的 LINE 帳號，通過 ID Token 驗證後才能取得管理員
 * 工作階段、查看後台全部資料。使用者提供授權管理員的 LINE userId 後
 * 填入此處；目前尚未提供，清單為空——任何 LINE 帳號都進不了後台。
 * 居士不在此清單：居士只能以申請編號查自己那一筆（未來以 LINE 登入後，
 * 只能看綁定自己 line_user_id 的申請）。
 */
export const ADMIN_LINE_USER_IDS: readonly string[] = [];

/** 管理員登入工作階段的有效期間：7 天，過期須重新以 LINE 登入。 */
export const ADMIN_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const applications = sqliteTable("applications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  applicantName: text("applicant_name").notNull(),
  /** 為自己申請（self，祈福對象即申請人本人）或代親友申請（other）。 */
  applicantRelation: text("applicant_relation", { enum: APPLICANT_RELATIONS })
    .notNull()
    .default("other"),
  recipientName: text("recipient_name").notNull(),
  cardType: text("card_type", { enum: CARD_TYPES }).notNull(),
  /** 隨機卡片抽到的款式編號（1–3）；固定款式卡片為 null。 */
  variant: integer("variant"),
  /** 申請人選定的功課（JSON 字串陣列，可複選）；地藏王菩薩卡存的是迴向方式（一項）；懺悔法門為 "[]"。 */
  practices: text("practices").notNull().default("[]"),
  /** 生日祈福卡：受理日（台北時區）換算的農曆日期，如「農曆11月初二」（月份用阿拉伯數字）；其他卡片為 null。 */
  lunarDate: text("lunar_date"),
  /** 地藏王菩薩卡專用：功課期間天數，居士自由填寫（正整數，想填幾天就填幾天）；其他卡片為 null。 */
  practiceDurationDays: integer("practice_duration_days"),
  wish: text("wish").notNull(),
  /**
   * 未來串接 LINE LIFF 時綁定用的 LINE userId 預留欄位：目前不蒐集任何
   * LINE 聯絡方式，一律為 null；日後居士以 LINE 登入綁定後寫入此欄，
   * 「我的申請」即可用它撈出同一批申請與功課記錄。
   */
  lineUserId: text("line_user_id"),
  status: text("status", { enum: STATUSES }).notNull().default("received"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * 功課記錄：每筆申請的每個功課項目一列，只記「是否完成」與「完成日期」，
 * 不記遍數、不記次數。功課默認居士已經完成：送出申請時即建列並標記
 * 已完成，完成日期為送件當天（台北時區），居士與管理員都不用打勾；
 * 後台統計與小秘書因此直接以全部完成計算。以申請編號
 * （application_code）為鍵，管理員後台與居士查詢頁共用同一批記錄；
 * 未來串接 LINE LIFF 時，居士登入綁定 applications.line_user_id 後，
 * 「我的申請」以申請編號即可接上同一筆記錄。
 * 地藏王菩薩卡的功課固定為「滅定業真言」一項（applications.practices 存的
 * 是迴向方式，不是功課本體）；懺悔法門沒有功課，不建列。
 */
export const practiceProgress = sqliteTable("practice_progress", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** 申請編號（applications.code），本表的查詢鍵。 */
  applicationCode: text("application_code").notNull(),
  /** 功課項目名稱，如「地藏經一部」。 */
  practice: text("practice").notNull(),
  completed: integer("completed", { mode: "boolean" }).notNull().default(false),
  /** 完成日期（YYYY-MM-DD）：送出申請當天（台北時區）自動記錄；舊資料補標時用該筆申請的送件日期。 */
  completedDate: text("completed_date"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * 管理員登入工作階段：管理員以 LINE 登入、伺服器驗證 ID Token 並比對
 * ADMIN_LINE_USER_IDS 授權清單通過後，才建立一列。資料庫只存 token 的
 * SHA-256 雜湊（原始 token 只回傳給管理員的瀏覽器），後台每個管理
 * action 都先以 token 雜湊查本表並檢查未過期，才放行讀寫全部資料。
 * 登出或過期即刪除／失效。居士不建立工作階段：居士以申請編號查詢
 * 自己那一筆申請與功課記錄，不經過本表。
 */
export const adminSessions = sqliteTable("admin_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** 登入 token 的 SHA-256 雜湊（hex）；原始 token 不入庫。 */
  tokenHash: text("token_hash").notNull().unique(),
  /** 登入管理員的 LINE userId（必在授權清單中）。 */
  lineUserId: text("line_user_id").notNull(),
  /** LINE 顯示名稱（ID Token 的 name），僅供後台顯示「目前登入者」。 */
  displayName: text("display_name"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

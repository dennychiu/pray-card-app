/**
 * Vercel 部署版的資料層：Neon Postgres（drizzle-orm/pg-core）。
 *
 * 與 Muse 平台版的 `server/src/schema.ts`（SQLite）欄位結構一一對應，
 * 表格建立 SQL 在 `vercel/schema.sql`。連線字串只從環境變數 DATABASE_URL
 * 讀取，不寫死在程式碼裡；未設定時直接報錯，不會假裝連上。
 *
 * 本檔案只供 Vercel 的 serverless function（api/actions.ts）使用，
 * Muse 平台版仍走 server/src/ 的 SQLite 實作，兩邊互不影響。
 */
import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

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

/* ---------------- 授權：管理員 LINE 登入（環境變數版） ---------------- */

/**
 * LINE Login 的 Channel ID、LIFF ID 與授權管理員清單改由環境變數
 * 提供（Vercel 專案設定 → Environment Variables），不再寫死在程式
 * 碼裡：
 * - LINE_CHANNEL_ID：新 LIFF 所屬 Login Channel 的 Channel ID。
 * - LINE_LIFF_ID：LIFF ID（如 1234567890-AbCdEfGh），由 getAuthConfig
 *   回傳給前端做 liff.init，不寫死在前端程式碼裡。
 * - ADMIN_LINE_USER_IDS：授權管理員的 LINE userId，多個以逗號分隔。
 * Channel ID 或 LIFF ID 任一未設定時：管理頁顯示登入未接通、沒有
 * 任何帳號能進後台。
 */
export const LINE_CHANNEL_ID: string | null = process.env.LINE_CHANNEL_ID?.trim()
  ? process.env.LINE_CHANNEL_ID.trim()
  : null;

export const LINE_LIFF_ID: string | null = process.env.LINE_LIFF_ID?.trim()
  ? process.env.LINE_LIFF_ID.trim()
  : null;

export const ADMIN_LINE_USER_IDS: readonly string[] = (process.env.ADMIN_LINE_USER_IDS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter((s) => s.length > 0);

/** 管理員登入工作階段的有效期間：7 天，過期須重新以 LINE 登入。 */
export const ADMIN_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/* ---------------- 資料表（Postgres 版，欄位與 SQLite 版相同） ---------------- */

export const applications = pgTable("applications", {
  id: serial("id").primaryKey(),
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
  /** 未來串接 LINE LIFF 時綁定用的 LINE userId 預留欄位；目前一律為 null。 */
  lineUserId: text("line_user_id"),
  status: text("status", { enum: STATUSES }).notNull().default("received"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * 功課記錄：每筆申請的每個功課項目一列，只記「是否完成」與「完成日期」，
 * 不記遍數、不記次數。功課默認居士已經完成：送出申請時即建列並標記
 * 已完成，完成日期為送件當天（台北時區），不用打勾。以申請編號
 * （application_code）為鍵。
 */
export const practiceProgress = pgTable("practice_progress", {
  id: serial("id").primaryKey(),
  /** 申請編號（applications.code），本表的查詢鍵。 */
  applicationCode: text("application_code").notNull(),
  /** 功課項目名稱，如「地藏經一部」。 */
  practice: text("practice").notNull(),
  completed: boolean("completed").notNull().default(false),
  /** 完成日期（YYYY-MM-DD）：送出申請當天（台北時區）自動記錄；舊資料補標時用該筆申請的送件日期。 */
  completedDate: text("completed_date"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * 管理員登入工作階段：只存 token 的 SHA-256 雜湊，原始 token 不入庫。
 * 登出或過期即刪除／失效。
 */
export const adminSessions = pgTable("admin_sessions", {
  id: serial("id").primaryKey(),
  /** 登入 token 的 SHA-256 雜湊（hex）；原始 token 不入庫。 */
  tokenHash: text("token_hash").notNull().unique(),
  /** 登入管理員的 LINE userId（必在授權清單中）。 */
  lineUserId: text("line_user_id").notNull(),
  /** LINE 顯示名稱（ID Token 的 name），僅供後台顯示「目前登入者」。 */
  displayName: text("display_name"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$defaultFn(() => new Date()),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
});

export const pgSchema = { applications, practiceProgress, adminSessions };
export type Db = NeonHttpDatabase<typeof pgSchema>;

let cachedDb: Db | null = null;

/**
 * 取得資料庫連線：DATABASE_URL 只從環境變數讀（Vercel 專案設定或本機
 * .env.local），格式為 Neon 的 pooled 連線字串
 * （postgresql://…-pooler.…neon.tech/… ?sslmode=require）。
 * 未設定時直接拋出可讀錯誤，不會默默連到別的地方。
 */
export function getDb(): Db {
  if (cachedDb) return cachedDb;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "資料庫尚未設定：環境變數 DATABASE_URL 未設定，請在 Vercel 專案的 Settings → Environment Variables 加入 Neon 連線字串後重新部署。",
    );
  }
  // 格式把關：值必須是 postgresql:// 連線字串本身。若誤貼成其他文字
  // （例如 Neon CLI 指令或其他說明文字），neon() 只會拋出難懂的
  // 「not a valid URL」，前端又會被統一遮罩成一般錯誤訊息，無從判斷；
  // 這裡先驗格式並給可讀的修正指引（不外露設定值本身）。
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }
  if (!parsed || (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:")) {
    throw new Error(
      "資料庫設定格式不正確：環境變數 DATABASE_URL 的內容不是 Postgres 連線字串。請到 Vercel 專案 Settings → Environment Variables，把它改成 Neon 主控台 Connection Details 的 pooled 連線字串（postgresql:// 開頭），再重新部署。",
    );
  }
  cachedDb = drizzle(neon(url), { schema: pgSchema });
  return cachedDb;
}

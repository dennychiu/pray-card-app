/**
 * Vercel 部署版的後端動作：與 Muse 平台版 `server/src/actions.ts` 邏輯
 * 一一對應（同樣的請求驗證、同樣的授權把關、同樣的回傳形狀），差別只有
 * 資料庫改連 Neon Postgres（見 ./db.ts），以及沒有 Muse 平台的
 * ctx.invalidateQueries（前端改以自己的查詢失效機制處理；本函式庫的
 * 回傳格式 { data } 與平台版相同，前端程式碼不需改）。
 *
 * 錯誤一律 throw Error（訊息即使用者會看到的文字）；請求欄位驗證失敗
 * 拋出 ZodError，由 api/actions.ts 轉成與平台版相同的
 * 「invalid args: <issues JSON>」格式，前端顯示的欄位錯誤訊息一致。
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { Solar } from "lunar-javascript";
import { z } from "zod";
import {
  ADMIN_LINE_USER_IDS,
  ADMIN_SESSION_TTL_MS,
  CARD_PRACTICES,
  CARD_TYPES,
  LINE_CHANNEL_ID,
  LINE_LIFF_ID,
  PRACTICE_MODES,
  RANDOM_CARD_TYPES,
  REPENTANCE_OPEN_DAYS,
  STATUSES,
  adminSessions,
  applications,
  getDb,
  practiceProgress,
  type CardType,
} from "./db.js";

const practiceProgressShape = z.object({
  id: z.number(),
  practice: z.string(),
  completed: z.boolean(),
  completedDate: z.string().nullable(),
});

const applicationShape = z.object({
  id: z.number(),
  code: z.string(),
  applicantName: z.string(),
  applicantRelation: z.enum(["self", "other"]),
  recipientName: z.string(),
  cardType: z.enum(CARD_TYPES),
  variant: z.number().nullable(),
  practices: z.array(z.string()),
  progress: z.array(practiceProgressShape),
  lunarDate: z.string().nullable(),
  practiceDurationDays: z.number().nullable(),
  wish: z.string(),
  status: z.enum(STATUSES),
  created_at: z.string(),
  updated_at: z.string(),
});

type ApplicationRow = typeof applications.$inferSelect;
type PracticeProgressRow = typeof practiceProgress.$inferSelect;
type Application = z.infer<typeof applicationShape>;

/**
 * 一筆申請要建檔的功課項目：多數卡片就是申請時所選的功課；
 * 地藏王菩薩卡的 practices 存的是迴向方式，功課本體固定為「滅定業真言」一項；
 * 懺悔法門 practices 為空陣列，自然不建列。
 */
function practiceItemsFor(cardType: CardType, practices: string[]): string[] {
  if (cardType === "ksitigarbha") return ["滅定業真言"];
  return practices;
}

function toProgressShape(row: PracticeProgressRow): z.infer<typeof practiceProgressShape> {
  return {
    id: row.id,
    practice: row.practice,
    completed: row.completed,
    completedDate: row.completedDate,
  };
}

function parsePractices(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((p): p is string => typeof p === "string");
    }
  } catch {
    // 舊資料若不是 JSON 陣列，整串視為單一項目。
    if (raw) return [raw];
  }
  return [];
}

function toShape(row: ApplicationRow, progress: PracticeProgressRow[] = []): Application {
  return {
    id: row.id,
    code: row.code,
    applicantName: row.applicantName,
    applicantRelation: row.applicantRelation,
    recipientName: row.recipientName,
    cardType: row.cardType,
    variant: row.variant,
    practices: parsePractices(row.practices),
    progress: progress.map(toProgressShape),
    lunarDate: row.lunarDate,
    practiceDurationDays: row.practiceDurationDays ?? null,
    wish: row.wish,
    status: row.status,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

/** 依申請編號批次取回功課記錄，組成 code → 記錄列 的對照（保持建檔順序）。 */
async function progressByCode(
  codes: string[],
): Promise<Map<string, PracticeProgressRow[]>> {
  const map = new Map<string, PracticeProgressRow[]>();
  if (codes.length === 0) return map;
  const db = getDb();
  const rows = await db
    .select()
    .from(practiceProgress)
    .where(inArray(practiceProgress.applicationCode, codes))
    .orderBy(practiceProgress.id);
  for (const row of rows) {
    const list = map.get(row.applicationCode) ?? [];
    list.push(row);
    map.set(row.applicationCode, list);
  }
  return map;
}

/** 台北時區今天是幾號，用來判斷懺悔法門是否在每月 1–10 日開放期間。 */
function taipeiDayOfMonth(now = new Date()): number {
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    day: "numeric",
  }).format(now);
  return Number(day);
}

function isRepentanceOpen(now = new Date()): boolean {
  const day = taipeiDayOfMonth(now);
  return day >= REPENTANCE_OPEN_DAYS.from && day <= REPENTANCE_OPEN_DAYS.to;
}

/**
 * 生日祈福卡依「送件日期所對應的農曆日期」辦理：以台北時區的受理日期
 * 換算農曆，回傳如「農曆11月初二」的字串，列在祈福卡上。
 * 月份一律用阿拉伯數字（1–12），不用冬月、臘月等傳統月名。
 */
function taipeiLunarDateLabel(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  const lunar = Solar.fromYmdHms(
    get("year"),
    get("month"),
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  ).getLunar();
  // getMonth() 在閏月時為負數，取絕對值即月份數字。
  return `農曆${Math.abs(lunar.getMonth())}月${lunar.getDayInChinese()}`;
}

/**
 * 台北時區的日期（YYYY-MM-DD）：功課完成日期用送件當天，與農曆日期
 * 同一個送件日期基準（同一個 submittedAt 換算），不另外取時間。
 */
function taipeiDateISO(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/* ---------------- 授權：管理員 LINE 登入與工作階段 ---------------- */

const ADMIN_UNAUTHORIZED_MSG =
  "需要管理員授權：請先以 LINE 登入，且登入的 LINE 帳號須在授權管理員清單中。";

/** 管理 action 共用的必填欄位：管理員登入後取得的工作階段 token。 */
const adminTokenField = z.string().min(1, ADMIN_UNAUTHORIZED_MSG).max(200);

async function sha256Hex(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * 驗證管理員工作階段：以 token 雜湊查 admin_sessions 並檢查未過期。
 * 後台所有管理 action 都先呼叫本函式；沒有有效工作階段一律拒絕。
 */
async function requireAdmin(adminToken: string) {
  const db = getDb();
  const tokenHash = await sha256Hex(adminToken);
  const [session] = await db
    .select()
    .from(adminSessions)
    .where(eq(adminSessions.tokenHash, tokenHash))
    .limit(1);
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    if (session) {
      await db.delete(adminSessions).where(eq(adminSessions.id, session.id));
    }
    throw new Error(ADMIN_UNAUTHORIZED_MSG);
  }
  return session;
}

/* ---------------- 各 action 的實作（與平台版同名、同行為） ---------------- */

const handlers = {
  async getAuthConfig(
    _args: unknown,
  ): Promise<{ liffReady: boolean; liffId: string | null; adminCount: number }> {
    z.object({}).parse(_args ?? {});
    return {
      // Channel ID（後端驗證用）與 LIFF ID（前端 liff.init 用）都設定
      // 好才算接通；缺任一支，管理頁維持顯示「尚未接通」。
      liffReady: LINE_CHANNEL_ID != null && LINE_LIFF_ID != null,
      liffId: LINE_LIFF_ID,
      adminCount: ADMIN_LINE_USER_IDS.length,
    };
  },

  async verifyLineAdmin(
    rawArgs: unknown,
  ): Promise<
    | { authorized: true; token: string; displayName: string | null }
    | { authorized: false; lineUserId: string; displayName: string | null }
  > {
    const args = z
      .object({ idToken: z.string().trim().min(1, "缺少 LINE ID Token").max(4096) })
      .parse(rawArgs);
    const channelId = LINE_CHANNEL_ID;
    if (!channelId) {
      throw new Error(
        "LINE 登入尚未接通：等新的 LIFF 做好並提供 Channel ID 完成設定後，管理員才能用 LINE 登入。",
      );
    }
    let payload: {
      sub?: unknown;
      aud?: unknown;
      iss?: unknown;
      exp?: unknown;
      name?: unknown;
    };
    try {
      const res = await fetch("https://api.line.me/oauth2/v2.1/verify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          id_token: args.idToken,
          client_id: channelId,
        }),
      });
      if (!res.ok) throw new Error("verify failed");
      payload = (await res.json()) as typeof payload;
    } catch {
      throw new Error("LINE 登入驗證失敗：ID Token 無效或已過期，請重新登入後再試。");
    }
    const lineUserId = typeof payload.sub === "string" ? payload.sub : "";
    const expMs = typeof payload.exp === "number" ? payload.exp * 1000 : 0;
    if (
      payload.iss !== "https://access.line.me" ||
      payload.aud !== channelId ||
      !lineUserId ||
      expMs <= Date.now()
    ) {
      throw new Error("LINE 登入驗證失敗：ID Token 無效或已過期，請重新登入後再試。");
    }
    const displayName = typeof payload.name === "string" ? payload.name : null;
    if (!ADMIN_LINE_USER_IDS.includes(lineUserId)) {
      // ID Token 已驗證通過，帳號身分確定；把 userId 回給登入頁顯示，
      // 管理員本人可複製去加入授權清單，不必再猜自己的 userId。
      return { authorized: false, lineUserId, displayName };
    }
    const token = `${globalThis.crypto.randomUUID()}${globalThis.crypto.randomUUID()}`;
    const now = new Date();
    const db = getDb();
    await db.insert(adminSessions).values({
      tokenHash: await sha256Hex(token),
      lineUserId,
      displayName,
      createdAt: now,
      expiresAt: new Date(now.getTime() + ADMIN_SESSION_TTL_MS),
    });
    return { authorized: true, token, displayName };
  },

  async adminSessionStatus(
    rawArgs: unknown,
  ): Promise<{ authenticated: boolean; displayName: string | null }> {
    const args = z.object({ token: z.string().max(200).default("") }).parse(rawArgs ?? {});
    if (!args.token) return { authenticated: false, displayName: null };
    const db = getDb();
    const tokenHash = await sha256Hex(args.token);
    const [session] = await db
      .select()
      .from(adminSessions)
      .where(eq(adminSessions.tokenHash, tokenHash))
      .limit(1);
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      if (session) {
        await db.delete(adminSessions).where(eq(adminSessions.id, session.id));
      }
      return { authenticated: false, displayName: null };
    }
    return { authenticated: true, displayName: session.displayName };
  },

  async adminLogout(rawArgs: unknown): Promise<{ ok: true }> {
    const args = z.object({ token: z.string().max(200).default("") }).parse(rawArgs ?? {});
    if (args.token) {
      const db = getDb();
      const tokenHash = await sha256Hex(args.token);
      await db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
    }
    return { ok: true };
  },

  async submitApplication(rawArgs: unknown) {
    const args = z
      .object({
        applicantName: z.string().trim().min(1, "請填寫申請人稱呼").max(30),
        applicantRelation: z.enum(["self", "other"]),
        recipientName: z.string().trim().max(30).default(""),
        cardType: z.enum(CARD_TYPES),
        practices: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
        // 地藏王菩薩卡專用：功課期間天數，自由填寫正整數（1–999 天）；其他卡傳 null。
        practiceDurationDays: z
          .number()
          .int("功課期間天數請填整數")
          .min(1, "功課期間天數至少 1 天")
          .max(999, "功課期間天數最多 999 天")
          .nullable()
          .default(null),
        // 祈願內容為選填，不填也可送出（存為空字串）。
        wish: z.string().trim().max(120).default(""),
      })
      .parse(rawArgs);
    if (args.cardType === "repentance" && !isRepentanceOpen()) {
      throw new Error("懺悔法門每月 1 日至 10 日開放申請，目前不在開放期間。");
    }
    // 故亡親友祈福卡的祈福對象是故亡者，不會有「為自己」的情形，一律視為代親友申請。
    const applicantRelation =
      args.cardType === "deceased" ? "other" : args.applicantRelation;
    // 為自己申請時，祈福對象就是申請人本人。
    const recipientName =
      applicantRelation === "self" ? args.applicantName : args.recipientName;
    if (!recipientName) {
      throw new Error("請填寫祈福對象稱呼。");
    }
    const mode = PRACTICE_MODES[args.cardType];
    const options = CARD_PRACTICES[args.cardType];
    let practices: string[] = [];
    if (mode === "multiple") {
      const chosen = [...new Set(args.practices)];
      if (chosen.length === 0) {
        throw new Error("請至少選擇一項功課。");
      }
      if (chosen.some((p) => !options.includes(p))) {
        throw new Error("所選功課不在這張卡的功課選項中。");
      }
      // 依卡片說明的順序儲存，顯示時順序一致。
      practices = options.filter((o) => chosen.includes(o));
    } else if (mode === "single") {
      const chosen = args.practices[0];
      if (args.practices.length !== 1 || !chosen || !options.includes(chosen)) {
        throw new Error("請選擇迴向方式（自行迴向或交給當家師父迴向）。");
      }
      practices = [chosen];
    }
    // 地藏王菩薩卡：功課期間天數由居士自由填寫，必填正整數；其他卡一律不存（null）。
    let practiceDurationDays: number | null = null;
    if (args.cardType === "ksitigarbha") {
      if (args.practiceDurationDays == null) {
        throw new Error("請填寫功課期間天數。");
      }
      practiceDurationDays = args.practiceDurationDays;
    }
    const variant = RANDOM_CARD_TYPES.includes(args.cardType)
      ? Math.floor(Math.random() * 3) + 1
      : null;
    // 送件時刻只取一次：農曆日期與功課完成日期共用同一個送件日期基準。
    const submittedAt = new Date();
    const lunarDate =
      args.cardType === "birthday" ? taipeiLunarDateLabel(submittedAt) : null;
    const db = getDb();
    // Neon HTTP 驅動不支援多語句交易：先以暫時編號建檔，再以流水號組成正式
    // 申請編號（與平台版相同作法）；功課記錄接著以正式編號建列。
    const [inserted] = await db
      .insert(applications)
      .values({
        code: "PENDING",
        applicantName: args.applicantName,
        applicantRelation,
        recipientName,
        cardType: args.cardType,
        variant,
        practices: JSON.stringify(practices),
        lunarDate,
        practiceDurationDays,
        wish: args.wish,
        status: "received",
      })
      .returning();
    if (!inserted) throw new Error("申請送出失敗，請稍後再試。");
    const now = new Date();
    const code = `QF-${now.getFullYear()}-${String(inserted.id).padStart(4, "0")}`;
    await db.update(applications).set({ code }).where(eq(applications.id, inserted.id));
    // 依所選功課自動建檔功課記錄（每項一列），以申請編號為鍵。
    // 功課默認居士已經完成：送出申請就直接標記已完成，完成日期為
    // 送件當天（台北時區，與農曆日期同一基準），不用再打勾回報。
    const items = practiceItemsFor(args.cardType, practices);
    if (items.length > 0) {
      const completedDate = taipeiDateISO(submittedAt);
      await db.insert(practiceProgress).values(
        items.map((practice) => ({
          applicationCode: code,
          practice,
          completed: true,
          completedDate,
        })),
      );
    }
    return {
      code,
      id: inserted.id,
      cardType: args.cardType,
      variant,
      practices,
      lunarDate,
      practiceDurationDays,
    };
  },

  async lookupApplications(rawArgs: unknown): Promise<{ applications: Application[] }> {
    const args = z
      .object({ keyword: z.string().trim().min(1, "請輸入申請編號").max(60) })
      .parse(rawArgs);
    const db = getDb();
    const rows = await db
      .select()
      .from(applications)
      .where(eq(applications.code, args.keyword.toUpperCase()))
      .orderBy(desc(applications.id));
    const progress = await progressByCode(rows.map((r) => r.code));
    return { applications: rows.map((r) => toShape(r, progress.get(r.code) ?? [])) };
  },

  async listApplications(rawArgs: unknown): Promise<{ applications: Application[] }> {
    const args = z
      .object({
        limit: z.number().int().positive().max(200).default(100),
        adminToken: adminTokenField,
      })
      .parse(rawArgs);
    await requireAdmin(args.adminToken);
    const db = getDb();
    const rows = await db
      .select()
      .from(applications)
      .orderBy(desc(applications.id))
      .limit(args.limit);
    const progress = await progressByCode(rows.map((r) => r.code));
    return { applications: rows.map((r) => toShape(r, progress.get(r.code) ?? [])) };
  },

  async updateStatus(rawArgs: unknown): Promise<{ ok: true }> {
    const args = z
      .object({
        id: z.number().int().positive(),
        status: z.enum(STATUSES),
        adminToken: adminTokenField,
      })
      .parse(rawArgs);
    await requireAdmin(args.adminToken);
    const db = getDb();
    await db
      .update(applications)
      .set({ status: args.status, updatedAt: new Date() })
      .where(eq(applications.id, args.id));
    return { ok: true };
  },

  async getAdminStats(rawArgs: unknown) {
    const args = z.object({ adminToken: adminTokenField }).parse(rawArgs);
    await requireAdmin(args.adminToken);
    const db = getDb();
    const apps = await db
      .select({ cardType: applications.cardType, status: applications.status })
      .from(applications);
    const progressRows = await db
      .select({ completed: practiceProgress.completed })
      .from(practiceProgress);
    const byCardMap = new Map<string, number>();
    for (const ct of CARD_TYPES) byCardMap.set(ct, 0);
    const byStatusMap = new Map<string, number>();
    for (const s of STATUSES) byStatusMap.set(s, 0);
    for (const a of apps) {
      byCardMap.set(a.cardType, (byCardMap.get(a.cardType) ?? 0) + 1);
      byStatusMap.set(a.status, (byStatusMap.get(a.status) ?? 0) + 1);
    }
    const practiceTotal = progressRows.length;
    const practiceCompleted = progressRows.filter((r) => r.completed).length;
    const completionRate =
      practiceTotal === 0 ? 0 : Math.round((practiceCompleted / practiceTotal) * 1000) / 10;
    return {
      total: apps.length,
      byCard: CARD_TYPES.map((cardType) => ({ cardType, count: byCardMap.get(cardType) ?? 0 })),
      byStatus: STATUSES.map((status) => ({ status, count: byStatusMap.get(status) ?? 0 })),
      practiceTotal,
      practiceCompleted,
      completionRate,
    };
  },

  async getPracticeStats(rawArgs: unknown) {
    const args = z.object({ adminToken: adminTokenField }).parse(rawArgs);
    await requireAdmin(args.adminToken);
    const db = getDb();
    const apps = await db.select().from(applications).orderBy(desc(applications.id));
    const progressMap = await progressByCode(apps.map((a) => a.code));
    const practiceMap = new Map<string, { total: number; completed: number }>();
    const cardMap = new Map<string, { total: number; completed: number }>();
    for (const ct of CARD_TYPES) cardMap.set(ct, { total: 0, completed: 0 });
    let totalPractices = 0;
    let completedPractices = 0;
    const unfinished: {
      code: string;
      recipientName: string;
      applicantName: string;
      cardType: CardType;
      unfinishedPractices: string[];
      totalPractices: number;
      completedPractices: number;
      practiceDurationDays: number | null;
    }[] = [];
    for (const app of apps) {
      const prog = progressMap.get(app.code) ?? [];
      if (prog.length === 0) continue;
      const cardStat = cardMap.get(app.cardType) ?? { total: 0, completed: 0 };
      let appCompleted = 0;
      const appUnfinished: string[] = [];
      for (const p of prog) {
        totalPractices++;
        if (p.completed) completedPractices++;
        const entry = practiceMap.get(p.practice) ?? { total: 0, completed: 0 };
        entry.total++;
        if (p.completed) entry.completed++;
        practiceMap.set(p.practice, entry);
        cardStat.total++;
        if (p.completed) {
          cardStat.completed++;
          appCompleted++;
        } else {
          appUnfinished.push(p.practice);
        }
      }
      cardMap.set(app.cardType, cardStat);
      if (appUnfinished.length > 0) {
        unfinished.push({
          code: app.code,
          recipientName: app.recipientName,
          applicantName: app.applicantName,
          cardType: app.cardType,
          unfinishedPractices: appUnfinished,
          totalPractices: prog.length,
          completedPractices: appCompleted,
          practiceDurationDays: app.practiceDurationDays ?? null,
        });
      }
    }
    const byPractice = [...practiceMap.entries()]
      .map(([practice, v]) => ({
        practice,
        total: v.total,
        completed: v.completed,
        incomplete: v.total - v.completed,
        rate: v.total === 0 ? 0 : Math.round((v.completed / v.total) * 1000) / 10,
      }))
      .sort((a, b) => b.total - a.total);
    const byCard = CARD_TYPES.map((cardType) => {
      const v = cardMap.get(cardType) ?? { total: 0, completed: 0 };
      return {
        cardType,
        total: v.total,
        completed: v.completed,
        incomplete: v.total - v.completed,
        rate: v.total === 0 ? 0 : Math.round((v.completed / v.total) * 1000) / 10,
      };
    });
    return { byPractice, byCard, unfinished, totalPractices, completedPractices };
  },

  async exportApplications(rawArgs: unknown): Promise<{ applications: Application[] }> {
    const args = z.object({ adminToken: adminTokenField }).parse(rawArgs);
    await requireAdmin(args.adminToken);
    const db = getDb();
    const rows = await db.select().from(applications).orderBy(desc(applications.id));
    const progress = await progressByCode(rows.map((r) => r.code));
    return { applications: rows.map((r) => toShape(r, progress.get(r.code) ?? [])) };
  },

  async updatePracticeProgress(rawArgs: unknown) {
    const args = z
      .object({
        code: z.string().trim().min(1, "請輸入申請編號").max(60),
        progressId: z.number().int().positive(),
        completed: z.boolean(),
        // 完成日期 YYYY-MM-DD；未完成或未填日期時傳 null。
        completedDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "完成日期格式不正確")
          .nullable()
          .default(null),
        // 管理員路徑專用：後台呼叫時必帶並先驗證；居士自報時不帶（以申請編號為憑）。
        adminToken: z.string().max(200).nullable().default(null),
      })
      .parse(rawArgs);
    if (args.adminToken) {
      await requireAdmin(args.adminToken);
    }
    const db = getDb();
    const code = args.code.toUpperCase();
    const [existing] = await db
      .select()
      .from(practiceProgress)
      .where(
        and(
          eq(practiceProgress.id, args.progressId),
          eq(practiceProgress.applicationCode, code),
        ),
      )
      .limit(1);
    if (!existing) {
      throw new Error("找不到這筆功課記錄，請重新查詢後再試。");
    }
    const [updated] = await db
      .update(practiceProgress)
      .set({
        completed: args.completed,
        // 取消完成時一併清除完成日期。
        completedDate: args.completed ? args.completedDate : null,
        updatedAt: new Date(),
      })
      .where(eq(practiceProgress.id, args.progressId))
      .returning();
    if (!updated) throw new Error("功課記錄更新失敗，請稍後再試。");
    return { progress: toProgressShape(updated) };
  },
} as const;

export type ActionName = keyof typeof handlers;

/** 依名稱分派 action；未知名稱直接報錯，不會默默成功。 */
export async function handleAction(name: string, args: unknown): Promise<unknown> {
  const handler = (handlers as Record<string, ((a: unknown) => Promise<unknown>) | undefined>)[
    name
  ];
  if (!handler) {
    throw new Error(`未知的操作：${name}`);
  }
  return handler(args ?? {});
}

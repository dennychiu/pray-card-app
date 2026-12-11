import {
defineAction,
z,
type ActionsModule,
type Ctx,
} from "@hatch/space-sdk";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Solar } from "lunar-javascript";
import * as schema from "./schema";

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
  applicantRelation: z.enum(schema.APPLICANT_RELATIONS),
  recipientName: z.string(),
  cardType: z.enum(schema.CARD_TYPES),
  variant: z.number().nullable(),
  practices: z.array(z.string()),
  /** 功課記錄（每項一列：完成打勾＋完成日期），以申請編號為鍵。 */
  progress: z.array(practiceProgressShape),
  lunarDate: z.string().nullable(),
  practiceDurationDays: z.number().nullable(),
  wish: z.string(),
  status: z.enum(schema.STATUSES),
  created_at: z.string(),
  updated_at: z.string(),
});

type ApplicationRow = typeof schema.applications.$inferSelect;
type PracticeProgressRow = typeof schema.practiceProgress.$inferSelect;

/**
 * 一筆申請要建檔的功課項目：多數卡片就是申請時所選的功課；
 * 地藏王菩薩卡的 practices 存的是迴向方式，功課本體固定為「滅定業真言」一項；
 * 懺悔法門 practices 為空陣列，自然不建列。
 */
function practiceItemsFor(cardType: schema.CardType, practices: string[]): string[] {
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

function toShape(
  row: ApplicationRow,
  progress: PracticeProgressRow[] = [],
): z.infer<typeof applicationShape> {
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
  ctx: Ctx,
  codes: string[],
): Promise<Map<string, PracticeProgressRow[]>> {
  const map = new Map<string, PracticeProgressRow[]>();
  if (codes.length === 0) return map;
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.practiceProgress)
    .where(inArray(schema.practiceProgress.applicationCode, codes))
    .orderBy(schema.practiceProgress.id);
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
  return day >= schema.REPENTANCE_OPEN_DAYS.from && day <= schema.REPENTANCE_OPEN_DAYS.to;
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
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * 驗證管理員工作階段：以 token 雜湊查 admin_sessions 並檢查未過期。
 * 後台所有管理 action（列出全部、統計、小秘書、匯出、改狀態、管理員改功課）
 * 都先呼叫本函式；沒有有效工作階段一律拒絕，不只靠前端隱藏。
 */
async function requireAdmin(ctx: Ctx, adminToken: string) {
  const db = ctx.db<typeof schema>();
  const tokenHash = await sha256Hex(adminToken);
  const [session] = await db
    .select()
    .from(schema.adminSessions)
    .where(eq(schema.adminSessions.tokenHash, tokenHash))
    .limit(1);
  if (!session || session.expiresAt.getTime() <= Date.now()) {
    if (session) {
      await db
        .delete(schema.adminSessions)
        .where(eq(schema.adminSessions.id, session.id));
    }
    throw new Error(ADMIN_UNAUTHORIZED_MSG);
  }
  return session;
}

/**
 * 管理員 LINE 登入的結果：授權通過回工作階段 token；ID Token 驗證
 * 通過但帳號不在授權管理員清單中時，回該帳號已驗證的 LINE userId，
 * 讓登入頁直接顯示（供複製去加入授權清單），而不是只丟錯誤訊息。
 * userId 只回給剛以該帳號完成 LINE 登入的人本人。
 */
const verifyLineAdminResponse = z.union([
  z.object({
    authorized: z.literal(true),
    token: z.string(),
    displayName: z.string().nullable(),
  }),
  z.object({
    authorized: z.literal(false),
    lineUserId: z.string(),
    displayName: z.string().nullable(),
  }),
]);

const submitResponse = z.object({
  code: z.string(),
  id: z.number(),
  cardType: z.enum(schema.CARD_TYPES),
  variant: z.number().nullable(),
  practices: z.array(z.string()),
  lunarDate: z.string().nullable(),
  practiceDurationDays: z.number().nullable(),
});

export const Actions = {
  getAuthConfig: defineAction({
    description: "取得登入接通狀態（唯讀）：LINE 登入是否已設定 Channel ID 與 LIFF ID、LIFF ID 本身（供前端 liff.init，未設定為 null）、授權管理員人數，供管理頁登入區顯示「等 LIFF 接通」或 LIFF 自動登入。",
    request: z.object({}),
    response: z.object({
      liffReady: z.boolean(),
      liffId: z.string().nullable(),
      adminCount: z.number(),
    }),
    async handler(): Promise<{
      liffReady: boolean;
      liffId: string | null;
      adminCount: number;
    }> {
      return {
        // Channel ID（後端驗證用）與 LIFF ID（前端初始化用）都設定好，
        // 才算接通；缺任一支，管理頁維持顯示「尚未接通」。
        liffReady: schema.LINE_CHANNEL_ID != null && schema.LINE_LIFF_ID != null,
        liffId: schema.LINE_LIFF_ID,
        adminCount: schema.ADMIN_LINE_USER_IDS.length,
      };
    },
  }),

  verifyLineAdmin: defineAction({
    description: "管理員 LINE 登入：向 LINE 官方端點驗證 ID Token（簽發者、Channel ID、效期），再比對授權管理員 LINE 帳號清單，通過才建立登入工作階段並回傳 token；帳號不在授權清單中時回傳該帳號的 LINE userId 供登入頁顯示複製；Channel ID 未設定（LIFF 未接通）時直接回報未接通。",
    request: z.object({
      idToken: z.string().trim().min(1, "缺少 LINE ID Token").max(4096),
    }),
    response: verifyLineAdminResponse,
    async handler(
      ctx,
      args,
    ): Promise<z.infer<typeof verifyLineAdminResponse>> {
      const channelId = schema.LINE_CHANNEL_ID;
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
        throw new Error(
          "LINE 登入驗證失敗：ID Token 無效或已過期，請重新登入後再試。",
        );
      }
      const lineUserId = typeof payload.sub === "string" ? payload.sub : "";
      const expMs = typeof payload.exp === "number" ? payload.exp * 1000 : 0;
      if (
        payload.iss !== "https://access.line.me" ||
        payload.aud !== channelId ||
        !lineUserId ||
        expMs <= Date.now()
      ) {
        throw new Error(
          "LINE 登入驗證失敗：ID Token 無效或已過期，請重新登入後再試。",
        );
      }
      const displayName = typeof payload.name === "string" ? payload.name : null;
      if (!schema.ADMIN_LINE_USER_IDS.includes(lineUserId)) {
        // ID Token 已驗證通過，帳號身分確定；把 userId 回給登入頁顯示，
        // 管理員本人可複製去加入授權清單，不必再猜自己的 userId。
        return { authorized: false, lineUserId, displayName };
      }
      const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
      const now = new Date();
      const db = ctx.db<typeof schema>();
      await db.insert(schema.adminSessions).values({
        tokenHash: await sha256Hex(token),
        lineUserId,
        displayName,
        createdAt: now,
        expiresAt: new Date(now.getTime() + schema.ADMIN_SESSION_TTL_MS),
      });
      return { authorized: true, token, displayName };
    },
  }),

  adminSessionStatus: defineAction({
    description: "檢查管理員工作階段 token 是否仍有效（唯讀），供管理頁決定顯示登入閘門或後台內容。",
    request: z.object({ token: z.string().max(200).default("") }),
    response: z.object({
      authenticated: z.boolean(),
      displayName: z.string().nullable(),
    }),
    async handler(
      ctx,
      args,
    ): Promise<{ authenticated: boolean; displayName: string | null }> {
      if (!args.token) return { authenticated: false, displayName: null };
      const db = ctx.db<typeof schema>();
      const tokenHash = await sha256Hex(args.token);
      const [session] = await db
        .select()
        .from(schema.adminSessions)
        .where(eq(schema.adminSessions.tokenHash, tokenHash))
        .limit(1);
      if (!session || session.expiresAt.getTime() <= Date.now()) {
        if (session) {
          await db
            .delete(schema.adminSessions)
            .where(eq(schema.adminSessions.id, session.id));
        }
        return { authenticated: false, displayName: null };
      }
      return { authenticated: true, displayName: session.displayName };
    },
  }),

  adminLogout: defineAction({
    description: "管理員登出：刪除該工作階段，token 立即失效。",
    request: z.object({ token: z.string().max(200).default("") }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      if (args.token) {
        const db = ctx.db<typeof schema>();
        const tokenHash = await sha256Hex(args.token);
        await db
          .delete(schema.adminSessions)
          .where(eq(schema.adminSessions.tokenHash, tokenHash));
      }
      return { ok: true };
    },
  }),

  submitApplication: defineAction({
    description: "送出一筆祈福卡申請（不蒐集聯絡方式；功課可複選、至少一項），寫入資料庫並回傳專屬申請編號；隨機款式卡片會在此抽選一款，生日祈福卡會在此換算受理日的農曆日期，懺悔法門僅每月 1–10 日受理；地藏王菩薩卡另需自由填寫功課期間天數。功課默認居士已經完成，送出即自動記錄為已完成（完成日期為送件當天），不需打勾。",
    request: z.object({
      applicantName: z.string().trim().min(1, "請填寫申請人稱呼").max(30),
      applicantRelation: z.enum(schema.APPLICANT_RELATIONS),
      recipientName: z.string().trim().max(30).default(""),
      cardType: z.enum(schema.CARD_TYPES),
      practices: z.array(z.string().trim().min(1).max(120)).max(10).default([]),
      // 地藏王菩薩卡專用：功課期間天數，自由填寫正整數（1–999 天），不限固定選項；其他卡傳 null。
      practiceDurationDays: z
        .number()
        .int("功課期間天數請填整數")
        .min(1, "功課期間天數至少 1 天")
        .max(999, "功課期間天數最多 999 天")
        .nullable()
        .default(null),
      // 祈願內容為選填，不填也可送出（存為空字串）。
      wish: z.string().trim().max(120).default(""),
    }),
    response: submitResponse,
    async handler(ctx, args): Promise<z.infer<typeof submitResponse>> {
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
      const mode = schema.PRACTICE_MODES[args.cardType];
      const options = schema.CARD_PRACTICES[args.cardType];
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
      const variant = schema.RANDOM_CARD_TYPES.includes(args.cardType)
        ? Math.floor(Math.random() * 3) + 1
        : null;
      // 送件時刻只取一次：農曆日期與功課完成日期共用同一個送件日期基準。
      const submittedAt = new Date();
      const lunarDate =
        args.cardType === "birthday" ? taipeiLunarDateLabel(submittedAt) : null;
      const db = ctx.db<typeof schema>();
      const [inserted] = await db
        .insert(schema.applications)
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
      await db
        .update(schema.applications)
        .set({ code })
        .where(eq(schema.applications.id, inserted.id));
      // 依所選功課自動建檔功課記錄（每項一列），以申請編號為鍵。
      // 功課默認居士已經完成：送出申請就直接標記已完成，完成日期為
      // 送件當天（台北時區，與農曆日期同一基準），不用再打勾回報。
      const items = practiceItemsFor(args.cardType, practices);
      if (items.length > 0) {
        const completedDate = taipeiDateISO(submittedAt);
        await db.insert(schema.practiceProgress).values(
          items.map((practice) => ({
            applicationCode: code,
            practice,
            completed: true,
            completedDate,
          })),
        );
      }
      ctx.invalidateQueries();
      return { code, id: inserted.id, cardType: args.cardType, variant, practices, lunarDate, practiceDurationDays };
    },
  }),

  lookupApplications: defineAction({
    description: "以申請編號查詢祈福卡申請與目前處理進度（僅接受申請編號）。",
    request: z.object({
      keyword: z.string().trim().min(1, "請輸入申請編號").max(60),
    }),
    response: z.object({ applications: z.array(applicationShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.applications)
        .where(eq(schema.applications.code, args.keyword.toUpperCase()))
        .orderBy(desc(schema.applications.id));
      const progress = await progressByCode(
        ctx,
        rows.map((r) => r.code),
      );
      return { applications: rows.map((r) => toShape(r, progress.get(r.code) ?? [])) };
    },
  }),

  listApplications: defineAction({
    description: "列出全部祈福卡申請（管理員專用，須先以 LINE 登入並通過授權驗證），最新申請在前。",
    request: z.object({
      limit: z.number().int().positive().max(200).default(100),
      adminToken: adminTokenField,
    }),
    response: z.object({ applications: z.array(applicationShape) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.applications)
        .orderBy(desc(schema.applications.id))
        .limit(args.limit);
      const progress = await progressByCode(
        ctx,
        rows.map((r) => r.code),
      );
      return { applications: rows.map((r) => toShape(r, progress.get(r.code) ?? [])) };
    },
  }),

  updateStatus: defineAction({
    description: "更新一筆祈福卡申請的處理狀態（管理員專用，須授權驗證；已收到申請／祈福處理中／已完成祈福）。",
    request: z.object({
      id: z.number().int().positive(),
      status: z.enum(schema.STATUSES),
      adminToken: adminTokenField,
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.applications)
        .set({ status: args.status, updatedAt: new Date() })
        .where(eq(schema.applications.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getAdminStats: defineAction({
    description: "取得後台統計（管理員專用，須授權驗證）：總筆數、各卡片筆數、各狀態筆數、功課總項數、已完成數與完成率（唯讀，不改寫資料）。",
    request: z.object({ adminToken: adminTokenField }),
    response: z.object({
      total: z.number(),
      byCard: z.array(z.object({ cardType: z.enum(schema.CARD_TYPES), count: z.number() })),
      byStatus: z.array(z.object({ status: z.enum(schema.STATUSES), count: z.number() })),
      practiceTotal: z.number(),
      practiceCompleted: z.number(),
      completionRate: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const apps = await db
        .select({ cardType: schema.applications.cardType, status: schema.applications.status })
        .from(schema.applications);
      const progressRows = await db
        .select({ completed: schema.practiceProgress.completed })
        .from(schema.practiceProgress);
      const byCardMap = new Map<string, number>();
      for (const ct of schema.CARD_TYPES) byCardMap.set(ct, 0);
      const byStatusMap = new Map<string, number>();
      for (const s of schema.STATUSES) byStatusMap.set(s, 0);
      for (const a of apps) {
        byCardMap.set(a.cardType, (byCardMap.get(a.cardType) ?? 0) + 1);
        byStatusMap.set(a.status, (byStatusMap.get(a.status) ?? 0) + 1);
      }
      const practiceTotal = progressRows.length;
      const practiceCompleted = progressRows.filter((r) => r.completed).length;
      const completionRate = practiceTotal === 0 ? 0 : Math.round((practiceCompleted / practiceTotal) * 1000) / 10;
      return {
        total: apps.length,
        byCard: schema.CARD_TYPES.map((cardType) => ({ cardType, count: byCardMap.get(cardType) ?? 0 })),
        byStatus: schema.STATUSES.map((status) => ({ status, count: byStatusMap.get(status) ?? 0 })),
        practiceTotal,
        practiceCompleted,
        completionRate,
      };
    },
  }),

  getPracticeStats: defineAction({
    description: "小秘書功課統計（管理員專用，須授權驗證）：各功課項目完成數／未完成數／完成率、各卡片功課完成情況、未完成居士清單（唯讀）。",
    request: z.object({ adminToken: adminTokenField }),
    response: z.object({
      byPractice: z.array(
        z.object({
          practice: z.string(),
          total: z.number(),
          completed: z.number(),
          incomplete: z.number(),
          rate: z.number(),
        }),
      ),
      byCard: z.array(
        z.object({
          cardType: z.enum(schema.CARD_TYPES),
          total: z.number(),
          completed: z.number(),
          incomplete: z.number(),
          rate: z.number(),
        }),
      ),
      unfinished: z.array(
        z.object({
          code: z.string(),
          recipientName: z.string(),
          applicantName: z.string(),
          cardType: z.enum(schema.CARD_TYPES),
          unfinishedPractices: z.array(z.string()),
          totalPractices: z.number(),
          completedPractices: z.number(),
          practiceDurationDays: z.number().nullable(),
        }),
      ),
      totalPractices: z.number(),
      completedPractices: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const apps = await db.select().from(schema.applications).orderBy(desc(schema.applications.id));
      const progressMap = await progressByCode(ctx, apps.map((a) => a.code));
      // byPractice
      const practiceMap = new Map<string, { total: number; completed: number }>();
      // byCard
      const cardMap = new Map<string, { total: number; completed: number }>();
      for (const ct of schema.CARD_TYPES) cardMap.set(ct, { total: 0, completed: 0 });
      let totalPractices = 0;
      let completedPractices = 0;
      const unfinished: {
        code: string;
        recipientName: string;
        applicantName: string;
        cardType: (typeof schema.CARD_TYPES)[number];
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
      const byCard = schema.CARD_TYPES.map((cardType) => {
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
  }),

  exportApplications: defineAction({
    description: "匯出用：讀取全部申請與功課記錄（管理員專用，須授權驗證；唯讀，不改寫任何資料），供後台產生 Excel 檔。",
    request: z.object({ adminToken: adminTokenField }),
    response: z.object({ applications: z.array(applicationShape) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.adminToken);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.applications)
        .orderBy(desc(schema.applications.id));
      const progress = await progressByCode(
        ctx,
        rows.map((r) => r.code),
      );
      return { applications: rows.map((r) => toShape(r, progress.get(r.code) ?? [])) };
    },
  }),

  updatePracticeProgress: defineAction({
    description: "更新一筆功課記錄的完成狀態與完成日期（修正用；功課送出申請時已自動記錄為已完成，查詢頁與後台不再提供打勾操作）。以申請編號＋記錄 id 驗證歸屬，只能改到該編號的那一筆；管理員路徑須另帶有效的工作階段 token 並通過授權驗證。",
    request: z.object({
      code: z.string().trim().min(1, "請輸入申請編號").max(60),
      progressId: z.number().int().positive(),
      completed: z.boolean(),
      // 完成日期 YYYY-MM-DD；未完成或未填日期時傳 null。
      completedDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "完成日期格式不正確")
        .nullable()
        .default(null),
      // 管理員路徑專用：後台呼叫時必帶，伺服器會先驗證管理員工作階段；
      // 居士查詢頁自報時不帶（以申請編號本身為憑，只能改該編號的記錄）。
      adminToken: z.string().max(200).nullable().default(null),
    }),
    response: z.object({ progress: practiceProgressShape }),
    async handler(ctx, args): Promise<{ progress: z.infer<typeof practiceProgressShape> }> {
      if (args.adminToken) {
        await requireAdmin(ctx, args.adminToken);
      }
      const db = ctx.db<typeof schema>();
      const code = args.code.toUpperCase();
      const [existing] = await db
        .select()
        .from(schema.practiceProgress)
        .where(
          and(
            eq(schema.practiceProgress.id, args.progressId),
            eq(schema.practiceProgress.applicationCode, code),
          ),
        )
        .limit(1);
      if (!existing) {
        throw new Error("找不到這筆功課記錄，請重新查詢後再試。");
      }
      const [updated] = await db
        .update(schema.practiceProgress)
        .set({
          completed: args.completed,
          // 取消完成時一併清除完成日期。
          completedDate: args.completed ? args.completedDate : null,
          updatedAt: new Date(),
        })
        .where(eq(schema.practiceProgress.id, args.progressId))
        .returning();
      if (!updated) throw new Error("功課記錄更新失敗，請稍後再試。");
      ctx.invalidateQueries();
      return { progress: toProgressShape(updated) };
    },
  }),
} satisfies ActionsModule;

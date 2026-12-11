/**
 * Vercel Serverless Function：前端所有後端動作的單一入口。
 *
 * 通訊格式與 Muse 平台版完全相同，前端（client/src/api.ts 的
 * createActionClient）在非 Muse 路徑下直接以 /api/actions 為 endpoint：
 * - 請求：POST /api/actions，JSON body { action: string, args: object }
 *   （vercel.json 另保留 /actions → /api/actions 的 rewrite 作為後備，
 *   舊版 bundle 呼叫 /actions 也能通）
 * - 成功：HTTP 200，JSON { data: <結果> }
 * - 欄位驗證失敗：HTTP 400，JSON { error: "invalid args: <Zod issues JSON>" }
 * - 其他錯誤：HTTP 400，JSON { error: "<可讀訊息>" }
 *
 * 資料庫連線只從環境變數 DATABASE_URL 讀取（見 api/_lib/db.ts）。
 *
 * ⚠️ 匯出方式（2026-12-11 超時事故後修正）：本檔案只用「具名 HTTP 方法
 * 匯出」（export async function POST…），不要改回 export default。
 * Vercel 的 Node 執行環境把 default export 一律當成 Node 風格的
 * (req, res) => void handler：函式回傳的 Response 會被忽略、res 又從未
 * 被寫入，請求就一路等到 30 秒 Runtime Timeout（runtime log 會警告
 * 「default export returned a Response」）。具名 POST/GET 匯出才會走
 * Web 標準 handler 路徑，(req: Request) => Response 的回傳值才算數。
 */
import { ZodError } from "zod";
// 相對 import 一律帶 .js 副檔名：Vercel 以 Node ESM 執行編譯後的
// actions.js，無副檔名的 "./_lib/handlers" 解析不到，會在載入時就
// ERR_MODULE_NOT_FOUND（整個 function 回 500）。TypeScript 在
// moduleResolution: bundler 下會把 .js 對應回同名 .ts 原始檔。
import { handleAction } from "./_lib/handlers.js";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function handleRequest(req: Request): Promise<Response> {
  let payload: { action?: unknown; args?: unknown };
  try {
    payload = (await req.json()) as typeof payload;
  } catch {
    return json(400, { error: "請求內容不是有效的 JSON。" });
  }
  const action = payload.action;
  if (typeof action !== "string" || action.length === 0) {
    return json(400, { error: "缺少要執行的操作名稱。" });
  }
  try {
    const data = await handleAction(action, payload.args ?? {});
    return json(200, { data });
  } catch (err) {
    // 【暫時診斷・僅驗證分支】args 帶 __debug 時回傳遮罩後的原始錯誤，查完即移除。
    if ((payload.args as { __debug?: unknown } | null)?.__debug === true) {
      const mask = (s: string) =>
        s
          .replace(/postgres(?:ql)?:\/\/\S+/gi, "[conn]")
          .replace(/password=\S+/gi, "password=***")
          .slice(0, 400);
      const e = err as Error & { cause?: unknown };
      const cause =
        e?.cause instanceof Error ? `${e.cause.name}: ${mask(e.cause.message)}` : String(e?.cause ?? "");
      return json(400, {
        error: `DEBUG ${e?.name ?? "?"}: ${mask(e?.message ?? String(err))} | cause: ${cause}`,
      });
    }
    if (err instanceof ZodError) {
      // 與 Muse 平台版相同的格式：前端會逐欄顯示 schema 的中文訊息。
      return json(400, { error: `invalid args: ${JSON.stringify(err.issues)}` });
    }
    const message =
      err instanceof Error && err.message ? err.message : "伺服器發生錯誤，請稍後再試。";
    // 資料庫／網路層的原始錯誤（如 Failed query…）不直接外露，統一給可讀訊息。
    const safe =
      /^(Failed query|Error: Failed|fetch failed|ECONN|ETIMEDOUT)/.test(message) ||
      message.length > 500
        ? "伺服器發生錯誤，請稍後再試。"
        : message;
    return json(400, { error: safe });
  }
}

/** 前端所有動作都走 POST；Vercel 以具名匯出辨識 Web 標準 handler 並採用回傳的 Response。 */
export async function POST(req: Request): Promise<Response> {
  return handleRequest(req);
}

/** GET 不執行任何動作，直接回 405 JSON（避免非 POST 請求落到未定義行為）。 */
export async function GET(): Promise<Response> {
  return json(405, { error: "只接受 POST 請求。" });
}

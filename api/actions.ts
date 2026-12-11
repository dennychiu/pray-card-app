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

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return json(405, { error: "只接受 POST 請求。" });
  }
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

// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to the action endpoint and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.
//
// Endpoint 依託管環境決定（同一份前端程式碼，兩個部署目標共用）：
// - Muse 平台：頁面由 daemon 以 /spaces/v2/<slug>/ 路徑供應，後端在同路徑
//   下的 ./actions，用 SDK 預設值即可。
// - Vercel：頁面在根目錄，後端是 Serverless Function api/actions.ts，
//   路徑固定為 /api/actions —— 直接呼叫這個路徑，不依賴 vercel.json 的
//   rewrite（rewrite 仍保留作為後備，舊版 bundle 呼叫 /actions 也能通）。

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";

const servedByMuseSpace =
  typeof window !== "undefined" && window.location.pathname.includes("/spaces/");

export const api = createActionClient<typeof Actions>(
  servedByMuseSpace ? {} : { endpoint: "/api/actions" },
);

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "@hatch/space-sdk/client".
export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";

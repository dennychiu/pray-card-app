// Vercel 專用前端建置（Muse 平台版仍走 client/build.mjs → SDK 的 buildClient，兩邊互不影響）。
//
// 為什麼不用 SDK 的 buildClient：它只准 Muse 平台的 build driver 呼叫
// （檢查 HATCH_SPACES_BUILD_DRIVER 環境變數），在 Vercel 上會直接退出。
// 本腳本以相同的 Bun.build 設定自行打包：入口 client/index.html、
// 輸出 client/dist、production 模式、資產命名與建置後網址修正都與
// SDK 版一致；@hatch/space-sdk 在此只作為一般套件被 bundle
// （client RPC、QueryClient、欄位 macro），不參與建置流程本身。

import { cp, readFile, rm, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";

const ENTRY = "./client/index.html";
const OUTDIR = "./client/dist";
const PDFJS_ASSET_ROOT = "./assets/pdfjs/";

// 與 SDK 版相同：把 space.json 的 platformVersion 編進 bundle，
// SDK client 依它決定錯誤訊息的可讀格式（>= 29）。
const platformVersion = await readFile("./space.json", "utf8")
  .then((text) => JSON.parse(text).platformVersion)
  .catch(() => undefined);

await rm(OUTDIR, { force: true, recursive: true });

const result = await Bun.build({
  entrypoints: [ENTRY],
  outdir: OUTDIR,
  minify: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __HATCH_SPACE_PLATFORM_VERSION__: JSON.stringify(
      typeof platformVersion === "number" ? platformVersion : 0,
    ),
  },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [tailwindPlugin],
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  process.exit(1);
}

// 與 SDK 版相同的建置後修正：Bun 把匯入資產寫到 assets/ 子目錄，
// 但 JS/CSS 裡的引用網址是裸檔名 ./<name>-<hash>.<ext>，
// 要補回 ./assets/ 前綴，瀏覽器才找得到檔案。
const assetFiles = result.outputs
  .filter((output) => output.kind === "asset")
  .map((output) => basename(output.path));

let needsPdfjsAssets = false;
for (const output of result.outputs) {
  if (!/\.(js|css|html)$/.test(output.path)) {
    continue;
  }
  let text = await output.text();
  needsPdfjsAssets ||= text.includes(PDFJS_ASSET_ROOT);
  let changed = false;
  for (const name of assetFiles) {
    const bare = `./${name}`;
    if (text.includes(bare)) {
      text = text.split(bare).join(`./assets/${name}`);
      changed = true;
    }
  }
  if (changed) {
    await Bun.write(output.path, text);
  }
}

// 本站沒有用 PDF 檢視器，bundle 不會引用 pdfjs 資產；vendored SDK 也已
// 裁掉 dist/pdfjs-assets。只有真的被引用且來源存在時才複製。
if (needsPdfjsAssets) {
  const src = join("node_modules", "@hatch", "space-sdk", "dist", "pdfjs-assets");
  const exists = await stat(src).then(
    (entry) => entry.isDirectory(),
    () => false,
  );
  if (exists) {
    await cp(src, join(OUTDIR, "assets", "pdfjs"), { recursive: true });
  } else {
    console.warn("bundle references pdfjs assets but vendored SDK has none; skipping copy");
  }
}

console.log(`vercel client build done: ${result.outputs.length} outputs -> ${OUTDIR}`);

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import birthday1 from "./assets/birthday-1.jpg";
import birthday2 from "./assets/birthday-2.jpg";
import birthday3 from "./assets/birthday-3.jpg";
import careerImg from "./assets/career.jpg";
import examImg from "./assets/exam.jpg";
import medicineImg from "./assets/medicine.jpg";
import repentance1 from "./assets/repentance-1.jpg";
import repentance2 from "./assets/repentance-2.jpg";
import repentance3 from "./assets/repentance-3.jpg";
import deceased1 from "./assets/deceased-1.jpg";
import deceased2 from "./assets/deceased-2.jpg";
import deceased3 from "./assets/deceased-3.jpg";
import ksitigarbhaImg from "./assets/ksitigarbha.jpg";
import * as XLSX from "xlsx";

const FIELDS = actionFields<typeof Actions>();

type Application = ApiResponse<typeof api, "listApplications">["applications"][number];
type CardType = Application["cardType"];
type Status = Application["status"];
type Relation = Application["applicantRelation"];

/* ---------------- 卡片定義 ---------------- */

/**
 * 卡面上的姓名留白區（相對卡圖寬高的百分比）：祈福對象姓名就印在這裡。
 * 事業／金榜題名／懺悔法門是左側「懺悔弟子—虔誠頂禮」之間的直式白條；
 * 生日卡是第二行「雲端般若堂學員」之後的橫式留白；藥師佛卡是左下角藍色
 * 菱格線（藍線）正上方橫式印上；故亡親友卡三款是左側「故亡」下方的白色
 * 橫長條（橫式）；地藏王菩薩卡是左側白色直長條（直式）。座標為實際量測
 * 卡圖後換算（舊卡 1206×852/854；故亡卡 1376×768；地藏王菩薩卡 1413×1020）。
 * 生日卡第三行「農曆 ＿ 月份壽星」的空位是月份欄（monthSlot），印受理日
 * 農曆月份的阿拉伯數字（如「11」），量測空位約在 x 60.8–67.0%、y 63.3–67.5%。
 */
type NameSlot = {
  vertical: boolean;
  left: number;
  top: number;
  width: number;
  height: number;
  color: string;
  /** 姓名基本字級（cqw，隨卡面顯示寬度縮放）。 */
  font: number;
  shadow?: string;
  /** 橫式留白接在既有文字之後時靠左印（生日卡）；其餘置中。 */
  align?: "left";
};

type CardDesign = {
  label: string;
  bg: string;
  fg: string;
  sub: string;
  sealBg: string;
  sealFg: string;
  motif: string;
  /** 使用者提供的真實卡面圖；完整呈現、不裁切。姓名只印在 nameSlot 的留白區，不壓到卡面文字。 */
  image?: string;
  imageAlt?: string;
  nameSlot?: NameSlot;
  /** 生日卡第三行「農曆 ＿ 月份壽星」的月份欄；只有生日卡三款有。 */
  monthSlot?: NameSlot;
};

type PracticeMode = "multiple" | "single" | "none";

type CardMeta = {
  name: string;
  tagline: string;
  seal: string;
  recipientLabel: string;
  recipientPlaceholder: string;
  random: boolean;
  /** 功課選擇方式：multiple 可複選（至少一項）；single 擇一（迴向方式）；none 無此步驟。 */
  practiceMode: PracticeMode;
  /** 擇一／複選的項目名稱（功課／迴向方式）；none 時為空陣列。 */
  practiceLabel: string;
  practices: string[];
  /** 固定功課說明（地藏王菩薩卡的功課固定，只選迴向方式）。 */
  practiceNote?: string;
  /** 卡片補充說明（生日祈福卡的農曆辦理說明）。 */
  cardNote?: string;
  /** 迴向對象說明，選卡後顯示給申請人。 */
  dedication: string;
  designs: CardDesign[];
};

const CARD_META: Record<CardType, CardMeta> = {
  birthday: {
    name: "生日祈福卡",
    tagline: "壽星卡 · 每月農曆壽星祈福、感念父母恩 · 三款隨機",
    seal: "賀壽",
    recipientLabel: "壽星稱呼",
    recipientPlaceholder: "要為哪位壽星祈福？",
    random: true,
    practiceMode: "multiple",
    practiceLabel: "功課（可複選，至少選一項）",
    practices: ["地藏菩薩聖號 1080 遍", "地藏經一部", "大悲咒 7 遍", "報父母恩咒 1080 遍"],
    cardNote:
      "不需填寫祈福對象的生日；生日祈福卡依送件日期所對應的農曆日期辦理，受理時會自動換算並列在卡片下方。",
    dedication: "所選功課迴向給祈福對象的父母。",
    designs: [
      { label: "粉花賀壽", bg: "#fdf6ec", fg: "#4a3220", sub: "#c9a24b", sealBg: "#a62b1f", sealFg: "#fbf7ee", motif: "壽", image: birthday1, imageAlt: "生日祈福卡款式一：粉色花朵、兩尊小地藏、HAPPY Birthday 與紅金壽字", nameSlot: { vertical: false, left: 77, top: 51.6, width: 13.4, height: 7.4, color: "#95712c", font: 2.9, align: "left" }, monthSlot: { vertical: false, left: 60.4, top: 61.8, width: 6.8, height: 7.2, color: "#95712c", font: 2.9 } },
      { label: "紅底金壽", bg: "#fdf6ec", fg: "#4a3220", sub: "#c9a24b", sealBg: "#a62b1f", sealFg: "#fbf7ee", motif: "壽", image: birthday2, imageAlt: "生日祈福卡款式二：紅底金壽字、兩尊小地藏、HAPPY Birthday", nameSlot: { vertical: false, left: 77, top: 51.6, width: 13.4, height: 7.4, color: "#95712c", font: 2.9, align: "left" }, monthSlot: { vertical: false, left: 60.4, top: 61.8, width: 6.8, height: 7.2, color: "#95712c", font: 2.9 } },
      { label: "粉壽團圓", bg: "#fdf6ec", fg: "#4a3220", sub: "#c9a24b", sealBg: "#a62b1f", sealFg: "#fbf7ee", motif: "壽", image: birthday3, imageAlt: "生日祈福卡款式三：粉紅壽字、三尊小地藏、HAPPY Birthday", nameSlot: { vertical: false, left: 77, top: 51.6, width: 13.4, height: 7.4, color: "#95712c", font: 2.9, align: "left" }, monthSlot: { vertical: false, left: 60.4, top: 61.8, width: 6.8, height: 7.2, color: "#95712c", font: 2.9 } },
    ],
  },
  career: {
    name: "事業加持卡",
    tagline: "祈求事業順利、工作穩定發展",
    seal: "事業",
    recipientLabel: "祈福對象稱呼",
    recipientPlaceholder: "要為誰祈福？",
    random: false,
    practiceMode: "multiple",
    practiceLabel: "功課（可複選，至少選一項）",
    practices: ["地藏聖號 1,080 遍", "地藏經一部", "大悲咒 7 遍"],
    dedication: "所選功課迴向給祈福對象的冤親債主。",
    designs: [
      { label: "事業順利", bg: "#22304a", fg: "#eef0e6", sub: "#c9a24b", sealBg: "#a62b1f", sealFg: "#fbf7ee", motif: "昇", image: careerImg, imageAlt: "事業加持卡：紅面關公、佛光普照、事業順利", nameSlot: { vertical: true, left: 4.6, top: 48.4, width: 4.2, height: 24.3, color: "#26221e", font: 3.1 } },
    ],
  },
  exam: {
    name: "金榜題名卡",
    tagline: "考生加持卡 · 祈求考試順利、金榜題名",
    seal: "金榜",
    recipientLabel: "考生稱呼",
    recipientPlaceholder: "要為哪位考生祈福？",
    random: false,
    practiceMode: "multiple",
    practiceLabel: "功課（可複選，至少選一項）",
    practices: ["地藏聖號 1,080 遍", "地藏經一部", "大悲咒 7 遍"],
    dedication: "所選功課迴向給祈福對象的冤親債主。",
    designs: [
      { label: "金榜題名", bg: "#8c1d2f", fg: "#fbf7ee", sub: "#eec27f", sealBg: "#c9a24b", sealFg: "#7e1425", motif: "榜", image: examImg, imageAlt: "金榜題名卡：金身菩薩騎諦聽、佛光普照、考試順利金榜題名", nameSlot: { vertical: true, left: 4.7, top: 48.4, width: 4.2, height: 24.3, color: "#26221e", font: 3.1 } },
    ],
  },
  medicine: {
    name: "藥師佛平安健康卡",
    tagline: "祈求身體健康、平安吉祥",
    seal: "藥師",
    recipientLabel: "祈福對象稱呼",
    recipientPlaceholder: "要為誰祈福？",
    random: false,
    practiceMode: "multiple",
    practiceLabel: "功課（可複選，至少選一項）",
    practices: [
      "地藏聖號 1,080 遍",
      "地藏經一部",
      "大悲咒 7 遍",
      "心經 1 部",
      "南無藥師琉璃光如來聖號（或南無消災延壽藥師佛聖號）1,080 遍",
      "藥師經一部",
      "藥師灌頂真言 108 遍",
    ],
    dedication: "所選功課迴向給祈福對象的冤親債主。",
    designs: [
      { label: "藥師琉璃光", bg: "#1d4e5f", fg: "#eef7f2", sub: "#9fd4c5", sealBg: "#c9a24b", sealFg: "#14343f", motif: "藥", image: medicineImg, imageAlt: "藥師佛平安健康卡：白色藥師琉璃光如來、藍底、吉祥卡", nameSlot: { vertical: false, left: 6.6, top: 84.3, width: 14.3, height: 6.8, color: "#1e4a75", font: 2.9, shadow: "0 1px 4px rgba(255,255,255,0.65)" } },
    ],
  },
  deceased: {
    name: "故亡親友祈福卡",
    tagline: "為故亡親友祈福、超薦往生 · 三款隨機",
    seal: "往生",
    recipientLabel: "故亡者稱呼",
    recipientPlaceholder: "要追思的故人稱呼",
    random: true,
    practiceMode: "multiple",
    practiceLabel: "功課（可複選，至少選一項）",
    practices: ["地藏聖號 1,080 遍", "地藏經一部", "大悲咒 7 遍"],
    dedication: "所選功課迴向給故亡祈福對象。",
    designs: [
      { label: "阿彌陀佛", bg: "#f6e3ec", fg: "#5a2e4a", sub: "#a06a8c", sealBg: "#a62b1f", sealFg: "#fbf7ee", motif: "蓮", image: deceased1, imageAlt: "故亡親友祈福卡款式一：阿彌陀佛金身、粉紅底、右側紅字「阿彌陀佛」、左側「故亡」與白色姓名長條", nameSlot: { vertical: false, left: 6.8, top: 41.8, width: 19.2, height: 6.8, color: "#7a4a8c", font: 3 } },
      { label: "大願地藏菩薩", bg: "#e3eef5", fg: "#2e4a5a", sub: "#5a84a0", sealBg: "#2e5f7a", sealFg: "#eef6fa", motif: "蓮", image: deceased2, imageAlt: "故亡親友祈福卡款式二：大願地藏菩薩金身、淺藍底、右側藍字「大願地藏菩薩」、左側「故亡」與白色姓名長條", nameSlot: { vertical: false, left: 4.6, top: 44.6, width: 19.8, height: 6.9, color: "#2e5f7a", font: 3 } },
      { label: "天冠彌勒菩薩", bg: "#f7ecd2", fg: "#5a4a1e", sub: "#a08a3c", sealBg: "#a62b1f", sealFg: "#fbf7ee", motif: "蓮", image: deceased3, imageAlt: "故亡親友祈福卡款式三：天冠彌勒菩薩金身、金黃底、右側紅字「天冠彌勒菩薩」、左側「故亡」與白色姓名長條", nameSlot: { vertical: false, left: 4.6, top: 46.4, width: 18.8, height: 6.2, color: "#2e7a4a", font: 3 } },
    ],
  },
  ksitigarbha: {
    name: "地藏王菩薩業障減輕加持卡",
    tagline: "祈求全球疫情、台灣地震、災難減輕化小化無",
    seal: "地藏",
    recipientLabel: "祈福對象稱呼",
    recipientPlaceholder: "要為誰祈福？",
    random: false,
    practiceMode: "single",
    practiceLabel: "迴向方式（擇一）",
    practices: ["自行迴向", "交給當家師父迴向"],
    practiceNote: "功課：滅定業真言 1,000 遍/天（代親友持誦申請 108 遍/天），功課期間由您自由決定天數，想填幾天就填幾天。",
    dedication: "迴向給全球疫情、台灣地震、災難減輕化小化無。",
    designs: [
      { label: "滅定業真言", bg: "#7e2434", fg: "#f3e9d8", sub: "#c9a24b", sealBg: "#a62b1f", sealFg: "#fbf7ee", motif: "願", image: ksitigarbhaImg, imageAlt: "地藏王菩薩業障減輕加持卡：紅底、金色地藏菩薩種子字造型、左上「地藏菩薩」、下方金字《地藏菩薩滅定業真言》、左側白色直長條", nameSlot: { vertical: true, left: 7.2, top: 54.5, width: 6, height: 34.5, color: "#571f1c", font: 3.1 } },
    ],
  },
  repentance: {
    name: "懺悔法門",
    tagline: "懺悔清淨，三款隨機 · 每月 1–10 日開放",
    seal: "懺悔",
    recipientLabel: "祈福對象稱呼",
    recipientPlaceholder: "要為誰祈福？",
    random: true,
    practiceMode: "none",
    practiceLabel: "",
    practices: [],
    dedication: "",
    designs: [
      { label: "感恩", bg: "#e8f3ee", fg: "#2e4038", sub: "#5b7a68", sealBg: "#2e4038", sealFg: "#e9f2ec", motif: "恩", image: repentance1, imageAlt: "懺悔法門款式一：感恩 Gratitude、金身菩薩、粉色蓮花", nameSlot: { vertical: true, left: 28.6, top: 42, width: 4.2, height: 27.1, color: "#37473f", font: 3.1 } },
      { label: "發願", bg: "#efeaf6", fg: "#3d2c56", sub: "#8a6db3", sealBg: "#5b4a68", sealFg: "#f1ecf5", motif: "願", image: repentance2, imageAlt: "懺悔法門款式二：發願 Making Vows、金身菩薩、紫色蓮花", nameSlot: { vertical: true, left: 28.7, top: 42, width: 4.2, height: 26.8, color: "#4b3a5e", font: 3.1 } },
      { label: "懺悔", bg: "#fdf0e6", fg: "#5a3a22", sub: "#b07a4a", sealBg: "#8a5a2b", sealFg: "#fdf6ec", motif: "懺", image: repentance3, imageAlt: "懺悔法門款式三：懺悔 To Repent、金身菩薩、粉色蓮花", nameSlot: { vertical: true, left: 23, top: 48.1, width: 4.2, height: 27, color: "#3f3a38", font: 3.1 } },
    ],
  },
};

const CARD_ORDER: CardType[] = [
  "birthday",
  "career",
  "exam",
  "medicine",
  "deceased",
  "ksitigarbha",
  "repentance",
];

/** 申請紀錄中功課／迴向方式的摘要；沒有選功課時回傳 null。 */
function practiceSummary(cardType: CardType, practices: string[]): string | null {
  if (practices.length === 0) return null;
  if (cardType === "ksitigarbha") return `功課：滅定業真言 · 迴向方式：${practices[0] ?? ""}`;
  return `功課：${practices.join("、")}`;
}

function practiceDurationText(days?: number | null): string | null {
  if (days == null) return null;
  return `功課期間：${days} 天`;
}

function designOf(cardType: CardType, variant: number | null | undefined): CardDesign {
  const meta = CARD_META[cardType];
  const idx = variant != null && variant >= 1 && variant <= meta.designs.length ? variant - 1 : 0;
  return meta.designs[idx] ?? meta.designs[0]!;
}

/* ---------------- 農曆日期（月份一律用阿拉伯數字） ---------------- */

/** 傳統月名轉數字；早期申請紀錄的 lunarDate 曾存成「農曆冬月初二」，顯示時一律轉數字。 */
const LUNAR_MONTH_NUMBERS: Record<string, number> = {
  正: 1, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
  十: 10, 十一: 11, 十二: 12, 冬: 11, 腊: 12, 臘: 12,
};

/** 從 lunarDate（如「農曆11月初二」或舊格式「農曆冬月初二」）取出月份數字字串；取不到回傳 null。 */
function lunarMonthNumber(lunarDate?: string | null): string | null {
  if (!lunarDate) return null;
  const m = lunarDate.match(/農曆\s*閏?\s*(.+?)月/);
  const token = m?.[1]?.trim();
  if (!token) return null;
  if (/^\d+$/.test(token)) return token;
  const n = LUNAR_MONTH_NUMBERS[token];
  return n != null ? String(n) : null;
}

/** 顯示用農曆日期：把舊格式的傳統月名換成阿拉伯數字，如「農曆冬月初二」→「農曆11月初二」。 */
function displayLunarDate(lunarDate?: string | null): string | null {
  if (!lunarDate) return null;
  const num = lunarMonthNumber(lunarDate);
  if (!num) return lunarDate;
  return lunarDate.replace(/農曆\s*閏?\s*.+?月/, `農曆${num}月`);
}

/** 台北時區今天的農曆月份數字（用瀏覽器內建的中國農曆曆法），預覽生日卡月份欄用。 */
function taipeiLunarMonthNumber(): string | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US-u-ca-chinese", {
      timeZone: "Asia/Taipei",
      month: "numeric",
    }).formatToParts(new Date());
    const v = parts.find((p) => p.type === "month")?.value;
    return v && /^\d+$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** 台北時區今天的日期，用來判斷懺悔法門是否開放（每月 1–10 日）。 */
function taipeiToday(): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === "year")?.value ?? "2026");
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "1");
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "1");
  return { year, month, day };
}

function repentanceOpen(): boolean {
  const { day } = taipeiToday();
  return day >= 1 && day <= 10;
}

/** 今天是否為懺悔法門本月開放的最後一天（每月 10 日）。 */
function repentanceLastOpenDay(): boolean {
  return taipeiToday().day === 10;
}

/** 下次開放日期：下一個月的 1 日，含年份（如「2027 年 1 月 1 日」）。 */
function nextRepentanceOpening(): string {
  const { year, month } = taipeiToday();
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return `${nextYear} 年 ${nextMonth} 月 1 日`;
}

const STATUS_FLOW: { value: Status; label: string }[] = [
  { value: "received", label: "已收到申請" },
  { value: "processing", label: "祈福處理中" },
  { value: "completed", label: "已完成祈福" },
];

const STATUS_LABEL: Record<Status, string> = {
  received: "已收到申請",
  processing: "祈福處理中",
  completed: "已完成祈福",
};

type Tab = "apply" | "lookup" | "manage";

/**
 * 初始分頁：LIFF 連結可帶 ?tab=manage，讓管理員用 LINE 開啟後直接
 * 落在管理登入頁自動登入。LIFF 轉址前參數可能包在 liff.state 裡，
 * 兩種都認；沒有參數時維持預設的申請頁。
 */
function initialTab(): Tab {
  try {
    const params = new URLSearchParams(window.location.search);
    let tab = params.get("tab");
    if (!tab) {
      const state = params.get("liff.state");
      if (state) {
        const query = state.includes("?") ? state.slice(state.indexOf("?") + 1) : state;
        tab = new URLSearchParams(query).get("tab");
      }
    }
    if (tab === "manage" || tab === "lookup" || tab === "apply") return tab;
  } catch {
    // 網址參數讀不到時用預設分頁。
  }
  return "apply";
}

export function App() {
  const [tab, setTab] = useState<Tab>(() => initialTab());

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-5xl px-4 pb-10 text-[var(--text)] sm:px-6">
        <header className="pt-8 pb-2 text-center">
          <p className="font-serif-tc text-sm tracking-[0.5em] text-[var(--gold)]">誠心祈願 · 福澤綿長</p>
          <h1 className="font-serif-tc mt-3 text-3xl font-black leading-snug sm:text-4xl">
            為所愛之人
            <br className="sm:hidden" />
            獻上一張祈福卡
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--dim)]">
            從七款卡片中挑選一張、寫下祈願，您的祈願將製成祈福卡。送出後會取得一組申請編號，隨時可用編號回來查詢祈福進度。
          </p>
        </header>

        <nav aria-label="功能切換" className="mt-6 flex justify-center gap-2">
          {(
            [
              { value: "apply", label: "申請祈福卡" },
              { value: "lookup", label: "查詢進度" },
              { value: "manage", label: "申請管理" },
            ] as { value: Tab; label: string }[]
          ).map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setTab(t.value)}
              aria-pressed={tab === t.value}
              className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                tab === t.value
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {tab === "apply" && <ApplySection onSubmitted={() => setTab("lookup")} />}
        {tab === "lookup" && <LookupSection />}
        {tab === "manage" && <ManageSection />}
      </main>
    </div>
  );
}

/* ---------------- 祈福卡 ---------------- */

/** 姓名越長字級略縮，確保印得進留白區（一般姓名 2–4 字用基本字級）。 */
function nameScale(len: number): number {
  return len <= 3 ? 1 : len === 4 ? 0.88 : len === 5 ? 0.78 : 0.66;
}

function nameFontSize(slot: NameSlot, len: number): string {
  return `${(slot.font * nameScale(len)).toFixed(2)}cqw`;
}

/** 卡面留白區上的一段文字（姓名或生日卡的農曆月份數字），畫面與下載合成共用同一個 slot 定義。 */
function SlotText({ slot, text }: { slot: NameSlot; text: string }) {
  return (
    <span
      aria-hidden="true"
      className={`font-serif-tc pointer-events-none absolute flex items-center font-bold ${
        slot.align === "left" ? "justify-start" : "justify-center"
      }`}
      style={{
        left: `${slot.left}%`,
        top: `${slot.top}%`,
        width: `${slot.width}%`,
        height: `${slot.height}%`,
        color: slot.color,
        fontSize: nameFontSize(slot, [...text].length),
        letterSpacing: slot.vertical ? "0.12em" : "0.05em",
        writingMode: slot.vertical ? "vertical-rl" : undefined,
        textOrientation: slot.vertical ? "upright" : undefined,
        whiteSpace: "nowrap",
        textShadow: slot.shadow,
      }}
    >
      {text}
    </span>
  );
}

function CardArtwork({
  cardType,
  variant,
  recipientName,
  lunarMonth,
  className = "",
}: {
  cardType: CardType;
  variant?: number | null;
  /** 有值且此款卡面有姓名留白區時，把姓名印在卡面留白處；選卡畫面不傳，保持空白。 */
  recipientName?: string;
  /** 生日卡的農曆月份數字（如「11」），印在第三行「農曆 ＿ 月份壽星」的月份欄；不傳保持空白。 */
  lunarMonth?: string | null;
  className?: string;
}) {
  const meta = CARD_META[cardType];
  const design = designOf(cardType, variant);
  if (design.image) {
    const name = recipientName?.trim() ?? "";
    const slot = design.nameSlot;
    const month = cardType === "birthday" ? (lunarMonth?.trim() ?? "") : "";
    const monthSlot = design.monthSlot;
    const showName = Boolean(name && slot);
    const showMonth = Boolean(month && monthSlot);
    if (!showName && !showMonth) {
      return (
        <img
          src={design.image}
          alt={design.imageAlt ?? `${meta.name}卡面：${design.label}`}
          className={`block h-auto w-full ${className}`}
          loading="lazy"
        />
      );
    }
    const altParts = [
      design.imageAlt ?? `${meta.name}卡面：${design.label}`,
      showName ? `卡面印有祈福對象「${name}」` : "",
      showMonth ? `農曆 ${month} 月份壽星` : "",
    ].filter(Boolean);
    return (
      <div className={`relative ${className}`} style={{ containerType: "inline-size" }}>
        <img
          src={design.image}
          alt={altParts.join("，")}
          className="block h-auto w-full"
          loading="lazy"
        />
        {showName && slot && <SlotText slot={slot} text={name} />}
        {showMonth && monthSlot && <SlotText slot={monthSlot} text={month} />}
      </div>
    );
  }
  // 後備分支：萬一某款卡面沒有圖稿，暫用色塊標示，不裁切、不假裝是原圖；
  // 有姓名時一併印在色塊上（完整卡面由 PrayerCard 的程式卡面置中印名）。
  const plainName = recipientName?.trim() ?? "";
  return (
    <div
      className={`flex aspect-[1206/852] w-full flex-col items-center justify-center gap-1 ${className}`}
      style={{ backgroundColor: design.bg, color: design.fg, containerType: "inline-size" }}
      aria-label={
        plainName
          ? `${meta.name}卡面（尚待提供圖稿），印有祈福對象「${plainName}」`
          : `${meta.name}卡面（尚待提供圖稿）`
      }
      role="img"
    >
      <span className="font-serif-tc text-4xl font-black tracking-[0.2em]">{design.motif}</span>
      {plainName && (
        <span className="font-serif-tc font-bold" style={{ fontSize: "9cqw" }}>
          {plainName}
        </span>
      )}
    </div>
  );
}

/* ---------------- 下載祈福卡圖片（把姓名／月份合成進圖檔） ----------------
 * 卡面上的姓名與月份是疊在原圖上的文字，長按圖片存下的只有原始卡圖，
 * 姓名不會跟著走。因此正式卡片（有申請編號）提供下載按鈕：用 canvas
 * 把原圖、姓名、農曆月份依同一個 slot 座標畫成一張 PNG 再下載。
 */

const CARD_FONT_STACK = `"Noto Serif TC", "Songti TC", "PMingLiU", serif`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("卡面圖載入失敗"));
    img.src = src;
  });
}

/** 把一段文字依 slot 座標畫上 canvas，位置／字級／直橫式與畫面上的疊字一致。 */
function drawSlotOnCanvas(
  ctx: CanvasRenderingContext2D,
  slot: NameSlot,
  text: string,
  canvasW: number,
  canvasH: number,
) {
  const chars = [...text];
  if (chars.length === 0) return;
  const fontPx = (slot.font * nameScale(chars.length) * canvasW) / 100;
  ctx.save();
  ctx.font = `700 ${fontPx}px ${CARD_FONT_STACK}`;
  ctx.fillStyle = slot.color;
  if (slot.shadow) {
    ctx.shadowColor = "rgba(255,255,255,0.65)";
    ctx.shadowBlur = canvasW * 0.004;
    ctx.shadowOffsetY = canvasW * 0.001;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const centerX = ((slot.left + slot.width / 2) * canvasW) / 100;
  const centerY = ((slot.top + slot.height / 2) * canvasH) / 100;
  if (slot.vertical) {
    const step = fontPx * 1.12;
    const total = step * (chars.length - 1);
    chars.forEach((ch, i) => {
      ctx.fillText(ch, centerX, centerY - total / 2 + i * step);
    });
  } else if (slot.align === "left") {
    ctx.textAlign = "left";
    ctx.fillText(text, (slot.left * canvasW) / 100, centerY);
  } else {
    ctx.fillText(text, centerX, centerY);
  }
  ctx.restore();
}

async function composeCardBlob(args: {
  cardType: CardType;
  variant?: number | null;
  recipientName: string;
  lunarMonth?: string | null;
  lunarDateText?: string | null;
  wish: string;
  applicantName: string;
  code?: string;
}): Promise<Blob> {
  const meta = CARD_META[args.cardType];
  const design = designOf(args.cardType, args.variant);
  const canvas = document.createElement("canvas");
  const name = args.recipientName.trim();
  const month =
    args.cardType === "birthday" ? (args.lunarMonth?.trim() ?? "") : "";

  if (design.image) {
    const img = await loadImage(design.image);
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法建立圖片");
    ctx.drawImage(img, 0, 0);
    if (name && design.nameSlot) {
      drawSlotOnCanvas(ctx, design.nameSlot, name, canvas.width, canvas.height);
    }
    if (month && design.monthSlot) {
      drawSlotOnCanvas(ctx, design.monthSlot, month, canvas.width, canvas.height);
    }
  } else {
    // 尚無圖稿的程式卡面：依同樣的版面資訊畫一張簡潔卡圖。
    canvas.width = 1206;
    canvas.height = 854;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("無法建立圖片");
    ctx.fillStyle = design.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#c9a24b";
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(30, 30, canvas.width - 60, canvas.height - 60);
    ctx.fillStyle = design.fg;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = `900 58px ${CARD_FONT_STACK}`;
    ctx.fillText(meta.name, 72, 128);
    ctx.font = `700 30px ${CARD_FONT_STACK}`;
    ctx.fillStyle = design.sub;
    ctx.fillText(design.label, 74, 176);
    ctx.textAlign = "center";
    ctx.font = `500 26px ${CARD_FONT_STACK}`;
    ctx.fillText("謹 為", canvas.width / 2, 300);
    ctx.fillStyle = design.fg;
    ctx.font = `700 84px ${CARD_FONT_STACK}`;
    ctx.fillText(name || "祈福對象", canvas.width / 2, 404);
    if (args.cardType === "birthday" && args.lunarDateText) {
      ctx.font = `500 30px ${CARD_FONT_STACK}`;
      ctx.fillStyle = design.sub;
      ctx.fillText(args.lunarDateText, canvas.width / 2, 462);
    }
    ctx.font = `500 36px ${CARD_FONT_STACK}`;
    ctx.fillStyle = design.fg;
    const wishText = args.wish || "願平安順遂，福慧雙增，所求皆如願。";
    const lines: string[] = [];
    let line = "";
    for (const ch of wishText) {
      line += ch;
      if ([...line].length >= 17) {
        lines.push(line);
        line = "";
      }
    }
    if (line) lines.push(line);
    lines.slice(0, 4).forEach((l, i) => {
      ctx.fillText(l, canvas.width / 2, 548 + i * 58);
    });
    ctx.font = `500 26px ${CARD_FONT_STACK}`;
    ctx.fillStyle = design.sub;
    ctx.textAlign = "left";
    ctx.fillText(args.code ?? "", 72, 786);
    ctx.textAlign = "right";
    ctx.fillText(`申請人 ${args.applicantName || "—"}`, canvas.width - 72, 786);
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("無法建立圖片"))),
      "image/png",
    );
  });
}

/**
 * 顯示用的合成祈福卡圖：姓名（生日卡再加農曆月份數字）已用 canvas
 * 燒進圖片本身，畫面上就是一張 <img>，長按儲存存下的就是有姓名的
 * 那一張，不再是 HTML 文字疊在原圖上。預覽、成功畫面、查詢結果都
 * 透過 PrayerCard 用這個元件顯示，方式一致。合成需要一點時間（輸入
 * 姓名時會連續觸發），先短暫防抖；合成中或失敗時先顯示原本的疊字
 * 卡面當後備，畫面不會留白。
 */
function ComposedCardImage({
  cardType,
  variant,
  recipientName,
  lunarMonth,
  lunarDateText,
  wish,
  applicantName,
  code,
}: {
  cardType: CardType;
  variant?: number | null;
  recipientName: string;
  lunarMonth?: string | null;
  lunarDateText?: string | null;
  wish: string;
  applicantName: string;
  code?: string;
}) {
  const meta = CARD_META[cardType];
  const design = designOf(cardType, variant);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const blob = await composeCardBlob({
            cardType,
            variant,
            recipientName,
            lunarMonth,
            lunarDateText,
            wish,
            applicantName,
            code,
          });
          if (cancelled) return;
          const next = URL.createObjectURL(blob);
          const prev = urlRef.current;
          urlRef.current = next;
          setUrl(next);
          // 新圖就緒後才釋放舊圖，避免切換時閃出破圖。
          if (prev) URL.revokeObjectURL(prev);
        } catch {
          if (!cancelled) setFailed(true);
        }
      })();
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cardType, variant, recipientName, lunarMonth, lunarDateText, wish, applicantName, code]);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  if (url && !failed) {
    const name = recipientName.trim();
    const month = cardType === "birthday" ? (lunarMonth?.trim() ?? "") : "";
    const altParts = [
      design.imageAlt ?? `${meta.name}卡面：${design.label}`,
      name ? `卡面印有祈福對象「${name}」` : "",
      month ? `農曆 ${month} 月份壽星` : "",
    ].filter(Boolean);
    return <img src={url} alt={altParts.join("，")} className="block h-auto w-full" />;
  }
  return (
    <CardArtwork
      cardType={cardType}
      variant={variant}
      recipientName={recipientName}
      lunarMonth={lunarMonth}
    />
  );
}

type CardImageOutcome = "shared" | "downloaded" | "longpress";

/**
 * 把合成好的祈福卡圖片交給使用者存檔。
 *
 * 舊作法只用程式觸發 `<a download>` 連結下載：在手機的 App 內嵌瀏覽器
 * （如 iPhone 的 LINE／Muse 內嵌頁面）裡，這種非同步觸發的下載會被
 * 直接擋下、點了沒反應。因此改成三段式，保證按下去一定有結果：
 * 1. 手機優先用系統分享（Web Share API 傳檔案），分享面板裡可直接
 *    「儲存影像」到相簿；
 * 2. 桌面瀏覽器用傳統的 `<a download>` 下載；
 * 3. 兩者都不可用或失敗時，回傳 "longpress"，由按鈕顯示提示，請
 *    使用者長按畫面上那張合成圖儲存（圖本身已燒入姓名）。
 */
async function presentCardImage(
  args: Parameters<typeof composeCardBlob>[0],
): Promise<CardImageOutcome> {
  const blob = await composeCardBlob(args);
  const filename = `${args.code ?? "祈福卡"}-${CARD_META[args.cardType].name}.png`;

  const nav = navigator as unknown as {
    share?: (data: { files: File[] }) => Promise<void>;
    canShare?: (data: { files: File[] }) => boolean;
  };
  if (typeof nav.share === "function" && typeof nav.canShare === "function") {
    const file = new File([blob], filename, { type: "image/png" });
    if (nav.canShare({ files: [file] })) {
      try {
        await nav.share({ files: [file] });
        return "shared";
      } catch (err) {
        // 使用者取消分享也視為已處理，不再往下走。
        if (err instanceof DOMException && err.name === "AbortError") {
          return "shared";
        }
        // 分享失敗（例如已失去使用者手勢）→ 往下退回長按儲存。
      }
    }
  }

  if (!("ontouchstart" in window)) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return "downloaded";
  }
  return "longpress";
}

function DownloadCardButton({
  cardType,
  variant,
  recipientName,
  lunarMonth,
  lunarDateText,
  wish,
  applicantName,
  code,
}: {
  cardType: CardType;
  variant?: number | null;
  recipientName: string;
  lunarMonth?: string | null;
  lunarDateText?: string | null;
  wish: string;
  applicantName: string;
  code: string;
}) {
  const [busy, setBusy] = useState(false);
  const [dlError, setDlError] = useState("");
  const [outcome, setOutcome] = useState<CardImageOutcome | null>(null);

  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setDlError("");
          setOutcome(null);
          try {
            setOutcome(
              await presentCardImage({
                cardType,
                variant,
                recipientName,
                lunarMonth,
                lunarDateText,
                wish,
                applicantName,
                code,
              }),
            );
          } catch {
            setDlError("圖片產生失敗，請再試一次。");
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-full bg-[var(--gold)] px-5 py-2 text-sm font-semibold text-[#241a12] disabled:opacity-60"
      >
        {busy ? "產生圖片中…" : "下載祈福卡圖片"}
      </button>
      <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
        上方卡片本身就是合成好的圖片（已含印在卡面上的姓名
        {cardType === "birthday" ? "與農曆月份" : ""}），長按圖片即可儲存；
        也可以點此按鈕用系統分享或下載存檔。
      </p>
      {outcome === "shared" && (
        <p className="mt-1 text-xs text-[var(--gold)]">
          已開啟分享，請在分享選單中選擇「儲存影像」即可存到相簿。
        </p>
      )}
      {outcome === "downloaded" && (
        <p className="mt-1 text-xs text-[var(--gold)]">已開始下載圖片。</p>
      )}
      {outcome === "longpress" && (
        <p className="mt-1 text-xs font-medium text-[var(--gold)]">
          您的瀏覽器不支援直接下載，請長按上方祈福卡圖片，選擇「儲存影像」即可存到相簿。
        </p>
      )}
      {dlError && (
        <p role="alert" className="mt-1 text-xs text-[#b23a24]">
          {dlError}
        </p>
      )}
    </div>
  );
}

function PrayerCard({
  cardType,
  variant,
  recipientName,
  wish,
  applicantName,
  code,
  lunarDate,
  practiceDurationDays,
}: {
  cardType: CardType;
  variant?: number | null;
  recipientName: string;
  wish: string;
  applicantName: string;
  code?: string;
  lunarDate?: string | null;
  practiceDurationDays?: number | null;
}) {
  const meta = CARD_META[cardType];
  const palette = designOf(cardType, variant);
  // 生日卡月份欄：正式紀錄依 lunarDate 的月份；預覽（尚無 lunarDate）用今天的農曆月份。
  const lunarMonth =
    cardType === "birthday"
      ? (lunarMonthNumber(lunarDate) ?? (lunarDate ? null : taipeiLunarMonthNumber()))
      : null;
  const lunarText = displayLunarDate(lunarDate);

  return (
    <figure className="mx-auto w-full max-w-xl" aria-label={`${meta.name}預覽`}>
        <div className="overflow-hidden rounded-md shadow-[0_18px_40px_rgba(146,94,32,0.28)] ring-1 ring-[#d9b87c]">
          <ComposedCardImage
            cardType={cardType}
            variant={variant}
            recipientName={recipientName}
            lunarMonth={lunarMonth}
            lunarDateText={lunarText}
            wish={wish}
            applicantName={applicantName}
            code={code}
          />
        </div>
        <figcaption className="mt-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left">
          <p className="font-serif-tc text-base font-bold">
            {meta.name}
            <span className="ml-2 text-xs font-normal tracking-wider text-[var(--gold)]">
              {meta.random ? `${palette.label} · 三款隨機` : palette.label}
            </span>
          </p>
          <dl className="mt-2 space-y-1.5 text-sm leading-relaxed">
            <div className="flex gap-2">
              <dt className="shrink-0 text-[var(--dim)]">祈福對象</dt>
              <dd className="font-medium">{recipientName || "祈福對象"}</dd>
            </div>
            {cardType === "birthday" && (
              <div className="flex gap-2">
                <dt className="shrink-0 text-[var(--dim)]">辦理日期</dt>
                <dd>{lunarText ?? "依送件日期對應的農曆日期辦理"}</dd>
              </div>
            )}
            {cardType === "ksitigarbha" && practiceDurationDays != null && (
              <div className="flex gap-2">
                <dt className="shrink-0 text-[var(--dim)]">功課期間</dt>
                <dd className="font-medium">{practiceDurationDays} 天 · 滅定業真言</dd>
              </div>
            )}
            <div className="flex gap-2">
              <dt className="shrink-0 text-[var(--dim)]">祈願</dt>
              <dd className="whitespace-pre-wrap">{wish || "願平安順遂，福慧雙增，所求皆如願。"}</dd>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-[var(--dim)]">
              <span>{code ?? "送出後產生編號"}</span>
              <span>申請人 {applicantName || "—"}</span>
            </div>
          </dl>
          {code && (
            <DownloadCardButton
              cardType={cardType}
              variant={variant}
              recipientName={recipientName}
              lunarMonth={lunarMonth}
              lunarDateText={lunarText}
              wish={wish}
              applicantName={applicantName}
              code={code}
            />
          )}
        </figcaption>
    </figure>
  );
}

/* ---------------- 申請表單 ---------------- */

type Submitted = {
  code: string;
  cardType: CardType;
  variant: number | null;
  practices: string[];
  lunarDate: string | null;
  practiceDurationDays: number | null;
  recipientName: string;
};

function ApplySection({ onSubmitted }: { onSubmitted: () => void }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<"select" | "form">("select");
  const [applicantName, setApplicantName] = useState("");
  const [relation, setRelation] = useState<Relation>("self");
  const [recipientName, setRecipientName] = useState("");
  const [cardType, setCardType] = useState<CardType>("birthday");
  const [selectedPractices, setSelectedPractices] = useState<string[]>([]);
  const [practiceDurationInput, setPracticeDurationInput] = useState("");
  const [previewVariant, setPreviewVariant] = useState(1);
  const [wish, setWish] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState<Submitted | null>(null);
  const [failMsg, setFailMsg] = useState("");

  const meta = CARD_META[cardType];
  const repOpen = repentanceOpen();
  const repLastDay = repentanceLastOpenDay();
  // 故亡親友祈福卡的祈福對象是故亡者，不會有「為自己」的情形，固定為代親友申請。
  const isDeceased = cardType === "deceased";
  const isSelf = !isDeceased && relation === "self";
  const effectiveRecipient = isSelf ? applicantName : recipientName;

  const pickCard = (t: CardType) => {
    if (t === "repentance" && !repOpen) return;
    setCardType(t);
    if (t === "deceased") setRelation("other");
    setSelectedPractices([]);
    setPracticeDurationInput("");
    setPreviewVariant(1);
    setErrors({});
    setStep("form");
  };

  const parsedDurationDays = (() => {
    const trimmed = practiceDurationInput.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isInteger(n) ? n : NaN;
  })();

  const togglePractice = (p: string) => {
    if (meta.practiceMode === "single") {
      setSelectedPractices([p]);
      return;
    }
    setSelectedPractices((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p],
    );
  };

  const submit = useMutation({
    mutationFn: async () =>
      await api.submitApplication({
        applicantName: applicantName.trim(),
        applicantRelation: isDeceased ? "other" : relation,
        recipientName: isSelf ? "" : recipientName.trim(),
        cardType,
        practices: selectedPractices,
        practiceDurationDays: cardType === "ksitigarbha" && typeof parsedDurationDays === "number" && !Number.isNaN(parsedDurationDays) ? parsedDurationDays : null,
        wish: wish.trim(),
      }),
    onSuccess: (res) => {
      setSubmitted({
        code: res.code,
        cardType: res.cardType,
        variant: res.variant,
        practices: res.practices,
        lunarDate: res.lunarDate,
        practiceDurationDays: res.practiceDurationDays,
        recipientName: effectiveRecipient.trim(),
      });
      setFailMsg("");
      queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
    onError: (error) =>
      setFailMsg(
        error.message.includes("懺悔法門") ||
          error.message.includes("功課") ||
          error.message.includes("迴向方式") ||
          error.message.includes("祈福對象")
          ? error.message
          : "送出失敗，請檢查網路後再試一次。",
      ),
    // practiceDurationDays 由 handleSubmit 先驗證，server 再驗證一次
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!applicantName.trim()) next.applicantName = "請填寫申請人稱呼";
    if (!isSelf && !recipientName.trim()) next.recipientName = `請填寫${meta.recipientLabel}`;
    if (cardType === "repentance" && !repOpen)
      next.cardType = "懺悔法門每月 1 日至 10 日開放申請，目前不在開放期間。";
    if (meta.practiceMode === "multiple" && selectedPractices.length === 0)
      next.practice = "請至少選擇一項功課（可複選）";
    if (meta.practiceMode === "single" && selectedPractices.length !== 1)
      next.practice = "請選擇迴向方式";
    if (cardType === "ksitigarbha") {
      if (parsedDurationDays == null) next.practiceDuration = "請填寫功課期間天數";
      else if (Number.isNaN(parsedDurationDays) || parsedDurationDays < 1 || parsedDurationDays > 999)
        next.practiceDuration = "功課期間請填 1 到 999 之間的整數天數，想填幾天就填幾天";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    submit.mutate();
  };

  if (submitted) {
    const drawnDesign = designOf(submitted.cardType, submitted.variant);
    return (
      <section className="mx-auto mt-10 max-w-xl text-center">
        <PrayerCard
          cardType={submitted.cardType}
          variant={submitted.variant}
          recipientName={submitted.recipientName}
          wish={wish}
          applicantName={applicantName}
          code={submitted.code}
          lunarDate={submitted.lunarDate}
          practiceDurationDays={submitted.practiceDurationDays}
        />
        <div className="mt-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-6 py-8">
          <p className="font-serif-tc text-xl font-bold text-[var(--gold)]">申請已送出</p>
          {submitted.variant != null && (
            <p className="mt-2 text-sm text-[var(--dim)]">
              為您抽到的款式是「{drawnDesign.label}」。
            </p>
          )}
          {practiceSummary(submitted.cardType, submitted.practices) && (
            <p className="mt-2 text-sm text-[var(--dim)]">
              {practiceSummary(submitted.cardType, submitted.practices)}
            </p>
          )}
          {practiceDurationText(submitted.practiceDurationDays) && (
            <p className="mt-2 text-sm font-medium text-[var(--text)]">
              {practiceDurationText(submitted.practiceDurationDays)} · 滅定業真言 1,000 遍/天（代親友 108 遍/天）
            </p>
          )}
          {submitted.lunarDate && (
            <p className="mt-2 text-sm text-[var(--dim)]">
              辦理日期：{displayLunarDate(submitted.lunarDate)}（依送件日期換算）
            </p>
          )}
          <p className="mt-2 text-sm text-[var(--dim)]">請記下您的申請編號，查詢進度時輸入編號即可。</p>
          <p className="font-serif-tc mt-5 text-3xl font-black tracking-widest">{submitted.code}</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={onSubmitted}
              className="rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-medium text-[var(--on-accent)]"
            >
              查詢我的進度
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmitted(null);
                setApplicantName("");
                setRecipientName("");
                setRelation("self");
                setSelectedPractices([]);
                setPracticeDurationInput("");
                setWish("");
                setStep("select");
              }}
              className="rounded-full border border-[var(--border)] px-5 py-2 text-sm text-[var(--dim)]"
            >
              再申請一張
            </button>
          </div>
        </div>
      </section>
    );
  }

  const inputCls =
    "w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)] placeholder:text-[#b09468] focus:border-[var(--gold)] focus:outline-none";
  const labelCls = "mb-1.5 block text-sm font-medium";
  const errCls = "mt-1 text-sm text-[#b23a24]";

  if (step === "select") {
    return (
      <section className="mt-8">
        <h2 className="font-serif-tc text-center text-xl font-bold tracking-[0.15em]">
          請選擇要申請的卡片
        </h2>
        <p className="mt-2 text-center text-sm text-[var(--dim)]">
          點選一張卡片，即可進入申請內容。
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CARD_ORDER.map((t) => {
            const m = CARD_META[t];
            const closed = t === "repentance" && !repOpen;
            return (
              <button
                key={t}
                type="button"
                onClick={() => pickCard(t)}
                disabled={closed}
                aria-label={
                  closed
                    ? `${m.name}，目前未開放，下次開放 ${nextRepentanceOpening()}`
                    : t === "repentance" && repLastDay
                      ? `申請${m.name}，今日為本月最後開放日，下次開放 ${nextRepentanceOpening()}`
                      : `申請${m.name}`
                }
                className={`group rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-3 text-left transition-colors hover:border-[var(--gold)] ${
                  closed ? "cursor-not-allowed opacity-55 hover:border-[var(--border)]" : ""
                }`}
              >
                <span className="block overflow-hidden rounded-[8px] ring-1 ring-black/15">
                  <CardArtwork cardType={t} variant={1} />
                </span>
                {m.random && m.designs.length > 1 && (
                  <span className="mt-2 flex gap-1.5" aria-hidden="true">
                    {m.designs.map((d, i) => (
                      <span key={d.label} className="block flex-1 overflow-hidden rounded-[4px] ring-1 ring-black/10">
                        <CardArtwork cardType={t} variant={i + 1} />
                      </span>
                    ))}
                  </span>
                )}
                <span className="font-serif-tc mt-3 block text-lg font-bold leading-snug">{m.name}</span>
                <span className="mt-0.5 block text-xs leading-snug text-[var(--dim)]">
                  {closed ? `目前未開放 · 下次開放 ${nextRepentanceOpening()}` : m.tagline}
                </span>
                {t === "repentance" && repLastDay && (
                  <span className="mt-2 block rounded-[8px] bg-[var(--accent)] px-3 py-2 text-sm font-bold leading-snug text-[var(--on-accent)]">
                    今日為本月最後開放日，下次開放 {nextRepentanceOpening()}
                  </span>
                )}
                {!closed && (
                  <span className="mt-3 inline-block rounded-full bg-[var(--accent)] px-4 py-1.5 text-sm font-medium text-[var(--on-accent)]">
                    申請此卡
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section className="mt-8">
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={() => setStep("select")}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--dim)]"
        >
          ← 重新選擇卡片
        </button>
        <div>
          <h2 className="font-serif-tc text-xl font-bold leading-snug">{meta.name}</h2>
          <p className="text-xs text-[var(--dim)]">{meta.tagline}</p>
        </div>
      </div>
      {cardType === "repentance" && repLastDay && (
        <p className="mb-6 rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 text-base font-bold leading-relaxed text-[var(--on-accent)]">
          今日為本月最後開放日，下次開放 {nextRepentanceOpening()}
        </p>
      )}
      {errors.cardType && <p className={`${errCls} mb-4`}>{errors.cardType}</p>}
      {meta.cardNote && (
        <p className="mb-6 text-sm leading-relaxed text-[var(--dim)]">{meta.cardNote}</p>
      )}
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_520px]">
      <form onSubmit={handleSubmit} noValidate className="order-2 lg:order-1">
        <fieldset>
          <legend className={labelCls}>申請人與祈福對象</legend>
          <div>
            <label htmlFor="applicantName" className={labelCls}>
              申請人稱呼
            </label>
            <input
              {...FIELDS.submitApplication.applicantName}
              id="applicantName"
              className={inputCls}
              placeholder="您的稱呼"
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
            />
            {errors.applicantName && <p className={errCls}>{errors.applicantName}</p>}
          </div>

          {!isDeceased && (
          <div className="mt-5">
            <span className={labelCls} id="relationLabel">
              為誰申請？
            </span>
            <div className="grid gap-2 sm:grid-cols-2" role="group" aria-labelledby="relationLabel">
              {(
                [
                  { value: "self", title: "為自己", desc: "本人就是祈福對象" },
                  { value: "other", title: "代親友申請", desc: "為其他親友祈福" },
                ] as { value: Relation; title: string; desc: string }[]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRelation(opt.value)}
                  aria-pressed={relation === opt.value}
                  className={`rounded-[var(--radius)] border px-3 py-3 text-left ${
                    relation === opt.value
                      ? "border-[var(--gold)] bg-[var(--surface-2)]"
                      : "border-[var(--border)] bg-[var(--surface)]"
                  }`}
                >
                  <span className="font-serif-tc block text-base font-bold">{opt.title}</span>
                  <span className="mt-0.5 block text-xs text-[var(--dim)]">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>
          )}

          {isSelf ? (
            <p className="mt-4 text-sm leading-relaxed text-[var(--dim)]">
              祈福對象即申請人本人，將以您的稱呼印在卡面上。
            </p>
          ) : (
            <div className="mt-5">
              <label htmlFor="recipientName" className={labelCls}>
                {meta.recipientLabel}
              </label>
              <input
                {...FIELDS.submitApplication.recipientName}
                id="recipientName"
                className={inputCls}
                placeholder={meta.recipientPlaceholder}
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
              />
              {errors.recipientName && <p className={errCls}>{errors.recipientName}</p>}
            </div>
          )}
        </fieldset>

        {meta.practiceMode !== "none" && (
          <fieldset className="mt-6">
            <legend className={labelCls}>{meta.practiceLabel}</legend>
            {meta.practiceNote && (
              <p className="mb-2 text-sm leading-relaxed text-[var(--dim)]">{meta.practiceNote}</p>
            )}
            <div className="flex flex-wrap gap-2">
              {meta.practices.map((p) => {
                const selected = selectedPractices.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => togglePractice(p)}
                    aria-pressed={selected}
                    className={`rounded-full px-4 py-2 text-sm transition-colors ${
                      selected
                        ? "bg-[var(--gold)] font-semibold text-[#241a12]"
                        : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
                    }`}
                  >
                    {selected && meta.practiceMode === "multiple" ? "✓ " : ""}
                    {p}
                  </button>
                );
              })}
            </div>
            {meta.practiceMode === "multiple" && selectedPractices.length > 0 && (
              <p className="mt-2 text-xs text-[var(--dim)]">已選 {selectedPractices.length} 項功課</p>
            )}
            {meta.dedication && (
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--dim)]">
                迴向對象：{meta.dedication}
              </p>
            )}
            {errors.practice && <p className={errCls}>{errors.practice}</p>}
          </fieldset>
        )}

        {cardType === "ksitigarbha" && (
          <div className="mt-6">
            <label htmlFor="practiceDurationDays" className={labelCls}>
              功課期間（天數）
            </label>
            <p className="mb-2 text-sm leading-relaxed text-[var(--dim)]">
              滅定業真言 1,000 遍/天（代親友持誦申請 108 遍/天）。天數由您自由決定，想填幾天就填幾天，不限固定天數。
            </p>
            <div className="flex items-center gap-2">
              <input
                {...FIELDS.submitApplication.practiceDurationDays}
                id="practiceDurationDays"
                type="number"
                inputMode="numeric"
                className={inputCls}
                placeholder="請填寫天數，例如 21"
                value={practiceDurationInput}
                onChange={(e) => setPracticeDurationInput(e.target.value)}
                aria-describedby={errors.practiceDuration ? "practiceDurationError" : undefined}
              />
              <span className="shrink-0 text-sm text-[var(--dim)]">天</span>
            </div>
            {errors.practiceDuration && (
              <p id="practiceDurationError" className={errCls}>
                {errors.practiceDuration}
              </p>
            )}
          </div>
        )}

        <div className="mt-6">
          <label htmlFor="wish" className={labelCls}>
            祈願內容（選填）
          </label>
          <textarea
            {...FIELDS.submitApplication.wish}
            id="wish"
            rows={4}
            className={`${inputCls} resize-none leading-relaxed`}
            placeholder="寫下想獻上的祝福，最多 120 字，可留空"
            value={wish}
            onChange={(e) => setWish(e.target.value)}
          />
          <div className="mt-1 flex items-center justify-between">
            {errors.wish ? <p className={errCls}>{errors.wish}</p> : <span />}
            <span className="text-xs text-[var(--dim)]">{wish.length} / 120</span>
          </div>
        </div>

        {failMsg && (
          <p role="alert" className="mt-2 text-sm text-[#b23a24]">
            {failMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={submit.isPending}
          className="font-serif-tc mt-6 w-full rounded-full bg-[var(--accent)] py-3 text-lg font-bold tracking-[0.2em] text-[var(--on-accent)] transition-colors disabled:opacity-60 sm:w-auto sm:px-12"
        >
          {submit.isPending ? "送出中…" : "送出申請"}
        </button>
      </form>

      <div className="order-1 lg:order-2 lg:sticky lg:top-6">
        <p className="mb-3 text-center text-xs tracking-[0.3em] text-[var(--dim)]">即時預覽</p>
        <PrayerCard
          cardType={cardType}
          variant={meta.random ? previewVariant : null}
          recipientName={effectiveRecipient}
          wish={wish}
          applicantName={applicantName}
          practiceDurationDays={cardType === "ksitigarbha" && typeof parsedDurationDays === "number" && !Number.isNaN(parsedDurationDays) ? parsedDurationDays : null}
        />
        {meta.random && (
          <div className="mx-auto mt-4 w-full max-w-xl">
            <div className="grid grid-cols-3 gap-2">
              {meta.designs.map((d, i) => (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => setPreviewVariant(i + 1)}
                  aria-pressed={previewVariant === i + 1}
                  aria-label={`預覽款式：${d.label}`}
                  className={`overflow-hidden rounded-[var(--radius)] border p-1.5 text-xs ${
                    previewVariant === i + 1
                      ? "border-[var(--gold)] bg-[var(--surface-2)] text-[var(--text)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
                  }`}
                >
                  <span className="block overflow-hidden rounded-[6px]">
                    <CardArtwork cardType={cardType} variant={i + 1} />
                  </span>
                  <span className="mt-1.5 block text-center">{d.label}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-center text-xs text-[var(--dim)]">三款隨機，送出申請後隨機抽選一款並固定，查詢時會顯示抽到的那一張。</p>
          </div>
        )}
      </div>
      </div>
    </section>
  );
}

/* ---------------- 功課記錄 ---------------- */

type PracticeProgressItem = Application["progress"][number];

function todayISODate(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function PracticeProgressRow({
  code,
  item,
  adminToken,
  onSaved,
  onError,
}: {
  code: string;
  item: PracticeProgressItem;
  /** 管理員後台使用時帶入工作階段 token（伺服器會驗證授權）；居士查詢頁不帶。 */
  adminToken?: string | null;
  onSaved?: () => void;
  onError: (message: string) => void;
}) {
  const [dateStr, setDateStr] = useState(item.completedDate ?? "");

  const update = useMutation({
    mutationFn: async (args: { completed: boolean; completedDate: string | null }) =>
      await api.updatePracticeProgress({ code, progressId: item.id, adminToken: adminToken ?? null, ...args }),
    onSuccess: () => onSaved?.(),
    onError: () => onError("功課記錄更新失敗，請再試一次。"),
  });

  const toggle = (checked: boolean) => {
    if (checked) {
      const date = dateStr || todayISODate();
      setDateStr(date);
      update.mutate({ completed: true, completedDate: date });
    } else {
      setDateStr("");
      update.mutate({ completed: false, completedDate: null });
    }
  };

  const commitDate = (value: string) => {
    setDateStr(value);
    if (item.completed && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      update.mutate({ completed: true, completedDate: value });
    }
  };

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
      <label className="flex min-w-0 flex-1 items-center gap-2.5">
        <input
          type="checkbox"
          checked={item.completed}
          disabled={update.isPending}
          onChange={(e) => toggle(e.target.checked)}
          aria-label={`功課「${item.practice}」已完成`}
          className="h-5 w-5 shrink-0 accent-[#a87c22]"
        />
        <span
          className={`text-sm leading-snug ${
            item.completed ? "text-[var(--dim)] line-through decoration-[var(--gold)]" : "text-[var(--text)]"
          }`}
        >
          {item.practice}
        </span>
      </label>
      <label className="flex items-center gap-2 text-xs text-[var(--dim)]">
        完成日期
        <input
          type="date"
          value={dateStr}
          disabled={update.isPending}
          onChange={(e) => commitDate(e.target.value)}
          aria-label={`功課「${item.practice}」的完成日期`}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--text)] focus:border-[var(--gold)] focus:outline-none disabled:opacity-60"
        />
      </label>
      {item.completed && (
        <span className="text-xs font-medium text-[var(--gold)]">已完成</span>
      )}
    </li>
  );
}

/**
 * 功課清單：每項功課一列，只有完成打勾與完成日期（不記遍數）。
 * 管理員後台（帶工作階段 token，伺服器驗證授權）與居士查詢頁（以申請編號
 * 回報自己那一筆）共用同一批以申請編號為鍵的記錄。
 */
function PracticeProgressList({
  app,
  adminToken,
  onSaved,
}: {
  app: Application;
  adminToken?: string | null;
  onSaved?: () => void;
}) {
  const [failMsg, setFailMsg] = useState("");
  if (app.progress.length === 0) return null;
  const doneCount = app.progress.filter((p) => p.completed).length;
  return (
    <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-left">
      <p className="text-sm font-medium">
        功課記錄
        <span className="ml-2 text-xs font-normal text-[var(--dim)]">
          已完成 {doneCount} / {app.progress.length} 項 · 完成後打勾並填完成日期即可，不需記遍數
        </span>
      </p>
      <ul className="mt-1 divide-y divide-[var(--border)]">
        {app.progress.map((item) => (
          <PracticeProgressRow
            key={item.id}
            code={app.code}
            item={item}
            adminToken={adminToken}
            onSaved={() => {
              setFailMsg("");
              onSaved?.();
            }}
            onError={setFailMsg}
          />
        ))}
      </ul>
      {failMsg && (
        <p role="alert" className="mt-1 text-sm text-[#b23a24]">
          {failMsg}
        </p>
      )}
    </div>
  );
}

/* ---------------- 進度查詢 ---------------- */

function StatusSteps({ status }: { status: Status }) {
  const current = STATUS_FLOW.findIndex((s) => s.value === status);
  return (
    <ol className="mt-4 flex items-center" aria-label={`目前狀態：${STATUS_LABEL[status]}`}>
      {STATUS_FLOW.map((s, i) => (
        <li key={s.value} className="flex flex-1 items-center last:flex-none">
          <div className="flex flex-col items-center">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold ${
                i <= current
                  ? "border-[var(--gold)] bg-[var(--gold)] text-[#241a12]"
                  : "border-[var(--border)] text-[var(--dim)]"
              }`}
            >
              {i + 1}
            </span>
            <span className={`mt-1.5 whitespace-nowrap text-xs ${i <= current ? "text-[var(--text)]" : "text-[var(--dim)]"}`}>
              {s.label}
            </span>
          </div>
          {i < STATUS_FLOW.length - 1 && (
            <span className={`mx-2 mb-5 h-px flex-1 ${i < current ? "bg-[var(--gold)]" : "bg-[var(--border)]"}`} />
          )}
        </li>
      ))}
    </ol>
  );
}

function LookupSection() {
  const [keyword, setKeyword] = useState("");
  const [searched, setSearched] = useState(false);
  const [failMsg, setFailMsg] = useState("");

  const lookup = useMutation({
    mutationFn: async (kw: string) => await api.lookupApplications({ keyword: kw }),
    onSuccess: () => {
      setSearched(true);
      setFailMsg("");
    },
    onError: () => setFailMsg("查詢失敗，請稍後再試。"),
  });

  const results = lookup.data?.applications ?? [];

  return (
    <section className="mx-auto mt-8 max-w-2xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (keyword.trim()) lookup.mutate(keyword.trim());
        }}
        className="flex gap-2"
      >
        <label htmlFor="lookupKeyword" className="sr-only">
          申請編號
        </label>
        <input
          {...FIELDS.lookupApplications.keyword}
          id="lookupKeyword"
          className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-base text-[var(--text)] placeholder:text-[#b09468] focus:border-[var(--gold)] focus:outline-none"
          placeholder="輸入申請編號（如 QF-2026-0001）"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        <button
          type="submit"
          disabled={lookup.isPending || !keyword.trim()}
          className="shrink-0 rounded-full bg-[var(--accent)] px-6 py-2 text-sm font-medium text-[var(--on-accent)] disabled:opacity-60"
        >
          {lookup.isPending ? "查詢中…" : "查詢"}
        </button>
      </form>
      {failMsg && (
        <p role="alert" className="mt-2 text-sm text-[#b23a24]">
          {failMsg}
        </p>
      )}

      {searched && !lookup.isPending && results.length === 0 && (
        <p className="mt-8 text-center text-sm text-[var(--dim)]">
          找不到符合的申請。請確認輸入的申請編號正確無誤。
        </p>
      )}

      <div className="mt-8 flex flex-col gap-10">
        {results.map((app) => (
          <article key={app.id} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
            <PrayerCard
              cardType={app.cardType}
              variant={app.variant}
              recipientName={app.recipientName}
              wish={app.wish}
              applicantName={app.applicantName}
              code={app.code}
              lunarDate={app.lunarDate}
              practiceDurationDays={app.practiceDurationDays}
            />
            <StatusSteps status={app.status} />
            {practiceSummary(app.cardType, app.practices) && (
              <p className="mt-3 text-center text-sm text-[var(--dim)]">
                {practiceSummary(app.cardType, app.practices)}
                <span className="mt-0.5 block text-xs">{CARD_META[app.cardType].dedication}</span>
              </p>
            )}
            {practiceDurationText(app.practiceDurationDays) && (
              <p className="mt-1.5 text-center text-sm font-medium">
                {practiceDurationText(app.practiceDurationDays)}
              </p>
            )}
            {app.progress.length > 0 && (
              <p className="mt-3 text-center text-xs text-[var(--dim)]">
                做完功課後，可以在下方自行打勾回報完成，並填上完成日期。
              </p>
            )}
            <PracticeProgressList
              app={app}
              onSaved={() => {
                if (keyword.trim()) lookup.mutate(keyword.trim());
              }}
            />
            <p className="mt-3 text-center text-xs text-[var(--dim)]">
              申請時間：{formatDate(app.created_at)}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ---------------- 匯出 Excel ---------------- */

function formatExcelDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  // 以台北時間呈現，避免 Excel 打開時差異
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}/${get("month")}/${get("day")} ${pad(Number(get("hour")))}:${get("minute")}:${get("second")}`;
}

function exportApplicationsToExcel(apps: Application[]) {
  const rows = apps.map((app) => {
    const meta = CARD_META[app.cardType];
    const design = designOf(app.cardType, app.variant);
    const variantLabel = app.variant != null ? design.label : meta.random ? design.label : design.label;
    // 功課清單：以功課記錄為主（地藏卡的實際功課在 progress 裡），沒有記錄時用申請時所選
    let practiceList = "";
    if (app.cardType === "ksitigarbha") {
      const dedication = app.practices[0] ?? "";
      const base = app.progress.length > 0 ? app.progress.map((p) => p.practice).join("、") : "滅定業真言";
      practiceList = dedication ? `${base}（迴向方式：${dedication}）` : base;
    } else if (app.progress.length > 0) {
      practiceList = app.progress.map((p) => p.practice).join("、");
    } else if (app.practices.length > 0) {
      practiceList = app.practices.join("、");
    } else {
      practiceList = "無功課";
    }
    const practiceDetail =
      app.progress.length > 0
        ? app.progress
            .map((p) => `${p.practice}：${p.completed ? `已完成${p.completedDate ? `（${p.completedDate}）` : ""}` : "未完成"}`)
            .join("；")
        : app.practices.length > 0
          ? "尚未建立功課記錄"
          : "無功課";
    return {
      申請編號: app.code,
      申請人稱呼: app.applicantName,
      為誰申請: app.applicantRelation === "self" ? "為自己" : "代親友申請",
      祈福對象: app.recipientName,
      卡片: meta.name,
      款式: variantLabel,
      功課清單: practiceList,
      功課期間天數: app.practiceDurationDays != null ? app.practiceDurationDays : "",
      功課完成狀態與日期: practiceDetail,
      農曆日期: displayLunarDate(app.lunarDate) ?? "",
      祈願內容: app.wish ?? "",
      處理狀態: STATUS_LABEL[app.status],
      申請時間: formatExcelDateTime(app.created_at),
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows, {
    header: ["申請編號", "申請人稱呼", "為誰申請", "祈福對象", "卡片", "款式", "功課清單", "功課期間天數", "功課完成狀態與日期", "農曆日期", "祈願內容", "處理狀態", "申請時間"],
  });
  worksheet["!cols"] = [
    { wch: 16 },
    { wch: 16 },
    { wch: 12 },
    { wch: 16 },
    { wch: 22 },
    { wch: 16 },
    { wch: 42 },
    { wch: 14 },
    { wch: 52 },
    { wch: 16 },
    { wch: 36 },
    { wch: 14 },
    { wch: 20 },
  ];
  // 凍結首列，方便在 Excel 捲動時對照欄位
  worksheet["!freeze"] = { xSplit: 0, ySplit: 1 } as unknown as typeof worksheet["!freeze"];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "祈福卡申請");
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const filename = `祈福卡申請匯出_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}.xlsx`;
  XLSX.writeFile(workbook, filename);
}

/* ---------------- 小秘書：功課統計 ---------------- */

function SecretarySection({ adminToken, onBack }: { adminToken: string; onBack: () => void }) {
  const stats = useQuery({
    queryKey: ["practiceStats", adminToken],
    queryFn: () => api.getPracticeStats({ adminToken }),
  });
  const data = stats.data;

  return (
    <section className="mx-auto mt-8 max-w-3xl" aria-label="小秘書功課統計">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--dim)]"
        >
          ← 返回申請管理
        </button>
        <div>
          <h2 className="font-serif-tc text-xl font-bold leading-snug">小秘書 · 功課統計</h2>
          <p className="text-xs text-[var(--dim)]">專門看居士功課進度，與申請清單分開，方便追蹤未完成項目。</p>
        </div>
      </div>

      {stats.isPending && <p className="mt-8 text-sm text-[var(--dim)]">載入功課統計中…</p>}
      {stats.isError && <p className="mt-8 text-sm text-[#b23a24]">功課統計載入失敗，請重新整理頁面。</p>}

      {data && (
        <div className="mt-6 flex flex-col gap-6">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-center">
              <p className="text-xs text-[var(--dim)]">功課總項數</p>
              <p className="font-serif-tc mt-1 text-2xl font-black">{data.totalPractices}</p>
            </div>
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-center">
              <p className="text-xs text-[var(--dim)]">已完成</p>
              <p className="font-serif-tc mt-1 text-2xl font-black text-[var(--gold)]">{data.completedPractices}</p>
            </div>
            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-center">
              <p className="text-xs text-[var(--dim)]">整體完成率</p>
              <p className="font-serif-tc mt-1 text-2xl font-black">
                {data.totalPractices === 0 ? "—" : `${Math.round((data.completedPractices / data.totalPractices) * 1000) / 10}%`}
              </p>
            </div>
          </div>

          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="font-serif-tc text-base font-bold">各功課項目完成情況</h3>
            {data.byPractice.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--dim)]">目前尚無功課記錄。</p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--border)]">
                {data.byPractice.map((row) => (
                  <li key={row.practice} className="py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-medium">{row.practice}</span>
                      <span className="text-xs text-[var(--dim)]">
                        已完成 {row.completed} · 未完成 {row.incomplete} · 共 {row.total} · {row.rate}%
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-2)]" role="img" aria-label={`${row.practice} 完成率 ${row.rate}%`}>
                      <div className="h-full rounded-full bg-[var(--gold)]" style={{ width: `${row.rate}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="font-serif-tc text-base font-bold">各卡片功課完成情況</h3>
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {data.byCard.map((row) => (
                <li key={row.cardType} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-sm font-medium">{CARD_META[row.cardType].name}</span>
                  {row.total === 0 ? (
                    <span className="text-xs text-[var(--dim)]">無功課</span>
                  ) : (
                    <span className="text-xs text-[var(--dim)]">
                      {row.completed} / {row.total} 已完成 · 未完成 {row.incomplete} · {row.rate}%
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <h3 className="font-serif-tc text-base font-bold">
              還沒完成的居士清單
              <span className="ml-2 text-xs font-normal text-[var(--dim)]">共 {data.unfinished.length} 筆</span>
            </h3>
            {data.unfinished.length === 0 ? (
              <p className="mt-3 rounded-[8px] bg-[var(--surface-2)] px-3 py-3 text-sm text-[var(--gold)]">太好了，目前所有功課都已完成。</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-3">
                {data.unfinished.map((u) => (
                  <li key={u.code} className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-bold">
                        {u.recipientName}
                        <span className="ml-2 text-xs font-normal text-[var(--dim)]">{CARD_META[u.cardType].name}</span>
                      </p>
                      <p className="text-xs text-[var(--dim)]">{u.code}</p>
                    </div>
                    <p className="mt-1 text-xs text-[var(--dim)]">
                      申請人 {u.applicantName} · 已完成 {u.completedPractices} / {u.totalPractices}
                      {u.practiceDurationDays != null && ` · 功課期間 ${u.practiceDurationDays} 天`}
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed">
                      <span className="text-xs text-[var(--dim)]">未完成：</span>
                      {u.unfinishedPractices.join("、")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- 管理員授權（LINE 登入） ---------------- */

const ADMIN_TOKEN_KEY = "qf-admin-session-token";

function loadAdminToken(): string | null {
  try {
    return window.localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

function storeAdminToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else window.localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // 瀏覽器儲存不可用時，token 只留在頁面狀態中，重新整理後需再登入。
  }
}

/**
 * 管理員登入閘門：後台（申請清單、後台統計、小秘書、匯出 Excel）只有授權
 * 管理員能看。管理員以 LINE 登入，伺服器驗證 ID Token 並比對授權管理員
 * 清單後才發給工作階段。
 *
 * LIFF 自動登入：LIFF ID 由後端 getAuthConfig 回傳（環境變數
 * LINE_LIFF_ID），不寫死在前端。在 LINE 內開啟時，載入 LIFF SDK 做
 * liff.init、自動取得 ID Token 呼叫 verifyLineAdmin 完成登入；不在
 * LINE 內開啟時，顯示引導用 LINE 開啟 LIFF 連結的說明。帳號不在授權
 * 清單中時，頁面直接顯示該帳號的 LINE userId 供複製加入清單。手動貼
 * ID Token 的欄位保留為備用。LIFF 尚未接通（後端未設定 LIFF ID 或
 * Channel ID）時，顯示等待接通的狀態、不載入 LIFF SDK，後台維持上鎖。
 */
/**
 * LIFF SDK 以 LINE 官方 CDN script 載入（不用 npm 套件：@line/liff
 * 的 bundle 含 eval()，Muse 平台的封閉打包會拒絕）。只有後端已設定
 * LIFF ID、且進到管理登入頁時才載入；Muse 平台版 LIFF ID 為 null，
 * 永遠不會載入這支 script，行為不變。
 */
interface LiffSdk {
  init(config: { liffId: string }): Promise<void>;
  isInClient(): boolean;
  isLoggedIn(): boolean;
  login(): void;
  logout(): void;
  getIDToken(): string | null;
}

declare global {
  interface Window {
    liff?: LiffSdk;
  }
}

let liffSdkPromise: Promise<LiffSdk> | null = null;

function loadLiffSdk(): Promise<LiffSdk> {
  if (window.liff) return Promise.resolve(window.liff);
  liffSdkPromise ??= new Promise<LiffSdk>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://static.line-scdn.net/liff/edge/2/sdk.js";
    script.async = true;
    script.onload = () => {
      if (window.liff) resolve(window.liff);
      else {
        liffSdkPromise = null;
        reject(new Error("LIFF SDK 載入失敗"));
      }
    };
    script.onerror = () => {
      liffSdkPromise = null;
      script.remove();
      reject(new Error("LIFF SDK 載入失敗"));
    };
    document.head.appendChild(script);
  });
  return liffSdkPromise;
}

type LiffPhase = "idle" | "checking" | "external" | "verifying" | "unauthorized" | "error";

function AdminLoginGate({
  liffReady,
  liffId,
  adminCount,
  sessionExpired,
  suppressAutoLogin,
  onAuthed,
}: {
  liffReady: boolean;
  liffId: string | null;
  adminCount: number;
  sessionExpired: boolean;
  /** 管理員剛主動登出時為 true：不要立刻自動登入回去，等他按登入鈕。 */
  suppressAutoLogin: boolean;
  onAuthed: (token: string) => void;
}) {
  const [idTokenInput, setIdTokenInput] = useState("");
  const [failMsg, setFailMsg] = useState("");
  const [autoFailMsg, setAutoFailMsg] = useState("");
  const [phase, setPhase] = useState<LiffPhase>(suppressAutoLogin ? "idle" : "checking");
  const [unauthorized, setUnauthorized] = useState<{
    lineUserId: string;
    displayName: string | null;
    source: "auto" | "manual";
  } | null>(null);
  const [copiedWhat, setCopiedWhat] = useState<string | null>(null);
  const liffRef = useRef<LiffSdk | null>(null);
  const liffInitializedRef = useRef(false);
  const autoStartedRef = useRef(false);
  const unauthorizedRef = useRef<HTMLDivElement | null>(null);

  const verify = useMutation({
    mutationFn: async (args: { idToken: string; source: "auto" | "manual" }) =>
      await api.verifyLineAdmin({ idToken: args.idToken }),
    onSuccess: (res, args) => {
      setFailMsg("");
      setAutoFailMsg("");
      if (res.authorized) {
        setUnauthorized(null);
        onAuthed(res.token);
      } else {
        // 帳號身分已驗證、只是不在授權清單：直接把 userId 顯示出來供複製。
        setUnauthorized({
          lineUserId: res.lineUserId,
          displayName: res.displayName,
          source: args.source,
        });
        setPhase("unauthorized");
      }
    },
    onError: (error, args) => {
      if (args.source === "auto") {
        setAutoFailMsg(error.message);
        setPhase("error");
      } else {
        setFailMsg(error.message);
      }
    },
  });
  const verifyMutate = verify.mutate;

  /**
   * LIFF 自動登入流程：載入 SDK → liff.init（用後端給的 LIFF ID）→
   * 在 LINE 內才繼續（不在 LINE 內改顯示引導說明）→ 未登入先
   * liff.login() → 取 ID Token 交給後端驗證。
   * forceRelogin 用於憑證失效時：先登出再重新登入，換一張新憑證。
   */
  const startLiffLogin = async (forceRelogin = false) => {
    if (!liffId) return;
    setPhase("checking");
    setAutoFailMsg("");
    setUnauthorized(null);
    try {
      const liff = liffRef.current ?? (await loadLiffSdk());
      liffRef.current = liff;
      if (!liffInitializedRef.current) {
        await liff.init({ liffId });
        liffInitializedRef.current = true;
      }
      if (!liff.isInClient()) {
        setPhase("external");
        return;
      }
      if (forceRelogin && liff.isLoggedIn()) liff.logout();
      if (!liff.isLoggedIn()) {
        setPhase("verifying");
        liff.login();
        return;
      }
      const idToken = liff.getIDToken();
      if (!idToken) {
        setAutoFailMsg(
          "LINE 沒有提供登入憑證（ID Token）。請確認 LIFF 的 Scopes 有勾選 openid，或改用下方備用方式。",
        );
        setPhase("error");
        return;
      }
      setPhase("verifying");
      verifyMutate({ idToken, source: "auto" });
    } catch {
      setAutoFailMsg(
        "LIFF 初始化失敗。請確認是在 LINE 裡開啟本頁、網路正常後再試一次，或改用下方備用方式。",
      );
      setPhase("error");
    }
  };

  // 進入管理登入頁就自動嘗試 LIFF 登入（接通時才跑；剛登出時等使用者按鈕）。
  useEffect(() => {
    if (!liffReady || !liffId || suppressAutoLogin || autoStartedRef.current) return;
    autoStartedRef.current = true;
    void startLiffLogin();
    // startLiffLogin 只在首次進入時自動執行一次，重試由按鈕觸發。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liffReady, liffId, suppressAutoLogin]);

  // 未授權面板出現時捲到它，讓 userId 一眼就看到。
  useEffect(() => {
    if (phase === "unauthorized") {
      unauthorizedRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [phase]);

  const copyText = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWhat(what);
    } catch {
      // 剪貼簿不可用時，退回提示長按／選取複製（文字本身都可選取）。
      setCopiedWhat(null);
    }
  };

  const liffUrl = liffId ? `https://liff.line.me/${liffId}?tab=manage` : null;

  return (
    <section className="mx-auto mt-8 max-w-xl" aria-label="管理員登入">
      <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-6 py-8">
        <h2 className="font-serif-tc text-center text-xl font-bold">管理員登入</h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
          後台的申請清單、統計總覽、小秘書功課統計與匯出 Excel，只有授權管理員能看。管理員以
          LINE 登入，伺服器會驗證 LINE 身分並比對授權管理員清單，不是授權管理員就進不來。居士用申請編號查詢時，只能看到自己那一筆。
        </p>
        {sessionExpired && (
          <p role="alert" className="mt-4 rounded-[8px] bg-[var(--surface-2)] px-3 py-2 text-sm font-medium text-[#b23a24]">
            登入已失效，請重新登入。
          </p>
        )}
        {!liffReady || !liffId || !liffUrl ? (
          <div className="mt-6 rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-4">
            <p className="text-sm font-bold">LINE 登入尚未接通</p>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
              後端尚未設定 LIFF ID 或 Channel ID。等 LIFF 做好、在 Vercel 環境變數填入
              LINE_LIFF_ID 與 LINE_CHANNEL_ID 並重新部署後，管理員即可在此用 LINE
              自動登入。在接通之前，後台維持上鎖，不會顯示任何申請資料、統計或匯出功能。
            </p>
            <button
              type="button"
              disabled
              className="mt-4 w-full cursor-not-allowed rounded-full bg-[#06c755] px-5 py-2.5 text-sm font-bold text-white opacity-50"
            >
              使用 LINE 登入（尚未接通）
            </button>
          </div>
        ) : (
          <>
            <p className="mt-4 text-sm leading-relaxed text-[var(--dim)]">
              目前授權管理員共 {adminCount} 位。
            </p>

            {phase === "checking" && (
              <p className="mt-4 rounded-[8px] bg-[var(--surface-2)] px-4 py-3 text-sm" role="status">
                正在確認 LINE 登入狀態…
              </p>
            )}

            {phase === "verifying" && (
              <p className="mt-4 rounded-[8px] bg-[var(--surface-2)] px-4 py-3 text-sm" role="status">
                已在 LINE 中開啟，正在自動登入驗證…
              </p>
            )}

            {phase === "idle" && (
              <div className="mt-4">
                <p className="text-sm leading-relaxed text-[var(--dim)]">
                  您已登出。點下方按鈕，即可以 LINE 重新登入。
                </p>
                <button
                  type="button"
                  onClick={() => void startLiffLogin()}
                  className="mt-3 w-full rounded-full bg-[#06c755] px-5 py-2.5 text-sm font-bold text-white"
                >
                  使用 LINE 登入
                </button>
              </div>
            )}

            {phase === "external" && (
              <div className="mt-4 rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-4">
                <p className="text-sm font-bold">請用 LINE 開啟這個頁面</p>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
                  管理員自動登入需要在 LINE 裡開啟。點下方按鈕用 LINE 開啟 LIFF
                  連結，開啟後會直接進到管理登入並自動完成登入；也可以把連結複製下來，傳到
                  LINE 裡再點開。
                </p>
                <a
                  href={liffUrl}
                  className="mt-4 flex min-h-9 w-full items-center justify-center rounded-full bg-[#06c755] px-5 py-2.5 text-sm font-bold text-white"
                >
                  用 LINE 開啟
                </a>
                <p className="mt-3 break-all rounded-[8px] bg-[var(--surface)] px-3 py-2 text-xs leading-relaxed text-[var(--dim)] select-all">
                  {liffUrl}
                </p>
                <button
                  type="button"
                  onClick={() => void copyText("liffUrl", liffUrl)}
                  className="mt-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-sm text-[var(--dim)]"
                >
                  {copiedWhat === "liffUrl" ? "已複製連結" : "複製 LIFF 連結"}
                </button>
              </div>
            )}

            {phase === "unauthorized" && unauthorized && (
              <div
                ref={unauthorizedRef}
                role="alert"
                className="mt-4 rounded-[8px] border border-[#e0b4a8] bg-[#fdf0ec] px-4 py-4"
              >
                <p className="text-sm font-bold text-[#b23a24]">
                  這個 LINE 帳號還不在授權管理員清單中
                  {unauthorized.displayName ? `（${unauthorized.displayName}）` : ""}
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
                  您的 LINE 身分已驗證通過，只是還沒被授權。下面是這個帳號的 LINE
                  userId，複製後提供給管理者，加入授權清單（環境變數
                  ADMIN_LINE_USER_IDS）並重新部署，再重新開啟本頁即可自動登入。
                </p>
                <p className="mt-3 text-xs font-medium text-[var(--dim)]">您的 LINE userId</p>
                <p className="mt-1 break-all rounded-[8px] bg-white px-3 py-2 font-mono text-sm font-bold text-[var(--text)] select-all">
                  {unauthorized.lineUserId}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText("userId", unauthorized.lineUserId)}
                    className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-sm font-medium text-[var(--on-accent)]"
                  >
                    {copiedWhat === "userId" ? "已複製 userId" : "複製 userId"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (unauthorized.source === "manual" && idTokenInput.trim()) {
                        verify.mutate({ idToken: idTokenInput.trim(), source: "manual" });
                      } else {
                        void startLiffLogin();
                      }
                    }}
                    disabled={verify.isPending}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-sm text-[var(--dim)] disabled:opacity-60"
                  >
                    已加入清單，重新驗證
                  </button>
                </div>
              </div>
            )}

            {phase === "error" && (
              <div role="alert" className="mt-4 rounded-[8px] bg-[var(--surface-2)] px-4 py-4">
                <p className="text-sm font-medium text-[#b23a24]">
                  {autoFailMsg || "LINE 自動登入失敗，請再試一次。"}
                </p>
                <button
                  type="button"
                  onClick={() => void startLiffLogin(true)}
                  disabled={verify.isPending}
                  className="mt-3 w-full rounded-full bg-[#06c755] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  重新以 LINE 登入
                </button>
              </div>
            )}

            <form
              className="mt-6 border-t border-[var(--border)] pt-5"
              onSubmit={(e) => {
                e.preventDefault();
                const idToken = idTokenInput.trim();
                if (idToken) {
                  setFailMsg("");
                  verify.mutate({ idToken, source: "manual" });
                }
              }}
            >
              <p className="text-sm font-bold">備用方式：手動貼上 ID Token</p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                自動登入無法使用時，可將 LINE 登入取得的 ID Token 貼到下方驗證。
              </p>
              <label htmlFor="lineIdToken" className="mb-1.5 mt-4 block text-sm font-medium">
                LINE ID Token
              </label>
              <textarea
                {...FIELDS.verifyLineAdmin.idToken}
                id="lineIdToken"
                rows={3}
                value={idTokenInput}
                onChange={(e) => setIdTokenInput(e.target.value)}
                placeholder="貼上 LINE 登入取得的 ID Token"
                className="w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[#b09468] focus:border-[var(--gold)] focus:outline-none"
              />
              {failMsg && (
                <p role="alert" className="mt-2 text-sm text-[#b23a24]">
                  {failMsg}
                </p>
              )}
              <button
                type="submit"
                disabled={verify.isPending || !idTokenInput.trim()}
                className="mt-4 w-full rounded-full border border-[#06c755] px-5 py-2.5 text-sm font-bold text-[#049a44] disabled:opacity-60"
              >
                {verify.isPending ? "驗證中…" : "驗證並登入"}
              </button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}

/* ---------------- 申請管理 ---------------- */

function ManageSection() {
  const queryClient = useQueryClient();
  const [adminToken, setAdminToken] = useState<string | null>(() => loadAdminToken());
  const [sessionExpired, setSessionExpired] = useState(false);
  // 管理員主動登出後，先不要讓 LIFF 立刻自動登入回去。
  const [justLoggedOut, setJustLoggedOut] = useState(false);
  const [manageView, setManageView] = useState<"list" | "secretary">("list");
  const [failMsg, setFailMsg] = useState("");
  const [exportMsg, setExportMsg] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const authConfig = useQuery({
    queryKey: ["authConfig"],
    queryFn: () => api.getAuthConfig({}),
  });
  const sessionStatus = useQuery({
    queryKey: ["adminSession", adminToken],
    queryFn: () => api.adminSessionStatus({ token: adminToken ?? "" }),
    enabled: adminToken != null,
  });
  const authenticated = adminToken != null && sessionStatus.data?.authenticated === true;

  // 工作階段失效（過期或被撤銷）時，清掉本機 token，回到登入閘門。
  useEffect(() => {
    if (adminToken != null && sessionStatus.data && !sessionStatus.data.authenticated) {
      storeAdminToken(null);
      setAdminToken(null);
      setSessionExpired(true);
      setManageView("list");
    }
  }, [adminToken, sessionStatus.data]);

  const handleAuthed = (token: string) => {
    storeAdminToken(token);
    setAdminToken(token);
    setSessionExpired(false);
    setJustLoggedOut(false);
  };

  const logout = useMutation({
    mutationFn: async () => await api.adminLogout({ token: adminToken ?? "" }),
    onSettled: () => {
      storeAdminToken(null);
      setAdminToken(null);
      setJustLoggedOut(true);
      setManageView("list");
      queryClient.removeQueries({ queryKey: ["applications"] });
      queryClient.removeQueries({ queryKey: ["adminStats"] });
      queryClient.removeQueries({ queryKey: ["practiceStats"] });
    },
  });

  const list = useQuery({
    queryKey: ["applications", adminToken],
    queryFn: () => api.listApplications({ limit: 100, adminToken: adminToken ?? "" }),
    enabled: authenticated,
  });
  const statsQuery = useQuery({
    queryKey: ["adminStats", adminToken],
    queryFn: () => api.getAdminStats({ adminToken: adminToken ?? "" }),
    enabled: authenticated,
  });

  const exportMutation = useMutation({
    mutationFn: async () => await api.exportApplications({ adminToken: adminToken ?? "" }),
    onSuccess: (res) => {
      try {
        exportApplicationsToExcel(res.applications);
        setExportMsg(`已匯出 ${res.applications.length} 筆申請，請查看下載的 Excel 檔。`);
      } catch {
        setExportMsg("匯出失敗，請再試一次。");
      }
    },
    onError: () => setExportMsg("匯出失敗，請稍後再試。"),
  });

  const update = useMutation({
    mutationFn: async (args: { id: number; status: Status }) =>
      await api.updateStatus({ id: args.id, status: args.status, adminToken: adminToken ?? "" }),
    onSuccess: () => {
      setFailMsg("");
      queryClient.invalidateQueries({ queryKey: ["applications"] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
      queryClient.invalidateQueries({ queryKey: ["practiceStats"] });
    },
    onError: () => setFailMsg("狀態更新失敗，請再試一次。"),
  });

  const apps = list.data?.applications ?? [];
  const stats = statsQuery.data;

  // 尚未通過管理員授權：一律只顯示登入閘門，不載入、不顯示任何後台資料。
  if (!authenticated) {
    if ((adminToken != null && sessionStatus.isPending) || authConfig.isPending) {
      return <p className="mt-8 text-center text-sm text-[var(--dim)]">正在確認管理員登入狀態…</p>;
    }
    return (
      <AdminLoginGate
        liffReady={authConfig.data?.liffReady ?? false}
        liffId={authConfig.data?.liffId ?? null}
        adminCount={authConfig.data?.adminCount ?? 0}
        sessionExpired={sessionExpired}
        suppressAutoLogin={justLoggedOut}
        onAuthed={handleAuthed}
      />
    );
  }

  if (manageView === "secretary") {
    return <SecretarySection adminToken={adminToken ?? ""} onBack={() => setManageView("list")} />;
  }

  return (
    <section className="mx-auto mt-8 max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--dim)]">
          已以管理員身分登入
          {sessionStatus.data?.displayName ? `（${sessionStatus.data.displayName}）` : ""}
        </p>
        <button
          type="button"
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-sm text-[var(--dim)] disabled:opacity-60"
        >
          登出
        </button>
      </div>
      {/* 統計區（頂部，與申請清單分開） */}
      <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4" aria-label="後台統計">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif-tc text-lg font-bold">統計總覽</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => exportMutation.mutate()}
              disabled={exportMutation.isPending}
              className="rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-medium text-[var(--on-accent)] disabled:opacity-60"
            >
              {exportMutation.isPending ? "匯出中…" : "匯出 Excel"}
            </button>
            <button
              type="button"
              onClick={() => setManageView("secretary")}
              className="rounded-full border border-[var(--gold)] bg-[var(--surface-2)] px-5 py-2 text-sm font-medium text-[var(--text)]"
            >
              小秘書 · 功課統計 →
            </button>
          </div>
        </div>
        {exportMsg && <p className="mt-2 text-sm text-[var(--gold)]">{exportMsg}</p>}
        {statsQuery.isPending && <p className="mt-3 text-sm text-[var(--dim)]">統計載入中…</p>}
        {statsQuery.isError && <p className="mt-3 text-sm text-[#b23a24]">統計載入失敗。</p>}
        {stats && (
          <div className="mt-4 flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-[8px] bg-[var(--surface-2)] px-3 py-3 text-center">
                <p className="text-xs text-[var(--dim)]">總筆數</p>
                <p className="font-serif-tc mt-1 text-2xl font-black">{stats.total}</p>
              </div>
              <div className="rounded-[8px] bg-[var(--surface-2)] px-3 py-3 text-center">
                <p className="text-xs text-[var(--dim)]">功課總項數</p>
                <p className="font-serif-tc mt-1 text-2xl font-black">{stats.practiceTotal}</p>
              </div>
              <div className="rounded-[8px] bg-[var(--surface-2)] px-3 py-3 text-center">
                <p className="text-xs text-[var(--dim)]">已完成功課</p>
                <p className="font-serif-tc mt-1 text-2xl font-black text-[var(--gold)]">{stats.practiceCompleted}</p>
              </div>
              <div className="rounded-[8px] bg-[var(--surface-2)] px-3 py-3 text-center">
                <p className="text-xs text-[var(--dim)]">功課完成率</p>
                <p className="font-serif-tc mt-1 text-2xl font-black">{stats.practiceTotal === 0 ? "—" : `${stats.completionRate}%`}</p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium tracking-wide text-[var(--dim)]">各卡片筆數</p>
                <ul className="mt-2 space-y-1.5">
                  {stats.byCard.map((row) => (
                    <li key={row.cardType} className="flex items-center justify-between text-sm">
                      <span>{CARD_META[row.cardType].name}</span>
                      <span className="font-medium">{row.count} 筆</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-medium tracking-wide text-[var(--dim)]">各狀態筆數</p>
                <ul className="mt-2 space-y-1.5">
                  {stats.byStatus.map((row) => (
                    <li key={row.status} className="flex items-center justify-between text-sm">
                      <span>{STATUS_LABEL[row.status]}</span>
                      <span className="font-medium">{row.count} 筆</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="mt-6 text-sm text-[var(--dim)]">
        共 {apps.length} 筆申請。在此調整每筆申請的處理狀態，申請人查詢時會看到最新進度。
      </p>
      {failMsg && (
        <p role="alert" className="mt-2 text-sm text-[#b23a24]">
          {failMsg}
        </p>
      )}
      {list.isPending && <p className="mt-6 text-sm text-[var(--dim)]">載入中…</p>}
      {list.isError && <p className="mt-6 text-sm text-[#b23a24]">載入失敗，請重新整理頁面。</p>}
      {!list.isPending && apps.length === 0 && (
        <p className="mt-10 text-center text-sm text-[var(--dim)]">目前還沒有任何申請。</p>
      )}
      <ul className="mt-4 flex flex-col gap-3">
        {apps.map((app) => (
          <li
            key={app.id}
            className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
          >
            <div className="mb-3 w-40 max-w-full overflow-hidden rounded-[6px] ring-1 ring-black/15 sm:w-48">
              <CardArtwork
                cardType={app.cardType}
                variant={app.variant}
                recipientName={app.recipientName}
                lunarMonth={lunarMonthNumber(app.lunarDate)}
              />
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="font-serif-tc font-bold">
                {app.recipientName}
                <span className="ml-2 text-xs font-normal tracking-wider text-[var(--gold)]">
                  {CARD_META[app.cardType].name}
                  {app.variant != null && ` · ${designOf(app.cardType, app.variant).label}`}
                </span>
              </p>
              <p className="text-xs text-[var(--dim)]">
                {app.code} · {formatDate(app.created_at)}
              </p>
            </div>
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[var(--dim)]">{app.wish}</p>
            {practiceSummary(app.cardType, app.practices) && (
              <p className="mt-1 text-xs text-[var(--dim)]">{practiceSummary(app.cardType, app.practices)}</p>
            )}
            {practiceDurationText(app.practiceDurationDays) && (
              <p className="mt-1 text-xs font-medium">{practiceDurationText(app.practiceDurationDays)}</p>
            )}
            {app.lunarDate && (
              <p className="mt-1 text-xs text-[var(--dim)]">辦理日期：{displayLunarDate(app.lunarDate)}</p>
            )}
            {app.progress.length > 0 &&
              app.progress.every((p) => p.completed) &&
              app.status !== "completed" && (
                <p className="mt-2 rounded-[8px] bg-[var(--surface-2)] px-3 py-2 text-sm font-medium text-[var(--gold)]">
                  功課已全部完成，可視需要將狀態改為「已完成祈福」（不會自動變更，由您決定）。
                </p>
              )}
            {app.progress.length > 0 && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => setExpandedId(expandedId === app.id ? null : app.id)}
                  aria-expanded={expandedId === app.id}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-1.5 text-sm text-[var(--dim)]"
                >
                  {expandedId === app.id ? "收起功課記錄" : "展開功課記錄"}
                  {`（已完成 ${app.progress.filter((p) => p.completed).length} / ${app.progress.length}）`}
                </button>
                {expandedId === app.id && (
                  <PracticeProgressList
                    app={app}
                    adminToken={adminToken}
                    onSaved={() => {
                      queryClient.invalidateQueries({ queryKey: ["applications"] });
                      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
                      queryClient.invalidateQueries({ queryKey: ["practiceStats"] });
                    }}
                  />
                )}
              </div>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="text-xs text-[var(--dim)]">
                申請人 {app.applicantName}
                {app.applicantRelation === "self" ? "（為自己申請）" : "（代親友申請）"}
              </span>
              <label className="ml-auto flex items-center gap-2 text-sm">
                <span className="text-xs text-[var(--dim)]">狀態</span>
                <select
                  aria-label={`${app.code} 的處理狀態`}
                  value={app.status}
                  disabled={update.isPending}
                  onChange={(e) => update.mutate({ id: app.id, status: e.target.value as Status })}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-sm text-[var(--text)] focus:border-[var(--gold)] focus:outline-none"
                >
                  {STATUS_FLOW.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("zh-TW", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// lunar-javascript 未附 TypeScript 型別，這裡宣告本專案用到的最小介面。
declare module "lunar-javascript" {
  export interface LunarLike {
    getMonth(): number;
    getMonthInChinese(): string;
    getDayInChinese(): string;
  }
  export interface SolarLike {
    getLunar(): LunarLike;
  }
  export const Solar: {
    fromDate(date: Date): SolarLike;
    fromYmdHms(
      year: number,
      month: number,
      day: number,
      hour: number,
      minute: number,
      second: number,
    ): SolarLike;
  };
}

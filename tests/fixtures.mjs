import { readFileSync } from "node:fs";

export const AREA = JSON.parse(readFileSync(new URL("../site/data/area.json", import.meta.url), "utf8"));
export const DEMO_SHOPS = AREA.shops;

// 2026-12-28 is a Monday. Times are Asia/Taipei (UTC+8).
export const at = (hhmm, day = "2026-12-28") => new Date(`${day}T${hhmm}:00+08:00`);
export const NOON_MON = at("12:00");
export const MIDNIGHT = at("00:00");
export const WEEKDAYS = [1, 2, 3, 4, 5];
export const shop = (open, close, extra = {}) => ({
  id: "s", name: { zh: "店", en: "Shop" }, lat: 24.1477, lon: 120.6736,
  hours: [{ days: WEEKDAYS, open, close }], items: [],
  source: { kind: "demo", date: "2026-12-25" }, ...extra,
});

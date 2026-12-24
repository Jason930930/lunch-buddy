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

const NO = (keys) => Object.fromEntries(keys.map((key) => [key, false]));
export const item = (o = {}) => ({
  id: "i", name: { zh: "餐", en: "Dish" }, price: 100, kind: "rice", tags: [], ...o,
  diet: { ...NO(["vegan", "vegetarian", "noBeef", "noPork", "halal"]), ...(o.diet?.vegan && { vegetarian: true, noBeef: true, noPork: true }), ...o.diet },
  allergens: { ...NO(["peanut", "shellfish", "gluten", "dairy", "egg", "soy"]), ...o.allergens },
});
export const opt = ({ minutes = 5, open = true, shop: where = shop("11:00", "14:00"), ...dish } = {}) => {
  const it = item(dish);
  return { id: `${where.id}/${it.id}`, shop: where, item: it, minutes, open, needsCheck: false };
};
/** person({budget: [120, 3], walk: [10, 1], allergens: ["peanut"]}) */
export const person = ({ id = "you", diet = [], allergens = [], budget, walk, kinds, tags } = {}) => ({
  id, name: id, hard: { diet, allergens },
  soft: {
    budget: budget ? { max: budget[0], weight: budget[1] } : null,
    walk: walk ? { max: walk[0], weight: walk[1] } : null,
    kinds: { want: [], avoid: [], weight: 1, ...kinds },
    tags: { want: [], weight: 1, ...tags },
  },
});
export const TODAY = { excludeKinds: {}, yesterdayKinds: {}, refused: {}, refusedShops: [], caps: {} };

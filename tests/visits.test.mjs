import assert from "node:assert/strict";
import test from "node:test";
import { toArea } from "../tools/visits.mjs";
import { openStatus, validateShops } from "../site/js/places.js";
import { at } from "./fixtures.mjs";

const draft = {
  id: "campus", name: { zh: "校區", en: "Campus" }, lat: 24.7865, lon: 120.9998, timezone: "Asia/Taipei",
  shops: ["a", "b", "c"].map((id) => ({
    id, name: { zh: `店${id}`, en: `Shop ${id}` }, lat: 24.787, lon: 120.999, stop: 1, where: "一樓", sells: "飯", walk: 4, official: true, items: [],
    hours: [{ days: [1, 2, 3, 4, 5], open: "11:00", close: "13:30" }], hoursUntil: "2027-02-14", source: { kind: "osm", date: "2026-12-21" },
  })),
};
const dish = (more) => ({ key: "k1", zh: "雞腿飯", price: "85", kind: "rice", tags: ["hot"], diet: {}, allergens: {}, ...more });
const visit = (more) => ({ hoursOk: true, source: "visit", date: "2026-12-28", items: [dish()], ...more });
const english = { 雞腿飯: "Chicken leg rice", 湯麵: "Noodle soup" };

test("a visited shop becomes real shop data that passes every check", () => {
  const { area, notes } = toArea(draft, { a: visit() }, english);
  assert.deepEqual([area.shops.length, validateShops(area.shops)], [1, []]);
  const [shop] = area.shops;
  assert.deepEqual(shop.source, { kind: "visit", date: "2026-12-28" });
  assert.deepEqual([shop.items[0].price, shop.items[0].name.en], [85, "Chicken leg rice"]);
  assert.equal(openStatus(shop, at("12:00")), true);
  assert.deepEqual(notes, ["店b: not visited", "店c: not visited"]);
});
test("what nobody asked the shop stays unknown", () => {
  const { area } = toArea(draft, { a: visit({ items: [dish({ allergens: { peanut: true, egg: false }, diet: { vegan: false } })] }) }, english);
  const { diet, allergens } = area.shops[0].items[0];
  assert.deepEqual(allergens, { peanut: true, shellfish: null, gluten: null, dairy: null, egg: false, soy: null });
  assert.deepEqual(diet, { vegan: false, vegetarian: null, noBeef: null, noPork: null, halal: null });
});
test("an empty or strange price is unknown, never free", () => {
  const prices = ["", null, undefined, "時價", "-5", "0"].map((price) =>
    toArea(draft, { a: visit({ items: [dish({ price })] }) }, english).area.shops[0].items[0].price);
  assert.deepEqual(prices, [null, null, null, null, null, null]);
});
test("shops that are gone or have no dishes are left out, with a note", () => {
  const { area, notes } = toArea(draft, { a: visit({ gone: true }), b: visit({ items: [dish({ zh: "  " })] }), c: visit() }, english);
  assert.deepEqual(area.shops.map((shop) => shop.id), ["c"]);
  assert.deepEqual(notes, ["店a: gone", "店b: no dishes yet"]);
});
test("hours that were wrong become unknown until someone writes them down", () => {
  const { area, notes } = toArea(draft, { a: visit({ hoursOk: false, note: "週三休" }), b: visit({ hoursOk: null }), c: visit() }, english);
  assert.deepEqual([area.shops[0].hours, area.shops[0].hoursUntil, area.shops[1].hours?.length], [null, undefined, 1]);
  assert.deepEqual(notes, ["店a: check the hours (週三休)"]);
});
test("a dish without an English name is named in the notes", () => {
  const { notes } = toArea(draft, { a: visit({ items: [dish({ zh: "雞腿飯 " }), dish({ key: "k2", zh: "怪味麵" })] }), b: visit(), c: visit() }, english);
  assert.deepEqual(notes, ["店a: no English name for 怪味麵"]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { todayMenu } from "../shops/template/menu-reader.js";
import { buildShop, checkMenu } from "../tools/build_shops.mjs";

const SHOPS = ["noodle", "rice", "corner"];
const menuOf = (name) => JSON.parse(readFileSync(new URL(`../shops/${name}/menu.json`, import.meta.url), "utf8"));

test("every demo shop says it is a demo, with a date", () => {
  for (const name of SHOPS) {
    const today = todayMenu(menuOf(name));
    assert.equal(today.demo, true, name);
    assert.match(today.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(today.items.length >= 2);
  }
});
test("a sold-out dish is still listed and marked", () => {
  const sold = SHOPS.flatMap((name) => todayMenu(menuOf(name)).items).filter((item) => item.left === 0);
  assert.ok(sold.length >= 1);
  assert.ok(sold.every((item) => item.soldOut === true));
});
test("an unknown amount left is unknown, not sold out", () => {
  const menu = structuredClone(menuOf("rice"));
  menu.items[0].left = null;
  assert.equal(todayMenu(menu).items[0].soldOut, null);
});
test("the demo shops match the prices on the main page", () => {
  const area = JSON.parse(readFileSync(new URL("../site/data/area.json", import.meta.url), "utf8"));
  const price = new Map(area.shops.flatMap((shop) => shop.items.map((item) => [item.id, item.price])));
  for (const item of SHOPS.flatMap((name) => menuOf(name).items)) assert.equal(item.price, price.get(item.id), item.id);
});
test("a new shop needs only its own menu.json", async () => {
  const out = mkdtempSync(join(tmpdir(), "shop-"));
  const menu = { ...menuOf("rice"), name: { zh: "新店 \"<b>", en: "New \"Shop\" <b>" }, demo: false };
  await buildShop(menu, out);
  assert.deepEqual(JSON.parse(readFileSync(join(out, "menu.json"), "utf8")), menu);
  const files = readdirSync(out);
  for (const file of ["index.html", "agent-manifest.json", "lunch_shop.network.json", "runtime", "bridge"]) assert.ok(files.includes(file), file);
  assert.equal(JSON.parse(readFileSync(join(out, "agent-manifest.json"), "utf8")).brand, menu.name.en);
  assert.ok(!readFileSync(join(out, "index.html"), "utf8").includes("<b>"));
});
test("a menu with a missing price or date is refused with the reason", () => {
  const bad = structuredClone(menuOf("rice"));
  bad.items[0].price = "120";
  delete bad.date;
  assert.equal(checkMenu(bad).length, 2);
  assert.deepEqual(checkMenu(menuOf("rice")), []);
});

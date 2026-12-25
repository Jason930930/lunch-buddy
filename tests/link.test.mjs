import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { linkShops } from "../tools/link_shops.mjs";
import { validateShops } from "../site/js/places.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const MARK = "# Demo shops: written by tools/link_shops.mjs";
const area = JSON.parse(read("site/data/area.json"));
for (const shop of area.shops) delete shop.site;
const source = { hocon: 'GUIDE\nWhich tool to call:\n- "What should I eat?" x\nHow to answer after a suggestion:\nEND\n""",\n            "tools": [\n                "menu_clerk"\n            ]\n        },\n    ]\n}\n', manifest: { allowed_peers: [], peer_policy: { mode: "closed", note: "x" } }, area };
const BASE = "https://shops.example/lunch-shops/";

test("the guide can ask each demo shop, and only their origin is allowed", () => {
  const { hocon, manifest } = linkShops(source, BASE);
  for (const name of ["noodle", "rice", "corner"]) {
    assert.equal(hocon.split(`${BASE}${name}/lunch_shop`).length, 3, `${name}: once as a tool, once as a label`);
    assert.ok(hocon.includes(`lunch_shops_${name}_lunch_shop`), `${name}: named in the instructions`);
  }
  assert.deepEqual([manifest.allowed_peers, manifest.peer_policy.mode], [["https://shops.example"], "closed"]);
  assert.ok(hocon.includes(MARK));
});
test("each demo shop on the page links to its own site", () => {
  const { area: linked } = linkShops(source, BASE);
  assert.deepEqual(linked.shops.map((shop) => shop.site).sort(), ["corner", "noodle", "rice"].map((name) => `${BASE}${name}/`));
  assert.deepEqual(validateShops(linked.shops), []);
});
test("linking twice, a changed page or an insecure address is refused", () => {
  assert.throws(() => linkShops({ ...source, hocon: linkShops(source, BASE).hocon }, BASE), /already/);
  assert.throws(() => linkShops({ ...source, hocon: "nothing here" }, BASE), /not found/);
  assert.throws(() => linkShops(source, "http://shops.example/"), /https/);
});
test("a shop's site must be a web address", () => {
  const check = (site) => validateShops([{ ...area.shops[0], site }]).length;
  assert.deepEqual([check("https://a.example/"), check("javascript:alert(1)"), check("nonsense")], [0, 1, 1]);
});

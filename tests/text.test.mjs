import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEXT } from "../site/js/i18n.js";
import { NEEDS, SIGNALS } from "../site/js/needs.js";
import { ALLERGENS, DIETS, KINDS, TAGS } from "../site/js/places.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("every code the program can produce has words", () => {
  const reasons = [...read("../site/js/propose.js").matchAll(/code: (?:[^"\n]*\? )?"(\w+)"(?: : "(\w+)")?/g)].flatMap((found) => [found[1], found[2]]).filter(Boolean);
  assert.ok(reasons.length >= 14, reasons.join());
  const elsewhere = ["ask_shop", "hours_unknown", "price_unknown"];
  const keys = [
    ...reasons.map((code) => (elsewhere.includes(code) ? code : `r_${code}`)), "r_cheaper_total", "r_pricier_total",
    ...[...SIGNALS, "relax"].map((code) => `u_${code}`), ...NEEDS.map((need) => `need_${need}`),
    ...KINDS.map((key) => `k_${key}`), ...TAGS.map((key) => `t_${key}`), ...DIETS.map((key) => `d_${key}`), ...ALLERGENS.map((key) => `a_${key}`),
    ...[...read("../site/app.js").matchAll(/notes(?:\.push\(| = \[)"(\w+)"/g)].map((found) => `n_${found[1]}`),
    ...[...read("../site/js/view.js").matchAll(/\bt\("(\w+)"/g)].map((found) => found[1]),
    ...[...read("../site/index.html").matchAll(/data-t="(\w+)"/g)].map((found) => found[1]),
  ];
  for (const key of keys) for (const lang of ["zh", "en"]) assert.ok(TEXT[lang][key], `${lang}: ${key}`);
});

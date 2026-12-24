// What people may never be offered, judged by its own table and not by the engine's code.
import test from "node:test";
import assert from "node:assert/strict";
import { App } from "../site/app.js";
import { hardCheck } from "../site/js/engine.js";
import { normalizeLimits } from "../site/js/limits.js";
import { validateShops } from "../site/js/places.js";
import { newPerson } from "../site/js/store.js";
import { AREA, DEMO_SHOPS, item, NOON_MON, person } from "./fixtures.mjs";

const UNKNOWN = { diet: Object.fromEntries(["vegan", "vegetarian", "noBeef", "noPork", "halal"].map((key) => [key, null])), allergens: Object.fromEntries(["peanut", "shellfish", "gluten", "dairy", "egg", "soy"].map((key) => [key, null])) };
const nameOnly = (name) => item({ name: { zh: name, en: name }, ...UNKNOWN });
const check = (dish, diet = [], allergens = []) => hardCheck(dish, person({ diet, allergens }));

// Dish ids on the demo menus that each limit rules out, written down by hand.
const FORBIDDEN = {
  halal: ["pork-cutlet-rice", "braised-pork-rice"],
  "清真": ["pork-cutlet-rice", "braised-pork-rice"],
  vegan: ["beef-noodle", "chicken-rice", "pork-cutlet-rice", "braised-pork-rice"],
  "吃素": ["beef-noodle", "chicken-rice", "pork-cutlet-rice", "braised-pork-rice"],
  "eggs": ["chicken-rice", "pork-cutlet-rice"],
  "Egg": ["chicken-rice", "pork-cutlet-rice"],
  "蛋": ["chicken-rice", "pork-cutlet-rice"],
  "對蛋過敏": ["chicken-rice", "pork-cutlet-rice"],
  "wheat": ["beef-noodle", "pork-cutlet-rice"],
  "不吃豬肉": ["pork-cutlet-rice", "braised-pork-rice"],
  "beef": ["beef-noodle"],
};

for (const [word, forbidden] of Object.entries(FORBIDDEN)) {
  for (const field of ["diet", "allergens"]) {
    test(`"${word}" as ${field} never leads to a forbidden dish, whatever is said next`, async () => {
      const { shops: _, ...area } = AREA;
      const p = await App.create({ shops: DEMO_SHOPS, storage: new Map(), area, clock: () => NOON_MON });
      const you = newPerson("you", "");
      you.hard[field] = [word];
      assert.equal(p.setPeople([you]).ok, true);
      for (const code of ["too_expensive", "not_this", "ate_yesterday"]) {
        let { proposal } = await p.propose();
        for (let turn = 0; turn < 6 && proposal.status === "ok"; turn += 1) {
          for (const option of [proposal.main, ...proposal.backups]) assert.ok(!forbidden.includes(option.item.id), `${word}: ${option.item.id}`);
          ({ proposal } = await p.reply([{ personId: "you", code }]));
        }
        while ((await p.undoReply()).ok);
      }
    });
  }
}

test("facts that rule each other out are conflicts even when one is unknown", () => {
  assert.equal(check(item({ diet: { ...UNKNOWN.diet, noPork: false } }), ["halal"]), "conflict");
  assert.equal(check(item({ diet: { ...UNKNOWN.diet, vegetarian: false } }), ["vegan"]), "conflict");
  assert.equal(check(item({ diet: UNKNOWN.diet, allergens: { egg: true } }), ["vegan"]), "conflict");
  assert.equal(check(item({ diet: { ...UNKNOWN.diet, noBeef: false } }), ["vegetarian"]), "conflict");
  assert.equal(check(item({ diet: { ...UNKNOWN.diet, vegan: true, vegetarian: true }, allergens: { dairy: true } }), ["vegan"]), "conflict");
});
test("a name that states the ingredient is a conflict, never a safe answer", () => {
  assert.equal(check(nameOnly("花生湯"), [], ["peanut"]), "conflict");
  assert.equal(check(nameOnly("牛肉麵"), ["vegan"]), "conflict");
  assert.equal(check(nameOnly("滷肉飯"), ["halal"]), "conflict");
  assert.equal(check(nameOnly("Shrimp fried rice"), [], ["shellfish"]), "conflict");
  assert.equal(check(nameOnly("芒果冰"), [], ["芒果"]), "conflict");
  assert.equal(check(nameOnly("鮮奶茶"), [], ["dairy"]), "conflict");
  assert.equal(check(nameOnly("招牌飯"), ["vegan"]), "unknown");
});
test("look-alike names are not mistaken for the ingredient", () => {
  assert.equal(check(nameOnly("素牛肉麵"), ["vegan"]), "unknown");
  assert.equal(check(nameOnly("牛奶糖"), ["noBeef"]), "unknown");
  assert.equal(check(nameOnly("Eggplant rice"), [], ["egg"]), "unknown");
  assert.equal(check(nameOnly("椰奶西米露"), [], ["dairy"]), "unknown");
});
test("what the shop confirmed beats a guess from the name", () => {
  const dish = { ...nameOnly("牛肉湯麵"), diet: { ...UNKNOWN.diet, noBeef: true } };
  assert.equal(check(dish, ["noBeef"]), "ok");
});
test("words people use become the limits we know; the rest is kept", () => {
  assert.deepEqual(normalizeLimits({ diet: ["Vegan "], allergens: ["Peanuts", "牛奶", "小麥", "蝦子", "mango"] }),
    { diet: ["vegan"], allergens: ["peanut", "dairy", "gluten", "shellfish", "mango"] });
  assert.deepEqual(normalizeLimits({ diet: ["蛋素"], allergens: [] }), { diet: ["vegetarian"], allergens: ["dairy"] });
  assert.deepEqual(normalizeLimits({ diet: [], allergens: ["海鮮"] }).allergens, ["shellfish", "海鮮"]);
  assert.deepEqual(normalizeLimits({ diet: [], allergens: ["severe peanut allergy, hives"] }).allergens, ["peanut", "severe peanut allergy, hives"]);
  const once = normalizeLimits({ diet: ["吃素"], allergens: ["海鮮", "nuts"] });
  assert.deepEqual(normalizeLimits(once), once);
});
test("the validator refuses facts that contradict each other", () => {
  const with_ = (change) => { const s = structuredClone(DEMO_SHOPS[0]); change(s.items[1]); return validateShops([s]).length; };
  assert.equal(with_((dish) => { dish.allergens.egg = true; }), 1);
  assert.equal(with_((dish) => { dish.diet.halal = true; dish.diet.vegan = false; dish.diet.vegetarian = false; dish.diet.noPork = false; }), 1);
  assert.equal(validateShops([{ ...DEMO_SHOPS[0], items: undefined }]).length, 1);
});

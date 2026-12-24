import test from "node:test";
import assert from "node:assert/strict";
import { FLOOR, hardCheck, pick, score } from "../site/js/engine.js";
import { item, opt, person, TODAY } from "./fixtures.mjs";

test("the floor is 50", () => assert.equal(FLOOR, 50));
test("spec example: the pho wins although hotpot has the best average", () =>
  assert.equal(pick({
    hotpot: { mei: 95, zhe: 95, you: 35 },
    buffet: { mei: 90, zhe: 40, you: 90 },
    pho: { mei: 70, zhe: 75, you: 75 },
  }), "pho"));
test("a tie goes to the higher minimum", () =>
  assert.equal(pick({ a: { x: 60, y: 90 }, b: { x: 75, y: 75 } }), "b"));
test("a full tie keeps the order given", () => assert.equal(pick({ b: { x: 70 }, a: { x: 70 } }), "b"));
test("nobody above the floor gives null", () => assert.equal(pick({ a: { x: 49 } }), null));
test("exactly the floor is acceptable", () => assert.equal(pick({ a: { x: 50 } }), "a"));

test("an unconfirmed allergen is unknown, never ok", () =>
  assert.equal(hardCheck(item({ allergens: { peanut: null } }), person({ allergens: ["peanut"] })), "unknown"));
test("a known conflict beats an unknown", () =>
  assert.equal(hardCheck(item({ diet: { vegan: null }, allergens: { peanut: true } }), person({ diet: ["vegan"], allergens: ["peanut"] })), "conflict"));
test("a dish that is not vegan conflicts with a vegan", () => {
  assert.equal(hardCheck(item(), person({ diet: ["vegan"] })), "conflict");
  assert.equal(hardCheck(item({ diet: { vegan: true } }), person({ diet: ["vegan"] })), "ok");
});
test("a restriction the data does not know about is unknown, never ok", () =>
  assert.equal(hardCheck(item(), person({ allergens: ["mango"] })), "unknown"));

test("an important need weighs three times a nice one", () =>
  assert.equal(score(opt({ price: 150, minutes: 5 }), person({ budget: [120, 3], walk: [10, 1] }), TODAY), 62.5));
test("no needs at all is a full score", () => assert.equal(score(opt(), person(), TODAY), 100));
test("an unknown price is worth 50", () => assert.equal(score(opt({ price: null }), person({ budget: [120, 3] }), TODAY), 50));
test("each extra minute costs 20", () => assert.equal(score(opt({ minutes: 12 }), person({ walk: [10, 1] }), TODAY), 60));
test("kinds: wanted 100, avoided 0, other 60", () => {
  const p = person({ kinds: { want: ["rice"], avoid: ["soup"] } });
  assert.deepEqual(["rice", "soup", "noodle"].map((kind) => score(opt({ kind }), p, TODAY)), [100, 0, 60]);
});
test("tags score by how many match", () =>
  assert.equal(score(opt({ tags: ["hot"] }), person({ tags: { want: ["hot", "soup"] } }), TODAY), 50));
test("yesterday's kind scores 30 with weight 1", () =>
  assert.equal(score(opt({ price: 100 }), person({ budget: [120, 3] }), { ...TODAY, yesterdayKinds: { you: ["rice"] } }), 82.5));
test("a restriction named like a built-in property is unknown, never ok", () =>
  assert.equal(hardCheck(item(), person({ diet: ["constructor"] })), "unknown"));

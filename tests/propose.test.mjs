import test from "node:test";
import assert from "node:assert/strict";
import { hardCheck } from "../site/js/engine.js";
import { ALLERGENS, DIETS, KINDS, TAGS } from "../site/js/places.js";
import { propose } from "../site/js/propose.js";
import { NOON_MON, opt, person, shop, TODAY } from "./fixtures.mjs";

const at = (id, extra) => shop("11:00", "14:00", { id, ...extra });
const CTX = { now: NOON_MON, rain: false, temp: 25 };
const CHICKEN_120_2MIN = opt({ shop: at("a"), id: "chicken", price: 120, minutes: 2 });
const PORK_75_6MIN = opt({ shop: at("b"), id: "pork", price: 75, minutes: 6 });
const NOODLE = opt({ shop: at("c"), id: "noodle", kind: "noodle", price: 110, minutes: 7 });
const SOUP = opt({ shop: at("d"), id: "soup", kind: "soup", price: 90, minutes: 8, tags: ["soup", "hot"] });
const RICE2 = opt({ shop: at("e"), id: "rice2", price: 80, minutes: 9 });
const YOU = person({ budget: [119, 3] });
const BASE = { options: [CHICKEN_120_2MIN, PORK_75_6MIN, NOODLE, SOUP, RICE2], people: [YOU], today: { ...TODAY, refused: { you: [CHICKEN_120_2MIN.id] } }, ctx: CTX, previous: null };
const codes = (proposal) => proposal.reasons.map((reason) => reason.code);

test("reasons compare with the option just refused", () => {
  const p = propose({ ...BASE, previous: CHICKEN_120_2MIN });
  assert.equal(p.main.item.id, "pork");
  assert.deepEqual(p.reasons.slice(0, 2), [{ code: "cheaper", amount: 45 }, { code: "farther", amount: 4 }]);
});
test("a higher price is admitted, not hidden", () => {
  const p = propose({ ...BASE, options: [NOODLE], previous: PORK_75_6MIN });
  assert.deepEqual(p.reasons[0], { code: "pricier", amount: 35 });
});
test("a refused dish does not come back even when it still scores well", () => {
  const p = propose(BASE);
  assert.ok([p.main, ...p.backups].every((o) => o.id !== CHICKEN_120_2MIN.id));
});
test("backups never repeat a kind", () => {
  const p = propose(BASE);
  const kinds = [p.main, ...p.backups].map((o) => o.item.kind);
  assert.equal(new Set(kinds).size, kinds.length);
  assert.equal(p.backups.length, 2);
});
test("unconfirmed food is used only when nothing confirmed fits, and says ask_shop", () => {
  const people = [person({ allergens: ["peanut"] })];
  const unknown = opt({ shop: at("u"), id: "u", minutes: 1, allergens: { peanut: null } });
  const both = propose({ ...BASE, people, options: [unknown, SOUP] });
  assert.equal(both.main.item.id, "soup");
  const only = propose({ ...BASE, people, options: [unknown] });
  assert.equal(only.main.needsCheck, true);
  assert.ok(codes(only).includes("ask_shop"));
  assert.ok(!codes(only).includes("fits_everyone"));
});
test("everything closed names the next opening", () => {
  const closed = opt({ shop: shop("17:00", "20:00", { id: "late" }), open: false });
  const p = propose({ ...BASE, options: [closed] });
  assert.equal(p.status, "closed");
  assert.equal(p.next.shop.id, "late");
});
test("no fit says which need unlocks the most", () => {
  const p = propose({ ...BASE, today: TODAY, people: [person({ budget: [20, 3], walk: [10, 1] })] });
  assert.equal(p.status, "relax");
  assert.equal(p.cause, "needs");
  assert.deepEqual(p.relax[0], { personId: "you", need: "budget", unlocks: 5 });
});
test("restrictions are never offered for relaxing", () => {
  const p = propose({ ...BASE, people: [person({ diet: ["vegan"] })] });
  assert.deepEqual([p.status, p.cause, p.relax], ["relax", "restrictions", []]);
});
test("having refused everything is said plainly", () => {
  const p = propose({ ...BASE, options: [CHICKEN_120_2MIN] });
  assert.deepEqual([p.status, p.cause], ["relax", "refused"]);
});
test("no shops at all is not a crash", () => assert.equal(propose({ ...BASE, options: [] }).status, "relax"));
test("an excluded kind stays out", () => {
  const p = propose({ ...BASE, today: { ...TODAY, excludeKinds: { you: ["rice"] } } });
  assert.ok([p.main, ...p.backups].every((o) => o.item.kind !== "rice"));
});
test("with no needs, rain brings warm food forward and says so", () => {
  const p = propose({ ...BASE, today: TODAY, people: [person()], ctx: { ...CTX, rain: true } });
  assert.equal(p.main.item.id, "soup");
  assert.ok(codes(p).includes("warm_in_rain"));
});
test("unknown price and unknown hours are said out loud", () => {
  const p = propose({ ...BASE, people: [person()], options: [opt({ price: null, open: null })] });
  assert.ok(codes(p).includes("price_unknown") && codes(p).includes("hours_unknown"));
});

test("in a group everyone gets their own dish at one shop", () => {
  const noodles = at("noodles");
  const beef = opt({ shop: noodles, id: "beef", kind: "noodle", price: 110 });
  const vegan = opt({ shop: noodles, id: "vegan", kind: "noodle", price: 100, diet: { vegan: true } });
  const people = [person({ id: "you", kinds: { want: ["noodle"] } }), person({ id: "mei", diet: ["vegan"] })];
  const p = propose({ ...BASE, today: TODAY, people, options: [beef, vegan, PORK_75_6MIN] });
  assert.equal(p.main.shop.id, "noodles");
  assert.deepEqual(p.main.plates.map((plate) => [plate.personId, plate.item.id]), [["you", "beef"], ["mei", "vegan"]]);
  assert.ok(codes(p).includes("fits_everyone"));
  const spicy = opt({ shop: noodles, id: "spicy", kind: "noodle", tags: ["spicy"], price: 120 });
  people[0] = person({ id: "you", tags: { want: ["spicy"] } });
  const q = propose({ ...BASE, today: TODAY, people, options: [beef, vegan, spicy] });
  assert.deepEqual(q.main.plates.map((plate) => plate.item.id), ["spicy", "vegan"]);
});

test("a shop the group refused does not come back", () => {
  const people = [person({ id: "you" }), person({ id: "mei" })];
  const first = propose({ ...BASE, today: TODAY, people });
  const second = propose({ ...BASE, today: { ...TODAY, refusedShops: [first.main.shop.id] }, people });
  assert.ok([second.main, ...second.backups].every((o) => o.shop.id !== first.main.shop.id));
});

test("after too expensive, a pricier dish is never the answer", () => {
  const today = { ...TODAY, refused: { you: [PORK_75_6MIN.id] }, caps: { you: { price: 74 } } };
  const p = propose({ ...BASE, people: [person({ budget: [74, 3], walk: [30, 3], kinds: { want: ["noodle", "soup"] } })], today, previous: PORK_75_6MIN });
  assert.deepEqual([p.status, p.cause], ["relax", "needs"]);
  assert.equal(p.relax[0].need, "budget");
});
test("after too far, a farther shop is never the answer", () => {
  const p = propose({ ...BASE, people: [person()], today: { ...TODAY, caps: { you: { minutes: 6 } } } });
  assert.ok([p.main, ...p.backups].every((o) => o.minutes <= 6));
});
test("equal dishes keep the menu's own order", () => {
  const where = at("m");
  const p = propose({ ...BASE, today: TODAY, people: [person()], options: [opt({ shop: where, id: "special", price: 120 }), opt({ shop: where, id: "cheap", price: 60 })] });
  assert.equal(p.main.item.id, "special");
});

function randomGroup(seed) {
  let state = seed + 1;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const some = (list, chance) => list.filter(() => random() < chance);
  const fact = () => [true, false, null][Math.floor(random() * 3)];
  const facts = (keys) => Object.fromEntries(keys.map((key) => [key, fact()]));
  const options = Array.from({ length: 24 }, (_, i) => opt({
    shop: at(`s${i % 8}`), id: `i${i}`, minutes: 1 + (i % 8) * 2, open: i % 8 === 7 ? null : true,
    price: random() < 0.1 ? null : 40 + Math.floor(random() * 200), kind: KINDS[Math.floor(random() * KINDS.length)],
    tags: some(TAGS, 0.4), diet: facts(DIETS), allergens: facts(ALLERGENS),
  }));
  const people = Array.from({ length: 1 + (seed % 4) }, (_, i) => person({
    id: `p${i}`, diet: some(DIETS, 0.2), allergens: some(ALLERGENS, 0.15),
    budget: random() < 0.6 ? [60 + Math.floor(random() * 150), 3] : undefined, tags: { want: some(TAGS, 0.2) },
  }));
  return { options, people, today: TODAY, ctx: CTX, previous: null };
}
test("200 random groups never get a known conflict", () => {
  let served = 0;
  for (let seed = 0; seed < 200; seed++) {
    const group = randomGroup(seed);
    const p = propose(group);
    if (p.status !== "ok") continue;
    served += 1;
    for (const option of [p.main, ...p.backups]) {
      assert.equal(option.plates.length, group.people.length);
      for (const who of group.people) {
        const plate = option.plates.find((candidate) => candidate.personId === who.id);
        const check = hardCheck(plate.item, who);
        assert.notEqual(check, "conflict");
        if (check === "unknown") assert.equal(option.needsCheck, true);
      }
    }
  }
  assert.ok(served >= 60, `only ${served} groups got a proposal`);
});

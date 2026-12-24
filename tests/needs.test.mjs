import test from "node:test";
import assert from "node:assert/strict";
import { applySignals, effectivePeople, forget, promote, rollDay, undo } from "../site/js/needs.js";
import { EMPTY_STATE } from "../site/js/store.js";
import { opt } from "./fixtures.mjs";

const [D1, D2, D3] = ["2026-12-28", "2026-12-29", "2026-12-30"];
const CHICKEN_120_2MIN = opt({ id: "chicken", price: 120, minutes: 2 });
const NOODLE = opt({ id: "noodle", kind: "noodle", price: 110 });
const sig = (code, value, personId = "you") => ({ personId, code, value });
const soft = (state, id = "you") => effectivePeople(state).find((person) => person.id === id).soft;
const wantSoupOn = (days) => days.reduce((state, day) => applySignals(state, [sig("want_tag", "soup")], NOODLE, day), EMPTY_STATE);

test("too expensive caps today's budget just below the refused price", () => {
  const s = applySignals(EMPTY_STATE, [sig("too_expensive")], CHICKEN_120_2MIN, D1);
  assert.deepEqual(soft(s).budget, { max: 119, weight: 3 });
});
test("two signals in one reply both apply", () => {
  const s = applySignals(EMPTY_STATE, [sig("too_expensive"), sig("too_far")], CHICKEN_120_2MIN, D1);
  assert.equal(soft(s).budget.max, 119);
  assert.deepEqual(soft(s).walk, { max: 1, weight: 3 });
});
test("today's caps follow the strictest reply and end with the day", () => {
  const one = applySignals(EMPTY_STATE, [sig("too_expensive"), sig("too_far")], CHICKEN_120_2MIN, D1);
  const two = applySignals(one, [sig("too_expensive")], NOODLE, D1);
  assert.deepEqual(two.today.caps, { you: { price: 109, minutes: 1 } });
  assert.deepEqual(rollDay(two, D2).today.caps, {});
});
test("the refused option is remembered for today", () => {
  const s = applySignals(EMPTY_STATE, [sig("too_expensive")], CHICKEN_120_2MIN, D1);
  assert.deepEqual(s.today.refused, { you: [CHICKEN_120_2MIN.id] });
});
test("applying never changes its input", () => {
  const before = structuredClone(EMPTY_STATE);
  applySignals(EMPTY_STATE, [sig("not_this")], NOODLE, D1);
  assert.deepEqual(EMPTY_STATE, before);
});
test("not_this removes the kind today only", () => {
  const s = applySignals(EMPTY_STATE, [sig("not_this")], NOODLE, D1);
  assert.ok(s.today.excludeKinds.you.includes("noodle"));
  assert.equal(promote(s.log).length, 0);
  assert.deepEqual(rollDay(s, D2).today.excludeKinds, {});
});
test("not_this never becomes long term, however many days", () => {
  const s = [D1, D2, D3].reduce((state, day) => applySignals(state, [sig("not_this")], NOODLE, day), EMPTY_STATE);
  assert.equal(promote(s.log).length, 0);
});
test("ate_yesterday lowers the kind today and is not a lasting preference", () => {
  const s = applySignals(EMPTY_STATE, [sig("ate_yesterday")], NOODLE, D1);
  assert.deepEqual(s.today.yesterdayKinds, { you: ["noodle"] });
  assert.deepEqual(rollDay(s, D2).today.yesterdayKinds, {});
});
test("what was eaten yesterday is known without being told", () => {
  const s = rollDay({ ...EMPTY_STATE, eaten: [{ date: D1, kind: "rice" }] }, D2);
  assert.deepEqual(s.today.yesterdayKinds, { you: ["rice"] });
  assert.deepEqual(rollDay(s, D3).today.yesterdayKinds, {});
});
test("a preference becomes long term on the third different day", () => {
  assert.equal(promote(wantSoupOn([D1, D1, D2]).log).length, 0);
  const s = wantSoupOn([D1, D2, D3]);
  assert.equal(promote(s.log).length, 1);
  assert.deepEqual(soft(rollDay(s, "2027-01-20")).tags.want, ["soup"]);
});
test("a lasting budget uses the loosest of the days", () => {
  const s = [[D1, 120], [D2, 100], [D3, 150]].reduce((state, [day, price]) =>
    applySignals(state, [sig("too_expensive")], opt({ price }), day), EMPTY_STATE);
  assert.equal(promote(s.log)[0].value, 149);
});
test("only today's budget applies on an ordinary next day", () => {
  const s = applySignals(EMPTY_STATE, [sig("too_expensive")], CHICKEN_120_2MIN, D1);
  assert.equal(soft(rollDay(s, D2)).budget, null);
});
test("one person's reply leaves the others alone", () => {
  const two = { ...EMPTY_STATE, people: [EMPTY_STATE.people[0], { ...structuredClone(EMPTY_STATE.people[0]), id: "mei" }] };
  const s = applySignals(two, [sig("too_expensive", undefined, "mei")], CHICKEN_120_2MIN, D1);
  assert.equal(soft(s, "you").budget, null);
  assert.equal(soft(s, "mei").budget.max, 119);
});
test("in a group the price is that of the person's own plate", () => {
  const option = { ...CHICKEN_120_2MIN, plates: [{ personId: "you", item: opt({ price: 90 }).item }] };
  assert.equal(soft(applySignals(EMPTY_STATE, [sig("too_expensive")], option, D1)).budget.max, 89);
});
test("too expensive with an unknown price refuses it without inventing a budget", () => {
  const s = applySignals(EMPTY_STATE, [sig("too_expensive")], opt({ price: null }), D1);
  assert.equal(soft(s).budget, null);
  assert.equal(s.today.refused.you.length, 1);
});
test("wanting something the current option lacks moves on from it", () => {
  assert.equal(applySignals(EMPTY_STATE, [sig("want_tag", "soup")], NOODLE, D1).today.refused.you.length, 1);
  assert.equal(applySignals(EMPTY_STATE, [sig("want_kind", "noodle")], NOODLE, D1).today.refused.you, undefined);
});
test("undo takes back the whole last reply", () => {
  const one = applySignals(EMPTY_STATE, [sig("too_far")], CHICKEN_120_2MIN, D1);
  const two = applySignals(one, [sig("too_expensive"), sig("not_this")], CHICKEN_120_2MIN, D1);
  assert.deepEqual(undo(two, D1).today, one.today);
});
test("forgetting works for today's and for long-term entries", () => {
  const s = applySignals(EMPTY_STATE, [sig("too_far")], CHICKEN_120_2MIN, D1);
  assert.equal(soft(forget(s, s.log[0].id, D1)).walk, null);
  const long = wantSoupOn([D1, D2, D3]);
  assert.equal(promote(forget(long, promote(long.log)[0].id, D3).log).length, 0);
});

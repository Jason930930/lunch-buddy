import test from "node:test";
import assert from "node:assert/strict";
import { applySignals } from "../site/js/needs.js";
import { EMPTY_STATE, loadState, saveState } from "../site/js/store.js";
import { opt } from "./fixtures.mjs";

const THROWS = { get() { throw new Error("blocked"); }, set() { throw new Error("full"); } };

test("state survives saving and loading", () => {
  const storage = new Map();
  const state = applySignals(EMPTY_STATE, [{ personId: "you", code: "too_far" }], opt(), "2026-12-28");
  assert.equal(saveState(storage, state), true);
  assert.deepEqual(loadState(storage), state);
});
test("damaged or blocked storage starts fresh instead of crashing", () => {
  assert.deepEqual(loadState(new Map([["lunch", "{oops"]])), EMPTY_STATE);
  assert.deepEqual(loadState(new Map([["lunch", '{"people":5}']])), EMPTY_STATE);
  assert.deepEqual(loadState(new Map([["lunch", "null"]])), EMPTY_STATE);
  assert.deepEqual(loadState(THROWS), EMPTY_STATE);
});
test("a full or blocked store reports false instead of throwing", () => assert.equal(saveState(THROWS, EMPTY_STATE), false));
test("nothing stored gives a separate empty state each time", () => {
  loadState(new Map()).log.push(1);
  assert.equal(loadState(new Map()).log.length, 0);
});

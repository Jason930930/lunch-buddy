import test from "node:test";
import assert from "node:assert/strict";
import { App } from "../site/app.js";
import { DEMO_SHOPS } from "./fixtures.mjs";

test("getState lists the demo shops and says it is demo data", async () => {
  const page = await App.create({ shops: DEMO_SHOPS, storage: new Map() });
  const s = page.getState();
  assert.equal(s.shops.length, 3);
  assert.equal(s.demo, true);
  assert.equal(s.proposal, null);
});

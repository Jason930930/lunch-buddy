import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { App } from "../site/app.js";
import { ACTIONS } from "../site/site-actions.js";
import { AREA, DEMO_SHOPS, NOON_MON } from "./fixtures.mjs";

const action = (name) => ACTIONS.find((candidate) => candidate.name === name);
const run = (name, args = {}) => action(name).execute(args);
const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
async function openPage() {
  const { shops: _, ...area } = AREA;
  App.page = await App.create({ shops: DEMO_SHOPS, storage: new Map(), area, clock: () => NOON_MON });
}

test("record_reply accepts only known signals", () => {
  const codes = action("record_reply").inputSchema.properties.signals.items.properties.code.enum;
  assert.deepEqual(codes, ["too_expensive", "too_far", "ate_yesterday", "not_this", "want_kind", "want_tag"]);
});
test("actions return what the page returns", async () => {
  await openPage();
  assert.deepEqual(await run("propose_lunch"), await App.page.propose());
});
test("a reply through the action moves the page on", async () => {
  await openPage();
  await run("propose_lunch");
  const r = await run("record_reply", { signals: [{ person: "you", code: "too_expensive" }] });
  assert.equal(r.ok, true);
  assert.equal(r.proposal.main.item.id, "braised-pork-rice");
  assert.equal(App.page.getState().proposal.main.id, r.proposal.main.id);
});
test("set_people adds companions by name and keeps what is already known", async () => {
  await openPage();
  await run("set_people", { companions: [{ name: "小美", diet: ["vegan"], allergens: ["peanut"] }] });
  const r = await run("set_people", { companions: [{ name: "小美", max_price: 130 }, { name: "Zhe", want_tags: ["spicy"] }] });
  assert.equal(r.ok, true);
  const [you, mei, zhe] = App.page.getState().statedPeople;
  assert.equal(you.id, "you");
  assert.deepEqual([mei.name, mei.hard, mei.soft.budget], ["小美", { diet: ["vegan"], allergens: ["peanut"] }, { max: 130, weight: 3 }]);
  assert.deepEqual(zhe.soft.tags.want, ["spicy"]);
});
test("a companion left out of the list is no longer eating; leaving the list out changes nobody", async () => {
  await openPage();
  await run("set_people", { companions: [{ name: "Mei" }, { name: "Zhe" }] });
  await run("set_people", { companions: [{ name: "Zhe" }] });
  assert.deepEqual(App.page.getState().people.map((p) => p.name), ["", "Zhe"]);
  await run("set_people", { visitor: { allergens: ["peanut"] } });
  assert.deepEqual(App.page.getState().people.map((p) => p.name), ["", "Zhe"]);
  assert.deepEqual(App.page.getState().people[0].hard.allergens, ["peanut"]);
});
test("a companion can reply by name, whatever the case", async () => {
  await openPage();
  await run("set_people", { companions: [{ name: "Mei" }] });
  await run("propose_lunch");
  const r = await run("record_reply", { signals: [{ person: "mei", code: "too_far" }] });
  assert.equal(r.ok, true);
  assert.equal((await run("record_reply", { signals: [{ person: "ghost", code: "too_far" }] })).ok, false);
});
test("the food-limits question is asked once", async () => {
  await openPage();
  assert.equal((await run("propose_lunch")).askAboutLimits, true);
  await run("set_people", { visitor: {} });
  assert.equal((await run("propose_lunch")).askAboutLimits, false);
});
test("choose_option returns the slip", async () => {
  await openPage();
  const { proposal } = await run("propose_lunch");
  assert.equal((await run("choose_option", { option_id: proposal.main.id })).slip.price, 120);
});
test("the state for agents leaves out nothing they must say, and is small", async () => {
  await openPage();
  const state = await run("get_lunch_state");
  assert.equal(state.demo, true);
  assert.ok(state.shops[0].items.length);
  assert.ok(JSON.stringify(state).length < 6000);
});
test("the manifest and the agents list every action", () => {
  const names = ACTIONS.map((candidate) => candidate.name).sort();
  assert.deepEqual([...json("../site/agent-manifest.json").actions.agentTools].sort(), names);
  const network = JSON.stringify(json("../site/lunch_companion.network.json"));
  for (const name of names) assert.ok(network.includes(`website_${name}`), name);
});
test("every action refuses unknown fields", () => {
  for (const { inputSchema } of ACTIONS) assert.equal(inputSchema.additionalProperties, false);
});
test("an agent can add an allergy but never drop one", async () => {
  await openPage();
  await run("set_people", { visitor: { allergens: ["peanut"], diet: ["noBeef"] } });
  await run("set_people", { visitor: { allergens: ["egg"], diet: [] } });
  assert.deepEqual(App.page.getState().people[0].hard, { diet: ["noBeef"], allergens: ["peanut", "egg"] });
});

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
test("people leave only when named, and their food limits are still known when they return", async () => {
  await openPage();
  await run("set_people", { companions: [{ name: "Mei", allergens: ["peanut"] }, { name: "Zhe" }] });
  await run("set_people", { companions: [{ name: "Zhe", max_price: 100 }] });
  const names = () => App.page.getState().people.map((p) => p.name);
  assert.deepEqual(names(), ["", "Mei", "Zhe"]);
  assert.equal((await run("set_people", { leaving: ["mei"] })).ok, true);
  assert.deepEqual(names(), ["", "Zhe"]);
  await run("set_people", { companions: [{ name: "MEI" }] });
  assert.deepEqual(App.page.getState().people.find((p) => p.name === "Mei").hard.allergens, ["peanut"]);
  assert.equal((await run("set_people", { leaving: ["Bob"] })).ok, false);
});
test("a person added on the page is not dropped by an agent's partial list", async () => {
  await openPage();
  const { person } = App.page.addPerson("Friend 2");
  App.page.updatePerson({ ...person, hard: { diet: [], allergens: ["peanut"] } });
  await run("set_people", { companions: [{ name: "小美" }] });
  assert.deepEqual(App.page.getState().people.map((p) => p.name), ["", "Friend 2", "小美"]);
});
test("answering that there are no limits keeps the suggestion, so OK still works", async () => {
  await openPage();
  const { proposal } = await run("propose_lunch");
  await run("set_people", { visitor: {} });
  assert.equal((await run("choose_option", { option_id: proposal.main.id })).ok, true);
});
test("relaxing a need works when nothing fits, by tool and by a new limit", async () => {
  for (const relax of [() => run("relax_need", { person: "you", need: "budget" }), async () => { await run("set_people", { visitor: { max_price: 300 } }); return run("propose_lunch"); }]) {
    await openPage();
    await run("propose_lunch");
    await run("record_reply", { signals: [{ person: "you", code: "too_expensive" }] });
    const stuck = (await run("record_reply", { signals: [{ person: "you", code: "too_expensive" }] })).proposal;
    assert.equal(stuck.status, "relax");
    assert.equal(stuck.relax[0].need, "budget");
    assert.equal((await relax()).proposal.status, "ok");
  }
});
test("an agent can take back the last reply", async () => {
  await openPage();
  const first = (await run("propose_lunch")).proposal.main.id;
  await run("record_reply", { signals: [{ person: "you", code: "not_this" }] });
  assert.equal((await run("undo_last_reply")).proposal.main.id, first);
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

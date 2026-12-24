// Several people, several days, two tabs: what one of them does must not spoil another.
import test from "node:test";
import assert from "node:assert/strict";
import { App } from "../site/app.js";
import { parseMenu } from "../site/js/menu.js";
import { toOptions } from "../site/js/places.js";
import { propose } from "../site/js/propose.js";
import { AREA, at, DEMO_SHOPS, NOON_MON, opt, person, shop, TODAY } from "./fixtures.mjs";

const CORNER = DEMO_SHOPS.filter((s) => s.id === "demo-corner");
const RICE = DEMO_SHOPS.filter((s) => s.id === "demo-rice");
const CTX = { now: NOON_MON, rain: false, temp: 25 };
async function open({ shops = DEMO_SHOPS, storage = new Map(), clock = () => NOON_MON } = {}) {
  const { shops: _, ...area } = AREA;
  return App.create({ shops, storage, area, clock, geo: async () => ({ lat: AREA.lat, lon: AREA.lon }) });
}
function join(page, name, hard = {}, soft = {}) {
  const { person: made } = page.addPerson(name);
  page.updatePerson({ ...made, hard: { ...made.hard, ...hard }, soft: { ...made.soft, ...soft } });
  return made.id;
}
const plateOf = (option, id) => option.plates.find((plate) => plate.personId === id).item;

test("one person's too expensive looks for a cheaper dish at the same shop first", async () => {
  const p = await open({ shops: CORNER });
  const mei = join(p, "Mei", { diet: ["vegan"] });
  const before = (await p.propose()).proposal.main;
  assert.equal(plateOf(before, mei).price, 100);
  const { proposal } = await p.reply([{ personId: mei, code: "too_expensive" }]);
  assert.equal(proposal.status, "ok");
  assert.equal(plateOf(proposal.main, mei).price, 90);
  assert.equal(plateOf(proposal.main, "you").id, plateOf(before, "you").id);
});
test("one person not wanting rice does not take rice from the others", async () => {
  const p = await open({ shops: CORNER });
  const zhe = join(p, "Zhe");
  await p.propose();
  const { proposal } = await p.reply([{ personId: zhe, code: "not_this" }]);
  assert.equal(plateOf(proposal.main, "you").kind, "rice");
  assert.notEqual(plateOf(proposal.main, zhe).kind, "rice");
});
test("when someone leaves, their replies leave with them, and a new person inherits nothing", async () => {
  const p = await open();
  const zhe = join(p, "Zhe");
  await p.propose();
  await p.reply([{ personId: zhe, code: "too_expensive" }, { personId: zhe, code: "too_far" }]);
  p.removePerson(zhe);
  assert.deepEqual(p.getState().learned.today, []);
  const fresh = join(p, "New");
  assert.notEqual(fresh, zhe);
  assert.equal(p.getState().people.at(-1).soft.budget, null);
  assert.equal((await p.propose()).proposal.status, "ok");
});
test("someone who left can come back with their limits, or be deleted for good", async () => {
  const p = await open();
  const mei = join(p, "Mei", { allergens: ["peanut"] });
  p.removePerson(mei);
  assert.deepEqual(p.getState().away.map((one) => one.name), ["Mei"]);
  p.returnPerson(mei);
  assert.deepEqual(p.getState().people.at(-1).hard.allergens, ["peanut"]);
  p.removePerson(mei);
  assert.equal(p.forgetPerson(mei).ok, true);
  assert.equal(p.getState().away.length, 0);
  assert.equal(p.returnPerson(mei).ok, false);
});
test("a second tab never erases an allergy", async () => {
  const storage = new Map();
  const [a, b] = [await open({ storage }), await open({ storage })];
  await b.propose();
  const [you] = a.getState().statedPeople;
  a.updatePerson({ ...you, hard: { diet: [], allergens: ["peanut"] } });
  await b.propose();
  await b.reply([{ personId: "you", code: "too_far" }]);
  b.addPerson("Zhe");
  assert.deepEqual((await open({ storage })).getState().people[0].hard.allergens, ["peanut"]);
  assert.deepEqual(b.getState().people[0].hard.allergens, ["peanut"]);
});
test("a change in another tab removes a suggestion made without it", async () => {
  const storage = new Map();
  const [a, b] = [await open({ storage }), await open({ storage })];
  await b.propose();
  const [you] = a.getState().statedPeople;
  a.updatePerson({ ...you, hard: { diet: ["vegan"], allergens: [] } });
  assert.equal(b.getState().proposal, null);
});
test("yesterday's kind is a last resort, not a ban, and is said out loud", async () => {
  const storage = new Map();
  const p = await open({ shops: RICE, storage });
  p.accept((await p.propose()).proposal.main.id);
  const next = await open({ shops: RICE, storage, clock: () => at("12:00", "2026-12-29") });
  const { proposal } = await next.propose();
  assert.equal(proposal.status, "ok");
  assert.ok(proposal.reasons.some((reason) => reason.code === "same_as_yesterday"));
});
test("what was eaten can be seen and deleted", async () => {
  const p = await open();
  p.accept((await p.propose()).proposal.main.id);
  const [meal] = p.getState().eaten;
  assert.equal(p.forget(`eaten:${meal.date}`).ok, true);
  assert.equal(p.getState().eaten.length, 0);
});
test("a later wish wins over an earlier refusal of the same kind", async () => {
  const p = await open({ shops: CORNER });
  await p.propose();
  await p.reply([{ personId: "you", code: "not_this" }]);
  const { proposal } = await p.reply([{ personId: "you", code: "want_kind", value: "rice" }]);
  assert.ok(p.getState().people[0].soft.kinds.want.includes("rice"));
  assert.equal(p.state.today.excludeKinds.you?.includes("rice") ?? false, false);
  assert.ok(proposal);
});
test("relaxing counts for today, shows in the list and can be undone", async () => {
  const p = await open();
  const [you] = p.getState().statedPeople;
  p.updatePerson({ ...you, soft: { ...you.soft, budget: { max: 20, weight: 3 } } });
  assert.equal((await p.propose()).proposal.status, "relax");
  const { proposal } = await p.relax("you", "budget");
  assert.equal(proposal.status, "ok");
  assert.deepEqual(p.getState().learned.today.map(({ code, value }) => [code, value]), [["relax", "budget"]]);
  assert.equal((await p.undoReply()).proposal.status, "relax");
  assert.equal((await p.relax("ghost", "budget")).ok, false);
  assert.equal((await p.relax("you", "allergens")).ok, false);
});
test("the page says how it understood the last reply, whoever sent it", async () => {
  const p = await open();
  await p.propose();
  assert.equal(p.getState().understood, null);
  await p.reply([{ personId: "you", code: "too_expensive" }]);
  await p.reply([{ personId: "you", code: "not_this" }]);
  assert.deepEqual(p.getState().understood.map((entry) => entry.code), ["not_this"]);
  await p.undoReply();
  assert.equal(p.getState().understood, null);
});
test("going over a limit is said with the amount", () => {
  const p = propose({ options: [opt({ price: 90, minutes: 12, diet: { vegan: true } })], people: [person({ diet: ["vegan"], budget: [80, 3], walk: [11, 1] })], today: TODAY, ctx: CTX, previous: null });
  assert.deepEqual(p.reasons.slice(0, 2), [{ code: "over_budget", amount: 10 }, { code: "over_walk", amount: 1 }]);
});
test("for a group, money saved is the whole table's, and says so", () => {
  const [a, b] = ["a", "b"].map((id) => shop("11:00", "14:00", { id }));
  const people = [person({ id: "you" }), person({ id: "mei" })];
  const options = [opt({ shop: a, id: "x", price: 150 }), opt({ shop: b, id: "y", price: 100, minutes: 9 })];
  const previous = propose({ options, people, today: TODAY, ctx: CTX, previous: null }).main;
  const next = propose({ options, people, today: { ...TODAY, refusedShops: ["a"] }, ctx: CTX, previous });
  assert.deepEqual(next.reasons[0], { code: "cheaper", amount: 100, total: true });
});
test("a shop that closes before you get there is not open", () => {
  const where = { ...shop("11:00", "14:30"), lat: 24.1507, items: [opt().item] };
  const from = { lat: 24.1477, lon: 120.6736 };
  assert.equal(toOptions([where], { ...from, now: at("14:20") })[0].open, true);
  assert.equal(toOptions([where], { ...from, now: at("14:26") })[0].open, false);
  assert.equal(toOptions([where], { ...from, now: at("10:56") })[0].open, false);
});
test("the menu reader leaves unclear prices unknown and skips opening hours", () => {
  const prices = (text) => parseMenu(text).map((dish) => dish.price);
  assert.deepEqual(prices("套餐 1\n牛肉麵 120/150\n雞排飯 100 加大 +20\n滷肉飯 小30 大50\n茶葉蛋 10"), [null, null, null, null, null]);
  assert.deepEqual(prices("滷肉飯 35\n茶葉蛋 10元\n雞腿飯120\n牛排 $1,200\nBeef noodle NT$150"), [35, 10, 120, 1200, 150]);
  assert.deepEqual(parseMenu("營業時間 11:00-14:30\n電話 04-2222-3333"), []);
  assert.equal(parseMenu("牛肉麵 120/150")[0].name, "牛肉麵 120/150");
});

import test from "node:test";
import assert from "node:assert/strict";
import { App } from "../site/app.js";
import { TEXT } from "../site/js/i18n.js";
import { AREA, at, DEMO_SHOPS, NOON_MON, person } from "./fixtures.mjs";

const YOU = person({ id: "you" });
const MEI_VEGAN = person({ id: "mei", diet: ["vegan"] });

async function ready({ shops = DEMO_SHOPS, sourceDate, storage = new Map(), clock = () => NOON_MON, geo } = {}) {
  const dated = sourceDate ? shops.map((shop) => ({ ...shop, source: { ...shop.source, date: sourceDate } })) : shops;
  const { shops: _, ...area } = AREA;
  return App.create({ shops: dated, storage, area, clock, geo });
}

test("getState lists the demo shops and says it is demo data", async () => {
  const page = await App.create({ shops: DEMO_SHOPS, storage: new Map() });
  const s = page.getState();
  assert.equal(s.shops.length, 3);
  assert.equal(s.demo, true);
  assert.equal(s.proposal, null);
});
test("asking what to eat gives one main dish at once, with nothing filled in", async () => {
  const r = await (await ready()).propose();
  assert.equal(r.ok, true);
  assert.equal(r.proposal.status, "ok");
  assert.ok(r.proposal.main.item.price > 0);
});
test("reply returns the next proposal in the same call", async () => {
  const p = await ready();
  const first = (await p.propose()).proposal.main;
  const r = await p.reply([{ personId: "you", code: "too_expensive" }]);
  assert.equal(r.ok, true);
  assert.equal(r.proposal.status, "ok");
  assert.ok(r.proposal.main.item.price < first.item.price);
  assert.equal(r.proposal.reasons[0].code, "cheaper");
});
test("a reply before any proposal is refused with a reason", async () => {
  const r = await (await ready()).reply([{ personId: "you", code: "too_far" }]);
  assert.equal(r.ok, false);
  assert.ok(r.reason);
});
test("a reply about an unknown person or with an unknown code changes nothing", async () => {
  const p = await ready();
  await p.propose();
  const before = p.getState();
  assert.equal((await p.reply([{ personId: "ghost", code: "too_far" }])).ok, false);
  assert.equal((await p.reply([{ personId: "you", code: "boring" }])).ok, false);
  assert.equal((await p.reply([{ personId: "you", code: "want_kind", value: "pizza" }])).ok, false);
  assert.equal((await p.reply([])).ok, false);
  assert.deepEqual(p.getState(), before);
});
test("undo restores the earlier suggestion", async () => {
  const p = await ready();
  const first = (await p.propose()).proposal.main.id;
  await p.reply([{ personId: "you", code: "not_this" }]);
  assert.equal((await p.undoReply()).proposal.main.id, first);
  assert.equal((await p.undoReply()).ok, false);
});
test("changing people drops the old proposal", async () => {
  const p = await ready();
  await p.propose();
  p.setPeople([YOU, MEI_VEGAN]);
  assert.equal(p.getState().proposal, null);
  const { proposal } = await p.propose();
  assert.equal(proposal.main.plates.find((plate) => plate.personId === "mei").item.diet.vegan, true);
});
test("people need the visitor, unique ids and sensible limits", async () => {
  const p = await ready();
  assert.equal(p.setPeople([]).ok, false);
  assert.equal(p.setPeople([MEI_VEGAN]).ok, false);
  assert.equal(p.setPeople([YOU, YOU]).ok, false);
  assert.equal(p.setPeople([person({ budget: [-5, 3] })]).ok, false);
  assert.equal(p.setPeople(Array.from({ length: 13 }, (_, i) => person({ id: i ? `p${i}` : "you" }))).ok, false);
});
test("accept refuses an option that is not on screen", async () =>
  assert.equal((await ready()).accept("nope/x").ok, false));
test("accept gives a slip that says it is not an order", async () => {
  const p = await ready();
  const { proposal } = await p.propose();
  const { slip } = p.accept(proposal.main.id);
  assert.equal(slip.price, proposal.main.item.price);
  assert.match(slip.mapUrl, /^https:\/\/www\.openstreetmap\.org\//);
  assert.ok(slip.notes.includes("not_an_order") && slip.notes.includes("demo_shop"));
});
test("a group slip has a line for each person and the total", async () => {
  const p = await ready();
  p.setPeople([YOU, MEI_VEGAN]);
  const { proposal } = await p.propose();
  const { slip } = p.accept(proposal.main.id);
  assert.equal(slip.lines.length, 2);
  assert.equal(slip.price, slip.lines[0].price + slip.lines[1].price);
});
test("accepting a meal is remembered as eaten that day", async () => {
  const p = await ready();
  const { proposal } = await p.propose();
  p.accept(proposal.main.id);
  assert.equal(p.getState().eaten.at(-1).kind, proposal.main.item.kind);
  p.accept(proposal.backups[0].id);
  assert.equal(p.getState().eaten.length, 1);
});
test("a lunch accepted yesterday lowers that kind today, after a reload", async () => {
  const storage = new Map();
  const p = await ready({ storage });
  const { proposal } = await p.propose();
  p.accept(proposal.main.id);
  const next = await ready({ storage, clock: () => at("12:00", "2026-12-29") });
  const again = (await next.propose()).proposal;
  assert.notEqual(again.main.item.kind, proposal.main.item.kind);
  assert.ok(again.reasons.some((reason) => reason.code === "not_yesterday"));
});
test("data older than 60 days is marked as possibly outdated", async () => {
  assert.ok((await ready({ sourceDate: "2026-10-01" })).getState().shops[0].stale);
  assert.equal((await ready({ sourceDate: "2026-12-20" })).getState().shops[0].stale, false);
});
test("a refused location keeps the page working in demo mode", async () => {
  const p = await ready({ geo: async () => { throw new Error("denied"); } });
  const r = await p.setDemo(false);
  assert.deepEqual([r.ok, r.demoReason], [true, "denied"]);
  assert.equal((await p.propose()).proposal.status, "ok");
});
test("with a real location at night it says closed and when the next shop opens", async () => {
  const p = await ready({ geo: async () => ({ lat: AREA.lat, lon: AREA.lon }), clock: () => at("23:00") });
  await p.setDemo(false);
  const { proposal } = await p.propose();
  assert.equal(proposal.status, "closed");
  assert.equal(proposal.next.at, at("11:00", "2026-12-29").toISOString());
});
test("the learned list shows today's reply and can forget it", async () => {
  const p = await ready();
  await p.propose();
  await p.reply([{ personId: "you", code: "too_far" }]);
  const [entry] = p.getState().learned.today;
  assert.equal(entry.code, "too_far");
  assert.equal(p.forget(entry.id).ok, true);
  assert.equal(p.getState().learned.today.length, 0);
  assert.equal(p.forget("nothing").ok, false);
});
test("changes are announced to whoever listens", async () => {
  const p = await ready();
  let count = 0;
  p.onChange(() => { count += 1; });
  await p.propose();
  assert.ok(count > 0);
});
test("the state handed out cannot change the page", async () => {
  const p = await ready();
  p.getState().people.length = 0;
  assert.equal(p.getState().people.length, 1);
});
test("both languages have the same keys", () =>
  assert.deepEqual(Object.keys(TEXT.zh).sort(), Object.keys(TEXT.en).sort()));
test("the weather is asked once, not before every reply", async () => {
  let calls = 0;
  const { shops: _, ...area } = AREA;
  let now = +NOON_MON;
  const p = await App.create({ shops: DEMO_SHOPS, storage: new Map(), area, clock: () => new Date(now), fetchFn: async () => {
    calls += 1;
    return { ok: true, json: async () => ({ current: { temperature_2m: 20, precipitation: 1 } }) };
  } });
  await p.propose();
  await p.reply([{ personId: "you", code: "too_far" }]);
  assert.equal(calls, 1);
  assert.equal(p.getState().weather.rain, true);
  now += 16 * 60000;
  await p.propose();
  assert.equal(calls, 2);
});

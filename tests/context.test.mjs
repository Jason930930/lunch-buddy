import test from "node:test";
import assert from "node:assert/strict";
import { getContext } from "../site/js/context.js";
import { AREA, MIDNIGHT, NOON_MON } from "./fixtures.mjs";

const HERE = async () => ({ lat: AREA.lat + 0.001, lon: AREA.lon });
const REFUSE = async () => { throw new Error("denied"); };
const FAR = async () => ({ lat: 25.04, lon: 121.56 });
const WEATHER = async () => ({ ok: true, json: async () => ({ current: { temperature_2m: 18, precipitation: 0.4 } }) });
const FAIL = async () => { throw new Error("offline"); };
const hhmm = (date) => new Intl.DateTimeFormat("en-GB", { timeZone: AREA.timezone, hour: "2-digit", minute: "2-digit" }).format(date);

test("inside the area it uses the real place, time and weather", async () => {
  const c = await getContext({ geo: HERE, fetchFn: WEATHER, now: NOON_MON, area: AREA });
  assert.deepEqual([c.demo, c.demoReason, c.rain, c.temp], [false, null, true, 18]);
  assert.equal(c.lat, AREA.lat + 0.001);
  assert.equal(+c.now, +NOON_MON);
});
test("refused location falls back to demo at 12:15", async () => {
  const c = await getContext({ geo: REFUSE, fetchFn: WEATHER, now: MIDNIGHT, area: AREA });
  assert.equal(c.demo, true);
  assert.equal(c.demoReason, "denied");
  assert.equal(c.lat, AREA.lat);
  assert.equal(hhmm(c.now), "12:15");
});
test("far away falls back to demo and says why", async () => {
  const c = await getContext({ geo: FAR, fetchFn: WEATHER, now: NOON_MON, area: AREA });
  assert.deepEqual([c.demo, c.demoReason, c.lon], [true, "outside_area", AREA.lon]);
});
test("weather failure is unknown, not sunny", async () => {
  const c = await getContext({ geo: HERE, fetchFn: FAIL, now: NOON_MON, area: AREA });
  assert.equal(c.rain, null);
  assert.equal(c.temp, null);
});
test("a weather error reply is unknown too", async () => {
  const c = await getContext({ geo: HERE, fetchFn: async () => ({ ok: false }), now: NOON_MON, area: AREA });
  assert.equal(c.rain, null);
});
test("a chosen demo never asks for the location", async () => {
  let asked = false;
  const c = await getContext({ geo: async () => { asked = true; return HERE(); }, fetchFn: WEATHER, now: MIDNIGHT, area: AREA, demoReason: "chosen" });
  assert.deepEqual([asked, c.demo, c.demoReason, hhmm(c.now)], [false, true, "chosen", "12:15"]);
});

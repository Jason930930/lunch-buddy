import test from "node:test";
import assert from "node:assert/strict";
import { nextOpening, openStatus, toOptions, validateShops, walkMinutes } from "../site/js/places.js";
import { AREA, at, DEMO_SHOPS, MIDNIGHT, NOON_MON, shop } from "./fixtures.mjs";

test("unknown hours stay unknown", () => assert.equal(openStatus({ hours: null }, NOON_MON), null));
test("closing time is closed", () => {
  assert.equal(openStatus(shop("11:00", "14:00"), at("14:00")), false);
  assert.equal(openStatus(shop("11:00", "14:00"), at("13:59")), true);
  assert.equal(openStatus(shop("11:00", "14:00"), at("11:00")), true);
});
test("a shop closed on Sunday is closed on Sunday", () =>
  assert.equal(openStatus(shop("11:00", "14:00"), at("12:00", "2026-12-27")), false));
test("a shop open past midnight is open at 01:00 the next day, and not the day after", () => {
  assert.equal(openStatus(shop("17:00", "02:00"), at("01:00", "2027-01-02")), true); // Fri night
  assert.equal(openStatus(shop("17:00", "02:00"), at("01:00", "2027-01-03")), false); // Sat night
});
test("walk is 1.3x straight line at 80 m/min, rounded up", () =>
  assert.equal(walkMinutes({ lat: 24.1477, lon: 120.6736 }, { lat: 24.1507, lon: 120.6736 }), 6));
test("next opening skips the weekend", () => {
  const next = nextOpening([shop("11:00", "14:00"), shop("10:30", "14:00", { id: "early" })], at("15:00", "2027-01-01"));
  assert.equal(next.shop.id, "early");
  assert.equal(next.at.toISOString(), at("10:30", "2027-01-04").toISOString());
});
test("no known hours means no next opening", () => assert.equal(nextOpening([shop("1", "2", { hours: null })], MIDNIGHT), null));
test("options carry distance, opening status and shop identity", () => {
  const options = toOptions(DEMO_SHOPS, { now: NOON_MON, lat: AREA.lat, lon: AREA.lon });
  assert.equal(options.length, 6);
  const pho = options.find((option) => option.id === "demo-noodle/veggie-pho");
  assert.equal(pho.open, true);
  assert.equal(pho.minutes, 3);
  assert.equal(pho.shop.id, "demo-noodle");
  assert.equal(pho.needsCheck, false);
});
test("the shipped demo shops are valid", () => assert.deepEqual(validateShops(DEMO_SHOPS), []));
test("validator rejects a missing source date and a negative price", () => {
  const bad = structuredClone(DEMO_SHOPS[0]);
  delete bad.source.date;
  bad.items[0].price = -5;
  assert.equal(validateShops([bad]).length, 2);
});
test("validator rejects duplicate ids and a diet value that is not true, false or null", () => {
  const bad = structuredClone(DEMO_SHOPS[0]);
  bad.items[0].diet.vegan = "maybe";
  assert.equal(validateShops([bad, DEMO_SHOPS[0]]).length, 2);
});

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
  assert.equal(options.length, 7);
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

const holiday = (closed, more = {}) => ({ ...shop("11:00", "19:00"), closed, ...more });
test("a day the shop announced as closed is closed, and the days around it are not", () => {
  const one = holiday([{ from: "2027-01-08", to: "2027-01-08" }]);
  assert.equal(openStatus(one, at("12:00", "2027-01-07")), true);
  assert.equal(openStatus(one, at("12:00", "2027-01-08")), false);
  assert.equal(openStatus(one, at("12:00", "2027-01-11")), true);
});
test("a closing can start in the afternoon", () => {
  const one = holiday([{ from: "2027-01-08", to: "2027-01-08", after: "14:00" }]);
  assert.equal(openStatus(one, at("13:59", "2027-01-08")), true);
  assert.equal(openStatus(one, at("14:00", "2027-01-08")), false);
});
test("a night that began before the closed day is still open after midnight", () => {
  const one = { ...shop("17:00", "02:00"), closed: [{ from: "2027-01-08", to: "2027-01-08" }] };
  assert.equal(openStatus(one, at("01:00", "2027-01-08")), true); // Thursday night
  assert.equal(openStatus(one, at("01:00", "2027-01-09")), false); // Friday night never opened
});
test("hours announced for a season are unknown after it", () => {
  const one = holiday([], { hoursUntil: "2027-02-14" });
  assert.equal(openStatus(one, at("12:00", "2027-02-12")), true);
  assert.equal(openStatus(one, at("12:00", "2027-02-15")), null);
});
test("the next opening skips closed days, even weeks of them, and hours that ran out", () => {
  const one = holiday([{ from: "2027-01-08", to: "2027-01-20" }]);
  assert.equal(nextOpening([one], at("20:00", "2027-01-07")).at.getTime(), at("11:00", "2027-01-21").getTime());
  assert.equal(nextOpening([holiday([], { hoursUntil: "2027-01-07" })], at("20:00", "2027-01-07")), null);
});
test("closed days need real dates in order", () => {
  const check = (closed, more) => validateShops([{ ...DEMO_SHOPS[0], closed, ...more }]).length;
  assert.equal(check([{ from: "2027-01-08", to: "2027-01-09", after: "14:00" }], { hoursUntil: "2027-02-14" }), 0);
  assert.equal(check([{ from: "2027-01-09", to: "2027-01-08" }]), 1);
  assert.equal(check([{ from: "1/8", to: "1/8" }]), 1);
  assert.equal(check([{ from: "2027-01-08", to: "2027-01-08", after: "2pm" }]), 1);
  assert.equal(check([], { hoursUntil: "February" }), 1);
});

// Facts about shops: how far, open or not, and whether the data is well formed.
// "Unknown" is always null and never turns into a yes or a no.

import { fits } from "./limits.js";

export const TIMEZONE = "Asia/Taipei";
const EARTH_M = 6371000;
const DETOUR = 1.3; // streets are longer than a straight line
const METERS_PER_MINUTE = 80;
const DAY_MIN = 1440;

export function meters(from, to) {
  const rad = Math.PI / 180;
  const x = (to.lon - from.lon) * rad * Math.cos(((from.lat + to.lat) / 2) * rad);
  const y = (to.lat - from.lat) * rad;
  return Math.hypot(x, y) * EARTH_M;
}

export function walkMinutes(from, to) {
  return Math.ceil((meters(from, to) * DETOUR) / METERS_PER_MINUTE);
}

const toMinutes = (hhmm) => {
  const [hour, minute] = hhmm.split(":").map(Number);
  return hour * 60 + minute;
};

/** Weekday (1 = Monday) and minutes since midnight, on the clock of the shops. */
export function localClock(now, timezone = TIMEZONE) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now).map((part) => [part.type, part.value]),
  );
  const day = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday) + 1;
  return { day, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** The calendar date, YYYY-MM-DD, on the clock of the shops. */
export function localDate(now, timezone = TIMEZONE) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Is this one of the days off the shop announced? `after` closes only the rest of the day. */
function closedOn(shop, date, minutes) {
  return (shop.closed ?? []).some(({ from, to, after }) => date >= from && date <= to && (!after || minutes >= toMinutes(after)));
}

export function openStatus(shop, now, timezone = TIMEZONE) {
  const date = localDate(now, timezone);
  if (!shop.hours || (shop.hoursUntil && date > shop.hoursUntil)) return null;
  const { day, minutes } = localClock(now, timezone);
  const yesterday = day === 1 ? 7 : day - 1;
  const eve = localDate(new Date(now.getTime() - DAY_MIN * 60000), timezone);
  return shop.hours.some(({ days, open, close }) => {
    const start = toMinutes(open);
    const end = toMinutes(close);
    const today = days.includes(day) && minutes >= start && !closedOn(shop, date, minutes);
    if (end > start) return today && minutes < end;
    // Open past midnight: tonight's part, or what is left of last night.
    return today || (days.includes(yesterday) && minutes < end && !closedOn(shop, eve, DAY_MIN));
  });
}

/** The first shop to open after now, within eight weeks. The area has no daylight saving. */
export function nextOpening(shops, now, timezone = TIMEZONE) {
  const { day, minutes } = localClock(now, timezone);
  const thisMinute = Math.floor(now.getTime() / 60000);
  let best = null;
  for (const shop of shops) {
    for (const { days, open } of shop.hours ?? []) {
      for (const openDay of days) {
        let wait = ((openDay - day + 7) % 7) * DAY_MIN + toMinutes(open) - minutes;
        if (wait <= 0) wait += 7 * DAY_MIN;
        for (let week = 0; week < 8 && !(best && wait >= best.wait); week += 1, wait += 7 * DAY_MIN) {
          const at = new Date((thisMinute + wait) * 60000);
          if (openStatus(shop, at, timezone)) best = { shop, wait, at };
        }
      }
    }
  }
  return best && { shop: best.shop, at: best.at };
}

/** Minutes on foot, or null when nobody told us where the shop is. */
export function minutesTo(from, shop) {
  if (shop.walk) return shop.walk;
  return shop.lat === null ? null : walkMinutes(from, shop);
}

/** One option per dish. needsCheck is decided later, for the people who are eating. */
export function toOptions(shops, { now, lat, lon, timezone = TIMEZONE }) {
  return shops.flatMap((shop) => {
    const minutes = minutesTo({ lat, lon }, shop);
    // Open now, and still open after the walk there.
    const arrival = new Date(now.getTime() + (minutes ?? 0) * 60000);
    const open = openStatus(shop, now, timezone) && openStatus(shop, arrival, timezone);
    return shop.items.map((item) => ({ id: `${shop.id}/${item.id}`, shop, item, minutes, open, needsCheck: false }));
  });
}

export const KINDS = ["noodle", "rice", "soup", "dumpling", "bread", "salad", "other"];
export const TAGS = ["soup", "hot", "light", "spicy"];
export const DIETS = ["vegan", "vegetarian", "noBeef", "noPork", "halal"];
export const ALLERGENS = ["peanut", "shellfish", "gluten", "dairy", "egg", "soy"];
const SOURCES = ["visit", "menu", "osm", "user", "demo"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const known = (value) => value === true || value === false || value === null;

/** Problems in the shop data, one sentence each. Empty means the data is usable. */
export function validateShops(shops) {
  const problems = [];
  const ids = new Set();
  for (const shop of shops) {
    const report = (text) => problems.push(`${shop.id ?? "(no id)"}: ${text}`);
    if (!shop.id || ids.has(shop.id)) report("the id is missing or used twice");
    ids.add(shop.id);
    if (!shop.name?.zh || !shop.name?.en) report("the name needs zh and en");
    const placed = Number.isFinite(shop.lat) && Number.isFinite(shop.lon);
    if (!placed && !(shop.source?.kind === "user" && shop.lat === null && shop.lon === null)) report("the position is missing");
    if (!SOURCES.includes(shop.source?.kind)) report("the source kind is unknown");
    if (!DATE.test(shop.source?.date ?? "")) report("the source date is missing");
    for (const { days, open, close } of shop.hours ?? []) {
      if (!days?.length || !days.every((day) => day >= 1 && day <= 7)) report("hours need days from 1 to 7");
      if (!TIME.test(open) || !TIME.test(close)) report("hours need HH:MM times");
    }
    for (const { from, to, after } of shop.closed ?? []) {
      if (!DATE.test(from) || !DATE.test(to) || from > to || (after !== undefined && !TIME.test(after))) report("closed days need from and to as YYYY-MM-DD, and after as HH:MM");
    }
    if (shop.hoursUntil !== undefined && !DATE.test(shop.hoursUntil)) report("hoursUntil needs YYYY-MM-DD");
    if (shop.site !== undefined && !/^https?:\/\/[^\s/]/.test(shop.site)) report("the site must be a web address");
    const itemIds = new Set();
    if (!Array.isArray(shop.items)) {
      report("the list of dishes is missing");
      continue;
    }
    for (const item of shop.items) {
      const about = (text) => report(`${item.id ?? "(no item id)"}: ${text}`);
      if (!item.id || itemIds.has(item.id)) about("the item id is missing or used twice");
      itemIds.add(item.id);
      if (!item.name?.zh || !item.name?.en) about("the name needs zh and en");
      if (item.price !== null && !(Number.isFinite(item.price) && item.price >= 0)) about("the price must be null or 0 and up");
      if (!KINDS.includes(item.kind)) about("the kind is unknown");
      if (!item.tags?.every((tag) => TAGS.includes(tag))) about("a tag is unknown");
      if (!DIETS.every((key) => known(item.diet?.[key]))) about("diet values must be true, false or null");
      if (!ALLERGENS.every((key) => known(item.allergens?.[key]))) about("allergen values must be true, false or null");
      if (item.diet && item.allergens && item.name && DIETS.some((diet) => item.diet[diet] === true && fits(item, diet) === false)) about("a diet it fits is ruled out by another fact");
    }
  }
  return problems;
}

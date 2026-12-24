// Turns the options into one clear suggestion, with facts the companion may quote.
import { FLOOR, hardCheck, pick, score } from "./engine.js";
import { NEEDS } from "./needs.js";
import { nextOpening } from "./places.js";

const MAX_BACKUPS = 2;
const FAR = 1e6; // a shop with no known distance goes last, never first
const CAP_OF = { budget: "price", walk: "minutes" };
const WARM_TAGS = ["hot", "soup"];

const isWarm = (item) => item.tags.some((tag) => WARM_TAGS.includes(tag));
const compare = (...differences) => differences.find((difference) => difference !== 0) ?? 0;

/** The order that settles equal scores: sure to be open, warm in the rain, near, then the menu's own order. */
function byGoodSense(ctx) {
  return (a, b) => compare(
    Number(b.open === true) - Number(a.open === true),
    ctx.rain ? Number(isWarm(b.item)) - Number(isWarm(a.item)) : 0,
    (a.minutes ?? FAR) - (b.minutes ?? FAR),
  );
}

/** What this person would order from these dishes, or null when they can eat none. */
function bestPlate(dishes, person, today, allowUnknown) {
  const cap = today.caps[person.id] ?? {};
  const refused = today.refused[person.id] ?? [];
  const excluded = today.excludeKinds[person.id] ?? [];
  let best = null;
  for (const dish of dishes) {
    if (refused.includes(dish.id) || excluded.includes(dish.item.kind)) continue;
    if (dish.item.price > cap.price || dish.minutes > cap.minutes) continue;
    const check = hardCheck(dish.item, person);
    if (check === "conflict" || (check === "unknown" && !allowUnknown)) continue;
    const plate = { personId: person.id, item: dish.item, needsCheck: check === "unknown", score: score(dish, person, today) };
    const better = !best || compare(Number(best.needsCheck) - Number(plate.needsCheck), plate.score - best.score) > 0;
    if (better) best = plate;
  }
  return best;
}

/** Alone, every dish is a choice. Together, the shop is the choice and each orders their own. */
function choices(options, people, today, allowUnknown) {
  const groups = new Map();
  for (const option of options) {
    const key = people.length === 1 ? option.id : `${option.shop.id}/group`;
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  const found = [];
  for (const [id, dishes] of groups) {
    if (today.refusedShops.includes(dishes[0].shop.id)) continue;
    const plates = people.map((person) => bestPlate(dishes, person, today, allowUnknown));
    if (plates.includes(null)) continue;
    const { shop, minutes, open } = dishes[0];
    found.push({ id, shop, item: plates[0].item, minutes, open, needsCheck: plates.some((plate) => plate.needsCheck), plates });
  }
  return found;
}

function pickFrom(found) {
  const id = pick(Object.fromEntries(found.map((choice) => [choice.id, Object.fromEntries(choice.plates.map((plate) => [plate.personId, plate.score]))])));
  return found.find((choice) => choice.id === id) ?? null;
}

const acceptable = (choice) => choice.plates.every((plate) => plate.score >= FLOOR);

/** What everyone pays together, or null when any dish has no known price. */
function tablePrice(option) {
  const prices = (option.plates ?? [option]).map((plate) => plate.item.price);
  return prices.includes(null) ? null : prices.reduce((sum, price) => sum + price, 0);
}

function reasonsFor(main, { people, today, ctx, previous }) {
  const reasons = [];
  const whole = people.length > 1 ? { total: true } : {};
  if (previous && (previous.plates?.length ?? 1) === people.length) {
    const [before, after] = [tablePrice(previous), tablePrice(main)];
    if (before !== null && after !== null && before !== after) {
      reasons.push({ code: after < before ? "cheaper" : "pricier", amount: Math.abs(after - before), ...whole });
    }
    if (previous.minutes !== null && main.minutes !== null && previous.minutes !== main.minutes) {
      reasons.push({ code: main.minutes > previous.minutes ? "farther" : "closer", amount: Math.abs(main.minutes - previous.minutes) });
    }
  }
  const items = main.plates.map((plate) => plate.item);
  const overBudget = Math.max(0, ...people.map(({ soft }, i) => (soft.budget && items[i].price !== null ? items[i].price - soft.budget.max : 0)));
  const overWalk = Math.max(0, ...people.map(({ soft }) => (soft.walk && main.minutes !== null ? main.minutes - soft.walk.max : 0)));
  if (overBudget) reasons.push({ code: "over_budget", amount: overBudget });
  if (overWalk) reasons.push({ code: "over_walk", amount: overWalk });
  const had = people.map(({ id }, i) => today.yesterdayKinds[id]?.includes(items[i].kind));
  if (had.includes(true)) reasons.push({ code: "same_as_yesterday" });
  if (main.needsCheck) reasons.push({ code: "ask_shop" });
  const budgets = people.map((person, i) => [person.soft.budget, items[i].price]).filter(([budget]) => budget);
  if (budgets.length && budgets.every(([budget, price]) => price !== null && price <= budget.max)) reasons.push({ code: "fits_budget" });
  if (had.includes(false)) reasons.push({ code: "not_yesterday" });
  if (ctx.rain && items.every(isWarm)) reasons.push({ code: "warm_in_rain" });
  if (people.length > 1 && !main.needsCheck) reasons.push({ code: "fits_everyone" });
  if (main.open === null) reasons.push({ code: "hours_unknown" });
  if (items.some((item) => item.price === null)) reasons.push({ code: "price_unknown" });
  return reasons;
}

/** For each trade-off need, how many choices dropping it would open. */
function whatToRelax(options, people, today) {
  const relax = [];
  for (const person of people) {
    for (const need of NEEDS) {
      const current = person.soft[need];
      if (!current || (!("max" in current) && !current.want.length && !current.avoid?.length)) continue;
      const dropped = "max" in current ? null : { want: [], avoid: [], weight: 1 };
      const { [CAP_OF[need]]: _, ...caps } = today.caps[person.id] ?? {};
      const others = people.map((other) => (other === person ? { ...person, soft: { ...person.soft, [need]: dropped } } : other));
      const unlocks = choices(options, others, { ...today, caps: { ...today.caps, [person.id]: caps } }, true).filter(acceptable).length;
      if (unlocks) relax.push({ personId: person.id, need, unlocks });
    }
  }
  return relax.sort((a, b) => b.unlocks - a.unlocks);
}

export function propose({ options, people, today, ctx, previous }) {
  const uncapped = { ...today, caps: {} };
  const untouched = { ...uncapped, refused: {}, refusedShops: [], excludeKinds: {} };
  const edible = options.filter(({ shop }) => choices(options.filter((option) => option.shop === shop), people, untouched, true).length);
  if (!edible.length) return { status: "relax", cause: "restrictions", relax: [] };
  const open = edible.filter((option) => option.open !== false);
  if (!open.length) return { status: "closed", next: nextOpening(new Set(edible.map((option) => option.shop)), ctx.now, ctx.timezone) };
  const left = open.sort(byGoodSense(ctx));
  if (!choices(left, people, uncapped, true).length) return { status: "relax", cause: "refused", relax: [] };

  // Unconfirmed food only when nothing confirmed fits.
  let found = choices(left, people, today, false);
  if (!pickFrom(found)) found = choices(left, people, today, true);
  const main = pickFrom(found);
  if (!main) return { status: "relax", cause: "needs", relax: whatToRelax(left, people, today) };

  const backups = [];
  while (backups.length < MAX_BACKUPS) {
    const taken = [main, ...backups].map((choice) => choice.item.kind);
    const next = pickFrom(found.filter((choice) => !taken.includes(choice.item.kind)));
    if (!next) break;
    backups.push(next);
  }
  return { status: "ok", main, backups, reasons: reasonsFor(main, { people, today, ctx, previous }) };
}

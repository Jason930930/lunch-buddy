// How well one dish suits one person, and which option balances everyone best.
import { contains, fits } from "./limits.js";

export const FLOOR = 50;
const UNKNOWN = 50; // neither praise nor blame for a missing price or distance
const COST = { perPercentOver: 2, perExtraMinute: 20 };
const YESTERDAY = { score: 30, weight: 1 };

/** Restrictions nobody can trade away. Missing facts are "unknown", never "ok". */
export function hardCheck(item, person) {
  const answers = [
    ...person.hard.diet.map((diet) => fits(item, diet)),
    ...person.hard.allergens.map((food) => (contains(item, food) === null ? null : !contains(item, food))),
  ];
  if (answers.includes(false)) return "conflict";
  return answers.includes(null) ? "unknown" : "ok";
}

const average = (parts) => {
  const total = parts.reduce((sum, [, weight]) => sum + weight, 0);
  return parts.reduce((sum, [value, weight]) => sum + value * weight, 0) / total;
};
const clamp = (value) => Math.max(0, Math.min(100, value));

/** 0 to 100. Only needs this person has count, averaged by weight. */
export function score({ item, minutes }, { id, soft }, today) {
  const parts = [];
  const { budget, walk, kinds, tags } = soft;
  if (budget) {
    const over = item.price === null ? null : Math.max(0, item.price / budget.max - 1) * 100;
    parts.push([over === null ? UNKNOWN : clamp(100 - over * COST.perPercentOver), budget.weight]);
  }
  if (walk) parts.push([minutes === null ? UNKNOWN : clamp(100 - Math.max(0, minutes - walk.max) * COST.perExtraMinute), walk.weight]);
  if (kinds.want.length || kinds.avoid.length) {
    const value = kinds.avoid.includes(item.kind) ? 0 : kinds.want.includes(item.kind) ? 100 : 60;
    parts.push([value, kinds.weight]);
  }
  if (tags.want.length) {
    parts.push([(tags.want.filter((tag) => item.tags.includes(tag)).length / tags.want.length) * 100, tags.weight]);
  }
  const usual = parts.length ? average(parts) : 100;
  if (!today.yesterdayKinds[id]?.includes(item.kind)) return usual;
  // Having had it yesterday makes a dish a last resort. It never rules a dish out by itself.
  return Math.max(average([...parts, [YESTERDAY.score, YESTERDAY.weight]]), Math.min(usual, FLOOR));
}

/**
 * Best average among the options nobody finds worse than the floor. A tie goes to the
 * option with the happier least-happy person, then to the one listed first.
 */
export function pick(table) {
  let best = null;
  for (const [id, scores] of Object.entries(table)) {
    const values = Object.values(scores);
    const min = Math.min(...values);
    if (min < FLOOR) continue;
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    const gain = best ? average - best.average : 1;
    if (gain > 1e-9 || (Math.abs(gain) <= 1e-9 && min > best.min + 1e-9)) best = { id, average, min };
  }
  return best?.id ?? null;
}

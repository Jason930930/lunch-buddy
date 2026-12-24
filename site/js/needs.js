// How replies change what we believe people need. A reply counts for today; the same
// wish on three different days becomes a lasting preference.

const IMPORTANT = 3;
const DAYS_TO_LAST = 3;
const MAX_LOG = 300;
export const SIGNALS = ["too_expensive", "too_far", "ate_yesterday", "not_this", "want_kind", "want_tag"];
const LASTING = ["too_expensive", "too_far", "want_kind", "want_tag"];
const LIMITS = { too_expensive: "budget", too_far: "walk" };
const CAPS = { too_expensive: "price", too_far: "minutes" };

const unique = (list) => [...new Set(list)];

function dayBefore(date) {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
}

/** One log entry: what was said, by whom, about which option. */
function entryFor(signal, option, date, reply, index) {
  const plate = option.plates?.find(({ personId }) => personId === signal.personId) ?? option;
  const entry = { id: `${date}#${reply}.${index}`, reply, date, personId: signal.personId, code: signal.code, value: signal.value ?? null, kind: plate.item.kind, refused: option.id };
  if (signal.code === "too_expensive") entry.value = plate.item.price === null ? null : Math.max(1, plate.item.price - 1);
  if (signal.code === "too_far") entry.value = option.minutes === null ? null : Math.max(0, option.minutes - 1);
  if (signal.code === "want_kind" && plate.item.kind === signal.value) entry.refused = null;
  if (signal.code === "want_tag" && plate.item.tags.includes(signal.value)) entry.refused = null;
  return entry;
}

/** Rebuild today from the log, so undoing and forgetting need no special cases. */
export function rollDay(state, date) {
  const said = state.log.filter((entry) => entry.date === date);
  const kindsOf = (code) => said.filter((entry) => entry.code === code).map((entry) => entry.kind);
  // "Too expensive" and "too far" are hard limits for the rest of the day, per person.
  const caps = {};
  for (const { code, personId, value } of said) {
    const cap = CAPS[code];
    if (cap && value !== null) caps[personId] = { ...caps[personId], [cap]: Math.min(value, caps[personId]?.[cap] ?? Infinity) };
  }
  const eaten = state.eaten.filter((meal) => meal.date === dayBefore(date)).map((meal) => meal.kind);
  return {
    ...state,
    today: {
      date,
      excludeKinds: unique(kindsOf("not_this")),
      yesterdayKinds: unique([...eaten, ...kindsOf("ate_yesterday")]),
      refused: unique(said.map((entry) => entry.refused).filter(Boolean)),
      caps,
    },
  };
}

export function applySignals(state, signals, current, date) {
  const reply = (state.log.at(-1)?.reply ?? 0) + 1;
  const entries = signals.map((signal, index) => entryFor(signal, current, date, reply, index));
  return rollDay({ ...state, log: [...state.log, ...entries].slice(-MAX_LOG) }, date);
}

const sameWish = (entry) => [entry.personId, entry.code, LIMITS[entry.code] ? "" : entry.value].join(":");

/** Wishes heard on enough different days: [{id, personId, code, value, days}]. */
export function promote(log) {
  const wishes = Map.groupBy(log.filter((entry) => LASTING.includes(entry.code) && entry.value !== null), sameWish);
  return [...wishes].flatMap(([key, entries]) => {
    const days = new Set(entries.map((entry) => entry.date)).size;
    if (days < DAYS_TO_LAST) return [];
    const { personId, code } = entries[0];
    // For a limit, the loosest day: a lasting belief should not be the strictest mood.
    const value = LIMITS[code] ? Math.max(...entries.map((entry) => entry.value)) : entries[0].value;
    return [{ id: `long:${key}`, personId, code, value, days }];
  });
}

/** People as they are today: what they told us, lasting preferences, then today's replies. */
export function effectivePeople(state) {
  const lasting = promote(state.log);
  const said = state.log.filter((entry) => entry.date === state.today.date && entry.value !== null);
  return state.people.map((person) => {
    const soft = structuredClone(person.soft);
    const mine = (entries) => entries.filter((entry) => entry.personId === person.id);
    for (const { code, value } of mine(lasting)) {
      if (LIMITS[code]) soft[LIMITS[code]] ??= { max: value, weight: IMPORTANT };
    }
    for (const { code, value } of mine(said)) {
      const need = LIMITS[code];
      if (need) soft[need] = { max: Math.min(value, soft[need]?.max ?? Infinity), weight: IMPORTANT };
    }
    for (const { code, value } of [...mine(lasting), ...mine(said)]) {
      if (code === "want_kind") soft.kinds.want = unique([...soft.kinds.want, value]);
      if (code === "want_tag") soft.tags.want = unique([...soft.tags.want, value]);
    }
    return { ...person, soft };
  });
}

export function undo(state, date) {
  const last = state.log.at(-1);
  if (!last || last.date !== date) return state;
  return rollDay({ ...state, log: state.log.filter((entry) => entry.reply !== last.reply) }, date);
}

/** Forget one thing: a reply from today, or a lasting preference with all its history. */
export function forget(state, id, date = state.today.date) {
  const log = state.log.filter((entry) => entry.id !== id && `long:${sameWish(entry)}` !== id);
  return rollDay({ ...state, log }, date);
}

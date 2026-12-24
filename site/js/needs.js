// How replies change what we believe people need. A reply counts for today; the same
// wish on three different days becomes a lasting preference. Everything is worked out
// again from the dated log, so undoing, forgetting and a new day need no special cases.

const IMPORTANT = 3;
const DAYS_TO_LAST = 3;
const MAX_LOG = 300;
export const SIGNALS = ["too_expensive", "too_far", "ate_yesterday", "not_this", "want_kind", "want_tag"];
export const NEEDS = ["budget", "walk", "kinds", "tags"];
const LASTING = ["too_expensive", "too_far", "want_kind", "want_tag"];
const LIMITS = { too_expensive: "budget", too_far: "walk" };
const CAPS = { too_expensive: "price", too_far: "minutes" };
const CAP_OF = { budget: "price", walk: "minutes" };

const unique = (list) => [...new Set(list)];
const add = (table, id, value) => { table[id] = unique([...(table[id] ?? []), value]); };
const remove = (table, id, value) => {
  const rest = (table[id] ?? []).filter((other) => other !== value);
  if (rest.length) table[id] = rest;
  else delete table[id];
};

function dayBefore(date) {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
}

/** One log entry: what was said, by whom, about which dish. */
function entryFor(signal, option, date, reply, index) {
  const plate = option.plates?.find(({ personId }) => personId === signal.personId) ?? option;
  const entry = {
    id: `${date}#${reply}.${index}`, reply, date, personId: signal.personId, code: signal.code,
    value: signal.value ?? null, kind: plate.item.kind, refused: `${option.shop.id}/${plate.item.id}`, refusedShop: null,
  };
  if (signal.code === "too_expensive") entry.value = plate.item.price === null ? null : Math.max(1, plate.item.price - 1);
  if (signal.code === "too_far") {
    entry.value = option.minutes === null ? null : Math.max(0, option.minutes - 1);
    entry.refusedShop = option.shop.id;
  }
  if (signal.code === "want_kind" && plate.item.kind === signal.value) entry.refused = null;
  if (signal.code === "want_tag" && plate.item.tags.includes(signal.value)) entry.refused = null;
  return entry;
}

const present = (state) => new Set(state.people.map((person) => person.id));

/** Rebuild today from what the people who are here now have said and eaten. */
export function rollDay(state, date) {
  const today = { date, excludeKinds: {}, yesterdayKinds: {}, refused: {}, refusedShops: [], caps: {} };
  for (const meal of state.eaten) if (meal.date === dayBefore(date)) add(today.yesterdayKinds, "you", meal.kind);
  const here = present(state);
  for (const entry of state.log) {
    const { personId: id, code, value, kind } = entry;
    if (entry.date !== date || !here.has(id)) continue;
    if (entry.refused) add(today.refused, id, entry.refused);
    if (entry.refusedShop) today.refusedShops = unique([...today.refusedShops, entry.refusedShop]);
    if (code === "not_this") add(today.excludeKinds, id, kind);
    if (code === "want_kind") remove(today.excludeKinds, id, value);
    if (code === "ate_yesterday") add(today.yesterdayKinds, id, kind);
    // "Too expensive" and "too far" are hard limits for the day, until someone changes them.
    if (CAPS[code] && value !== null) today.caps[id] = { ...today.caps[id], [CAPS[code]]: Math.min(value, today.caps[id]?.[CAPS[code]] ?? Infinity) };
    if ((code === "relax" || code === "restate") && today.caps[id]) delete today.caps[id][CAP_OF[value]];
  }
  return { ...state, today };
}

const nextReply = (state) => (state.log.at(-1)?.reply ?? 0) + 1;
const record = (state, entries, date) => rollDay({ ...state, log: [...state.log, ...entries].slice(-MAX_LOG) }, date);

export function applySignals(state, signals, current, date) {
  const reply = nextReply(state);
  return record(state, signals.map((signal, index) => entryFor(signal, current, date, reply, index)), date);
}

/**
 * Let go of needs. "relax" drops a need for today; "restate" says the person's stated
 * need was just changed, so what they said earlier today no longer limits it.
 */
export function letGo(state, code, changes, date) {
  const reply = nextReply(state);
  return record(state, changes.map(({ personId, need }, index) => (
    { id: `${date}#${reply}.${index}`, reply, date, personId, code, value: need, kind: null, refused: null, refusedShop: null }
  )), date);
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

const nothing = (need) => (Object.hasOwn(CAP_OF, need) ? null : { want: [], avoid: [], weight: 1 });

/** People as they are today: what they told us, lasting preferences, then today's replies. */
export function effectivePeople(state) {
  const lasting = promote(state.log);
  const said = state.log.filter((entry) => entry.date === state.today.date && entry.value !== null);
  return state.people.map((person) => {
    const soft = structuredClone(person.soft);
    const want = (need, value) => { soft[need].want = unique([...soft[need].want, value]); };
    for (const { personId, code, value } of lasting) {
      if (personId !== person.id) continue;
      if (LIMITS[code]) soft[LIMITS[code]] ??= { max: value, weight: IMPORTANT };
      if (code === "want_kind") want("kinds", value);
      if (code === "want_tag") want("tags", value);
    }
    for (const { personId, code, value } of said) {
      if (personId !== person.id) continue;
      const need = LIMITS[code];
      if (need) soft[need] = { max: Math.min(value, soft[need]?.max ?? Infinity), weight: IMPORTANT };
      if (code === "want_kind") {
        want("kinds", value);
        soft.kinds.avoid = soft.kinds.avoid.filter((kind) => kind !== value);
      }
      if (code === "want_tag") want("tags", value);
      if (code === "relax") soft[value] = nothing(value);
      if (code === "restate") soft[value] = structuredClone(person.soft[value]);
    }
    return { ...person, soft };
  });
}

/** Take back the last thing someone here said today. Changes made in the form stay. */
export function undo(state, date) {
  const here = present(state);
  const last = state.log.findLast((entry) => entry.date === date && here.has(entry.personId) && entry.code !== "restate");
  if (!last) return state;
  return rollDay({ ...state, log: state.log.filter((entry) => entry.reply !== last.reply) }, date);
}

/** Forget one reply, one lasting preference with its history, or one meal ("eaten:DATE"). */
export function forget(state, id, date = state.today.date) {
  const log = state.log.filter((entry) => entry.id !== id && `long:${sameWish(entry)}` !== id);
  const eaten = state.eaten.filter((meal) => `eaten:${meal.date}` !== id);
  if (log.length === state.log.length && eaten.length === state.eaten.length) return state;
  return rollDay({ ...state, log, eaten }, date);
}

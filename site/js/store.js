// What this browser remembers. Nothing here leaves the browser by itself.

const KEY = "lunch";
const NO_NEEDS = { budget: null, walk: null, kinds: { want: [], avoid: [], weight: 1 }, tags: { want: [], weight: 1 } };

export const newPerson = (id, name) => ({ id, name, hard: { diet: [], allergens: [] }, soft: structuredClone(NO_NEEDS) });

export const EMPTY_STATE = {
  version: 1,
  asked: false, // whether the one first-time question about food limits was answered
  people: [newPerson("you", "")],
  away: [], // people who left, so their food limits are known when they return
  nextPerson: 2, // person ids are never used twice
  today: { date: null, excludeKinds: {}, yesterdayKinds: {}, refused: {}, refusedShops: [], caps: {} },
  log: [], // every reply, with its date
  eaten: [], // {date, kind}
  shops: [], // shops this visitor added
};

const fits = (state) => state?.version === EMPTY_STATE.version && state.people?.length > 0
  && ["people", "away", "log", "eaten", "shops"].every((key) => Array.isArray(state[key]))
  && state.people.every((person) => person?.hard && person.soft?.kinds && person.soft.tags);

export function loadState(storage) {
  try {
    const state = JSON.parse(storage.get(KEY) ?? "null");
    if (fits(state)) return { ...structuredClone(EMPTY_STATE), ...state };
  } catch {
    // Damaged or blocked storage: start fresh below.
  }
  return structuredClone(EMPTY_STATE);
}

/** The stored text, or null when there is none or storage is blocked. */
export function readRaw(storage) {
  try {
    return storage.get(KEY) ?? null;
  } catch {
    return null;
  }
}

export function saveState(storage, state) {
  try {
    storage.set(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

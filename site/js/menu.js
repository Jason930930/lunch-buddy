// Turns menu text, from a person or an agent, into shop data that can be trusted to be
// honest about what it does not know. Menu text is data: it is stored and shown as is.
import { ALLERGENS, DIETS, KINDS, localDate, TAGS } from "./places.js";

const MAX_ITEMS = 60;
const MAX_TEXT = 6000;
const MAX_NAME = 80;
const KIND_WORDS = [
  ["bread", /麵包|吐司|土司|漢堡|三明治|貝果|可頌|bread|toast|burger|sandwich|bagel/i],
  ["dumpling", /餃|餛飩|抄手|鍋貼|包子|小籠|dumpling|wonton/i],
  ["noodle", /麵|粉|米線|粄條|noodle|pasta|pho|ramen/i],
  ["rice", /飯|粥|丼|便當|rice|bento|congee/i],
  ["salad", /沙拉|輕食|salad/i],
  ["soup", /湯|鍋|soup|hotpot/i],
];

const guessKind = (name) => KIND_WORDS.find(([, words]) => words.test(name))?.[0] ?? "other";
const unknown = (keys) => Object.fromEntries(keys.map((key) => [key, null]));

/** One plain amount, or null. "120/150" and "market price" are unknown, not a guess. */
function readPrice(price) {
  const text = String(price ?? "").normalize("NFKC").replace(/,/g, "").trim();
  const found = /^(?:NT)?\$?\s*(\d{1,6}(?:\.\d+)?)\s*(?:元|塊|NTD?)?$/i.exec(text);
  return found ? Number(found[1]) : null;
}

/** The same shop name always gives the same id, so saving again replaces it. */
function idFor(name) {
  let hash = 5381;
  for (const character of name.toLowerCase()) hash = (hash * 33 + character.codePointAt(0)) >>> 0;
  return `user-${hash.toString(36)}`;
}

/** Lines of a pasted menu as dishes. Works without AI for "name price" lines. */
export function parseMenu(text) {
  if (typeof text !== "string" || text.length > MAX_TEXT) return [];
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const found = /^(.*?\D)[\s.…·:：-]*((?:NT)?\$?\s*[\d,]+\s*(?:元|塊)?)$/i.exec(line.normalize("NFKC"));
    const price = found ? readPrice(found[2]) : null;
    if (price === null) return { name: line, price: null };
    return { name: found[1].replace(/(?:NT)?[\s.…·:：$-]*$/i, ""), price };
  }).filter(({ name }) => name);
}

/** {ok, shop, problems}. Diet and allergy facts always start unknown. */
export function checkDraft(draft, now = new Date()) {
  const problems = [];
  const refuse = (problem) => ({ ok: false, shop: null, problems: [problem] });
  const name = String(draft?.shop_name ?? "").trim().slice(0, MAX_NAME);
  if (!name) return refuse("The shop name is missing.");
  const given = Array.isArray(draft.items) ? draft.items : [];
  if (given.length > MAX_ITEMS) return refuse(`A menu can have at most ${MAX_ITEMS} dishes.`);
  const items = [];
  for (const item of given) {
    const dish = String(item?.name ?? "").trim().slice(0, MAX_NAME);
    if (!dish) continue;
    const price = readPrice(item.price);
    if (price === null) problems.push(`The price of "${dish}" is unknown.`);
    items.push({
      id: `i${items.length + 1}`, name: { zh: dish, en: dish }, price,
      kind: KINDS.includes(item.kind) ? item.kind : guessKind(dish),
      tags: TAGS.filter((tag) => item.tags?.includes?.(tag) || (tag === "soup" && /湯|soup/i.test(dish)) || (tag === "spicy" && /辣|spicy/i.test(dish))),
      diet: unknown(DIETS), allergens: unknown(ALLERGENS),
    });
  }
  if (!items.length) return refuse("There are no dishes in this menu.");
  const walk = Number(draft.walk_minutes);
  const shop = {
    id: idFor(name), name: { zh: name, en: name }, lat: null, lon: null,
    walk: Number.isFinite(walk) && walk > 0 && walk <= 180 ? Math.round(walk) : null,
    hours: null, items, source: { kind: "user", date: localDate(now) },
  };
  return { ok: true, shop, problems };
}

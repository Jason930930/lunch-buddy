// Registers the page's operations with the agent runtime. The rules live in app.js;
// this file only turns what an agent sends into what the page expects.
import { App } from "./app.js";
import { NEEDS as NEED_NAMES, SIGNALS } from "./js/needs.js";
import { ALLERGENS, DIETS, KINDS, TAGS } from "./js/places.js";

const IMPORTANT = 3;
const object = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const listOf = (values, description) => ({ type: "array", description, items: { type: "string", enum: values } });

const NEEDS = {
  diet: { type: "array", items: { type: "string" }, description: `Never eats otherwise. Use ${DIETS.join(", ")} when one fits, else a short word.` },
  allergens: { type: "array", items: { type: "string" }, description: `Allergies and foods they cannot eat. Use ${ALLERGENS.join(", ")} when one fits, else the name of the food.` },
  max_price: { type: "number", description: "Most they want to pay, in NT$." },
  max_walk_minutes: { type: "number", description: "Longest walk, in minutes." },
  want_kinds: listOf(KINDS, "Kinds of food they would like."),
  avoid_kinds: listOf(KINDS, "Kinds of food they would rather not have."),
  want_tags: listOf(TAGS, "What they would like about the dish."),
};

const plus = (before, more = []) => [...new Set([...before, ...more])];

/**
 * Change only what was given. Food limits can only be added here: a model that repeats
 * half a list must not drop an allergy. People remove limits themselves on the page.
 */
function withNeeds(person, given) {
  const { hard, soft } = person;
  const limit = (max, before) => (max === undefined ? before : { max, weight: IMPORTANT });
  return {
    ...person,
    hard: { diet: plus(hard.diet, given.diet), allergens: plus(hard.allergens, given.allergens) },
    soft: {
      budget: limit(given.max_price, soft.budget),
      walk: limit(given.max_walk_minutes, soft.walk),
      kinds: { ...soft.kinds, want: given.want_kinds ?? soft.kinds.want, avoid: given.avoid_kinds ?? soft.kinds.avoid },
      tags: { ...soft.tags, want: given.want_tags ?? soft.tags.want },
    },
  };
}

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function setPeople({ visitor, companions = [], leaving = [] }) {
  const { page } = App;
  const { statedPeople, away } = page.getState();
  let list = statedPeople;
  for (const name of leaving) {
    const gone = list.find((person) => person.id !== "you" && sameName(person.name, name));
    if (!gone) return { ok: false, reason: `Nobody called "${name}" is eating with the visitor now.` };
    list = list.filter((person) => person !== gone);
  }
  const restated = [];
  const change = (person, given) => {
    if (given.max_price !== undefined) restated.push({ personId: person.id, need: "budget" });
    if (given.max_walk_minutes !== undefined) restated.push({ personId: person.id, need: "walk" });
    return withNeeds(person, given);
  };
  if (visitor) list = list.map((person) => (person.id === "you" ? change(person, visitor) : person));
  for (const given of companions) {
    const here = list.find((person) => person.id !== "you" && sameName(person.name, given.name));
    const person = here ?? away.find((other) => sameName(other.name, given.name)) ?? page.newPerson(given.name.trim());
    list = here ? list.map((other) => (other === here ? change(here, given) : other)) : [...list, change(person, given)];
  }
  const result = page.setPeople(list, { restated });
  if (result.ok && visitor) page.markAsked();
  return result;
}

const idOf = (person) => App.page.getState().statedPeople.find((candidate) => candidate.id === person || (candidate.name && sameName(candidate.name, person)))?.id ?? person;

function recordReply({ signals }) {
  return App.page.reply(signals.map(({ person, code, value }) => ({ personId: idOf(person), code, value })));
}

/** What an agent needs to talk about the page, without the page's own bookkeeping. */
function readState() {
  const { area, demo, demoReason, now, weather, shops, people, learned, eaten, proposal, slip } = App.page.getState();
  return {
    area: area.name, demo, demoReason, now, weather, people, learned, eaten: eaten.slice(-3), proposal, slip,
    shops: shops.map(({ name, minutes, openNow, stale, source, items }) => ({
      name, minutes, openNow, stale, source, items: items.map((item) => `${item.name.zh} / ${item.name.en}: ${item.price ?? "price unknown"}`),
    })),
  };
}

export const ACTIONS = [
  {
    name: "get_lunch_state",
    description: "Read the time, weather, shops with their dishes and prices, who is eating, what they need, what was eaten lately and the suggestion on screen. Changes nothing. Call it to answer questions about shops or about what is remembered.",
    effect: "read",
    inputSchema: object({}),
    execute: readState,
  },
  {
    name: "propose_lunch",
    description: "Pick what to eat right now for the people on the page and show it. Returns one main suggestion, up to two backups and the reasons you may quote. Call it as soon as the visitor asks what to eat.",
    effect: "write",
    inputSchema: object({}),
    execute: () => App.page.propose(),
  },
  {
    name: "record_reply",
    description: "Record what the visitor or a companion said about the suggestion on screen, for today only, and return the next suggestion. Put every wish in the same reply into one call: \"too expensive and too far\" is two signals.",
    effect: "write",
    inputSchema: object({
      signals: {
        type: "array", minItems: 1, maxItems: 8,
        items: object({
          person: { type: "string", description: "\"you\" for the visitor, or a companion's name." },
          code: { type: "string", enum: SIGNALS, description: "ate_yesterday: they just had this kind. not_this: they do not feel like this kind." },
          value: { type: "string", enum: [...new Set([...KINDS, ...TAGS])], description: `Only for want_kind (${KINDS.join(", ")}) and want_tag (${TAGS.join(", ")}).` },
        }, ["person", "code"]),
      },
    }, ["signals"]),
    execute: recordReply,
  },
  {
    name: "set_people",
    description: "Update who is eating and what they need. visitor updates the visitor. companions adds people or updates them by name; anyone not named stays as they were. leaving removes people by name. This can add food limits but not remove them: people remove limits themselves under \"Who is eating\" on the page. If anything changed, call propose_lunch next.",
    effect: "write",
    inputSchema: object({
      visitor: object(NEEDS),
      leaving: { type: "array", maxItems: 11, items: { type: "string" }, description: "Names of companions who are no longer eating." },
      companions: { type: "array", maxItems: 11, items: object({ name: { type: "string", minLength: 1, maxLength: 40 }, ...NEEDS }, ["name"]) },
    }),
    execute: setPeople,
  },
  {
    name: "relax_need",
    description: "Drop one person's need for today, after a suggestion came back with status relax and they agreed to it. Returns the next suggestion. Never for a diet or an allergy.",
    effect: "write",
    inputSchema: object({
      person: { type: "string", description: "\"you\" for the visitor, or a companion's name or id." },
      need: { type: "string", enum: NEED_NAMES },
    }, ["person", "need"]),
    execute: ({ person, need }) => App.page.relax(idOf(person), need),
  },
  {
    name: "undo_last_reply",
    description: "Take back the last recorded reply or relaxed need from today, when it was misunderstood. Returns the suggestion without it.",
    effect: "write",
    inputSchema: object({}),
    execute: () => App.page.undoReply(),
  },
  {
    name: "choose_option",
    description: "Accept the main suggestion or a backup by its id and show an order slip. It places no order and pays for nothing.",
    effect: "write",
    inputSchema: object({ option_id: { type: "string", description: "The id of the main suggestion or a backup now on screen." } }, ["option_id"]),
    execute: ({ option_id: id }) => App.page.accept(id),
  },
  {
    name: "save_menu",
    description: "Save a shop and its dishes, taken from menu text the visitor pasted, in this browser. The visitor sees every dish and confirms first. Use only dishes and prices that are in the text. Leave price out when the text has none.",
    effect: "irreversible",
    inputSchema: object({
      shop_name: { type: "string", minLength: 1, maxLength: 80 },
      walk_minutes: { type: "number", description: "Minutes on foot, only if the visitor said it." },
      items: {
        type: "array", minItems: 1, maxItems: 60,
        items: object({
          name: { type: "string", minLength: 1, maxLength: 80 },
          price: { type: "number", description: "In NT$. Leave out when unknown." },
          kind: { type: "string", enum: KINDS },
          tags: listOf(TAGS, "Only what the name of the dish makes clear."),
        }, ["name"]),
      },
    }, ["shop_name", "items"]),
    execute: (draft) => App.page.saveMenu(draft),
  },
];

export function registerActions(actions) {
  for (const action of ACTIONS) actions.register(action);
}

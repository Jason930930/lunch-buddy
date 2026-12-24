// Registers the page's operations with the agent runtime. The rules live in app.js;
// this file only turns what an agent sends into what the page expects.
import { App } from "./app.js";
import { SIGNALS } from "./js/needs.js";
import { ALLERGENS, DIETS, KINDS, TAGS } from "./js/places.js";
import { newPerson } from "./js/store.js";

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

function setPeople({ visitor, companions }) {
  const [you, ...others] = App.page.getState().statedPeople;
  let list = others;
  if (companions) {
    list = companions.map((given) => withNeeds(
      others.find((person) => sameName(person.name, given.name)) ?? newPerson(`name:${given.name.trim().toLowerCase()}`, given.name.trim()),
      given,
    ));
  }
  const result = App.page.setPeople([visitor ? withNeeds(you, visitor) : you, ...list]);
  if (result.ok && visitor) App.page.markAsked();
  return result;
}

function recordReply({ signals }) {
  const people = App.page.getState().statedPeople;
  return App.page.reply(signals.map(({ person, code, value }) => ({
    personId: people.find((candidate) => candidate.id === person || sameName(candidate.name, person))?.id ?? person,
    code,
    value,
  })));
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
    description: "Set who is eating and what they need. Give visitor to update the visitor. Give companions as the full list of everyone else eating now: a name left out is no longer eating. Needs you leave out stay as they were. This can add food limits but not remove them: people remove limits themselves under \"Who is eating\" on the page. Then call propose_lunch.",
    effect: "write",
    inputSchema: object({
      visitor: object(NEEDS),
      companions: { type: "array", maxItems: 11, items: object({ name: { type: "string", minLength: 1, maxLength: 40 }, ...NEEDS }, ["name"]) },
    }),
    execute: setPeople,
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

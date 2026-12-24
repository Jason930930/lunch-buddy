// The one entry point between the lunch engine and everything that uses it: the page's
// own buttons and the agents call the same methods, so both follow the same rules.
// Every method answers {ok: true, ...} or {ok: false, reason}.
import { getContext } from "./js/context.js";
import { normalizeLimits } from "./js/limits.js";
import { checkDraft } from "./js/menu.js";
import { applySignals, effectivePeople, forget, promote, rollDay, SIGNALS, undo } from "./js/needs.js";
import { ALLERGENS, DIETS, KINDS, localDate, minutesTo, openStatus, TAGS, TIMEZONE, toOptions } from "./js/places.js";
import { propose } from "./js/propose.js";
import { loadState, saveState } from "./js/store.js";

const WEATHER_MINUTES = 15;
const STALE_DAYS = 60;
const MAX_PEOPLE = 12;
const MAX_WORD = 40;
const MAX_OWN_SHOPS = 30;
const no = (reason) => ({ ok: false, reason });

function whyNotPeople(people) {
  if (!Array.isArray(people) || !people.length || people.length > MAX_PEOPLE) return `Give 1 to ${MAX_PEOPLE} people.`;
  const ids = people.map((person) => person.id);
  if (!ids.includes("you")) return "The visitor (id \"you\") must be in the list.";
  if (new Set(ids).size !== ids.length) return "Two people have the same name.";
  for (const { hard, soft } of people) {
    const words = [...hard.diet, ...hard.allergens];
    if (words.length > 20 || words.some((word) => typeof word !== "string" || !word.trim() || word.length > MAX_WORD)) return "A food limit is empty or too long.";
    for (const limit of [soft.budget, soft.walk]) {
      if (limit && !(Number.isFinite(limit.max) && limit.max >= 1 && limit.max <= 100000)) return "A price or walking limit must be 1 or more.";
    }
  }
  return null;
}

/** One visitor's lunch: the shops, the people eating, the moment and the suggestion. */
class Page {
  #listeners = [];

  constructor({ shops, storage, area, clock, geo, fetchFn }) {
    Object.assign(this, { baseShops: shops, storage, area, clock, geo, fetchFn });
    this.state = loadState(storage);
    this.mode = "not_asked"; // a demo reason, or null to use the visitor's location
    this.ctx = null;
    this.proposal = null;
    this.slip = null;
  }

  get shops() {
    return [...this.baseShops, ...this.state.shops];
  }

  onChange(listener) {
    this.#listeners.push(listener);
  }

  #changed(state = this.state) {
    this.state = state;
    this.saved = saveState(this.storage, state);
    for (const listener of this.#listeners) listener();
  }

  #date() {
    return localDate(this.ctx.now, this.ctx.timezone);
  }

  /** Weather replies are kept for a while, so a reply never waits for the network twice. */
  #weather = new Map();

  #fetchWeather = async (url, options) => {
    const kept = this.#weather.get(url);
    if (kept && this.clock() - kept.at < WEATHER_MINUTES * 60000) return kept.reply;
    const answer = await this.fetchFn(url, options);
    const body = answer.ok ? await answer.json() : null;
    const reply = { ok: answer.ok, json: async () => body };
    this.#weather.set(url, { at: this.clock(), reply });
    return reply;
  };

  async refresh() {
    const { geo, area } = this;
    const fetchFn = this.fetchFn && this.#fetchWeather;
    this.ctx = await getContext({ geo, fetchFn, area, now: this.clock(), demoReason: this.mode });
    this.state = rollDay(this.state, this.#date());
  }

  #isStale(shop) {
    return (this.clock() - Date.parse(shop.source.date)) / 86400000 > STALE_DAYS;
  }

  /** An option without scores: they are ours to weigh, not facts to quote. */
  #showOption(option) {
    const { id, name, source, lat, lon } = option.shop;
    return {
      id: option.id,
      shop: { id, name, lat, lon, source, stale: this.#isStale(option.shop) },
      item: option.item,
      minutes: option.minutes,
      open: option.open,
      needsCheck: option.needsCheck,
      plates: option.plates.map(({ personId, item, needsCheck }) => ({ personId, item, needsCheck })),
    };
  }

  #showProposal() {
    const found = this.proposal;
    if (!found) return null;
    if (found.status === "closed") {
      return { status: "closed", next: found.next && { shop: found.next.shop.name, at: found.next.at.toISOString() } };
    }
    if (found.status === "relax") return found;
    return { ...found, main: this.#showOption(found.main), backups: found.backups.map((option) => this.#showOption(option)) };
  }

  #suggest(previous = null) {
    const { state, ctx } = this;
    const found = propose({ options: toOptions(this.shops, ctx), people: effectivePeople(state), today: state.today, ctx, previous });
    this.proposal = found;
    this.slip = null;
  }

  async propose() {
    await this.refresh();
    this.#suggest();
    this.#changed();
    return structuredClone({
      ok: true,
      demo: this.#isDemo(),
      askAboutLimits: !this.state.asked,
      people: this.state.people.map(({ id, name }) => ({ id, name })),
      proposal: this.#showProposal(),
    });
  }

  async reply(signals) {
    const current = this.proposal?.main;
    if (!current) return no("There is no suggestion on screen yet. Suggest something first.");
    if (!Array.isArray(signals) || !signals.length) return no("Say what to change.");
    const ids = this.state.people.map((person) => person.id);
    for (const { personId, code, value } of signals) {
      if (!ids.includes(personId)) return no(`Nobody here is called "${personId}". People: ${ids.join(", ")}.`);
      if (!SIGNALS.includes(code)) return no(`"${code}" is not a reply this page knows.`);
      if (code === "want_kind" && !KINDS.includes(value)) return no(`The kind must be one of: ${KINDS.join(", ")}.`);
      if (code === "want_tag" && !TAGS.includes(value)) return no(`The tag must be one of: ${TAGS.join(", ")}.`);
    }
    await this.refresh();
    this.state = applySignals(this.state, signals, current, this.#date());
    this.#suggest(current);
    this.#changed();
    const understood = signals.map(({ personId, code, value = null }) => ({ personId, code, value }));
    return structuredClone({ ok: true, understood, proposal: this.#showProposal() });
  }

  async undoReply() {
    await this.refresh();
    const state = undo(this.state, this.#date());
    if (state === this.state) return no("There is no reply from today to undo.");
    this.state = state;
    this.#suggest();
    this.#changed();
    return structuredClone({ ok: true, proposal: this.#showProposal() });
  }

  setPeople(people) {
    const reason = whyNotPeople(people);
    if (reason) return no(reason);
    this.proposal = null;
    this.slip = null;
    this.#changed({ ...this.state, people: structuredClone(people).map((person) => ({ ...person, hard: normalizeLimits(person.hard) })) });
    return { ok: true, people: this.getState().people };
  }

  /** The first-time question about food limits was answered or skipped. */
  markAsked() {
    this.#changed({ ...this.state, asked: true });
    return { ok: true };
  }

  accept(optionId) {
    const found = this.proposal;
    const chosen = [found?.main, ...(found?.backups ?? [])].find((option) => option?.id === optionId);
    if (!chosen) return no("That option is not on screen. Choose the main suggestion or a backup.");
    const { shop, plates, minutes } = chosen;
    const names = new Map(this.state.people.map((person) => [person.id, person.name]));
    const prices = plates.map((plate) => plate.item.price);
    const lines = plates.map(({ personId, item }) => ({ personId, person: names.get(personId), item: item.name, price: item.price }));
    const notes = ["not_an_order"];
    if (shop.source.kind === "demo") notes.push("demo_shop");
    if (chosen.needsCheck) notes.push("ask_shop");
    if (chosen.open === null) notes.push("hours_unknown");
    if (prices.includes(null)) notes.push("price_unknown");
    if (this.#isStale(shop)) notes.push("stale");
    this.slip = {
      optionId, shop: shop.name, item: chosen.item.name, lines, minutes, notes,
      price: prices.includes(null) ? null : prices.reduce((sum, price) => sum + price, 0),
      mapUrl: shop.lat === null ? null : `https://www.openstreetmap.org/?mlat=${shop.lat}&mlon=${shop.lon}#map=18/${shop.lat}/${shop.lon}`,
    };
    const date = this.#date();
    const mine = plates.find((plate) => plate.personId === "you");
    const eaten = [...this.state.eaten.filter((meal) => meal.date !== date), { date, kind: mine.item.kind }].slice(-60);
    this.#changed({ ...this.state, eaten });
    return structuredClone({ ok: true, slip: this.slip });
  }

  forget(id) {
    const before = this.state.log.length;
    const state = forget(this.state, id);
    if (state.log.length === before) return no("Nothing is remembered under that id.");
    this.state = state;
    if (this.proposal) this.#suggest();
    this.#changed();
    return { ok: true };
  }

  /** Add or replace one shop in this browser. Diet and allergy facts start unknown. */
  saveMenu(draft) {
    const { ok, shop, problems } = checkDraft(draft, this.clock());
    if (!ok) return no(problems[0]);
    const others = this.state.shops.filter((other) => other.id !== shop.id);
    if (others.length >= MAX_OWN_SHOPS) return no(`This browser keeps at most ${MAX_OWN_SHOPS} added shops. Remove one first.`);
    this.#setShops([...others, shop]);
    return { ok: true, shop: { id: shop.id, name: shop.name, dishes: shop.items.length }, problems };
  }

  /** What a person checked with the shop: diets it fits, allergens it is free of. */
  confirmDish(shopId, itemId, { diet = [], freeOf = [] }) {
    const shops = structuredClone(this.state.shops);
    const item = shops.find((shop) => shop.id === shopId)?.items.find((dish) => dish.id === itemId);
    if (!item) return no("That dish is not in a shop you added.");
    for (const key of DIETS) item.diet[key] = diet.includes(key) ? true : null;
    for (const key of ALLERGENS) item.allergens[key] = freeOf.includes(key) ? false : null;
    this.#setShops(shops);
    return { ok: true };
  }

  removeShop(id) {
    const shops = this.state.shops.filter((shop) => shop.id !== id);
    if (shops.length === this.state.shops.length) return no("That is not a shop you added.");
    this.#setShops(shops);
    return { ok: true };
  }

  /** The added shops as JSON, in the same format as data/area.json. */
  exportMenus() {
    return JSON.stringify({ shops: this.state.shops }, null, 2);
  }

  #setShops(shops) {
    this.proposal = null; // it may show a dish that just changed
    this.slip = null;
    this.#changed({ ...this.state, shops });
  }

  /** On: the demo street at 12:15. Off: the visitor's own place and time, if allowed. */
  async setDemo(on) {
    this.mode = on ? "chosen" : null;
    await this.refresh();
    if (this.ctx.demo) this.mode = this.ctx.demoReason;
    this.proposal = null;
    this.slip = null;
    this.#changed();
    return { ok: true, demo: this.ctx.demo, demoReason: this.ctx.demoReason };
  }

  #isDemo() {
    return this.ctx.demo || this.shops.some((shop) => shop.source.kind === "demo");
  }

  /** A fresh, plain-data copy of what the page knows. */
  getState() {
    const { state, ctx } = this;
    const today = state.log.filter((entry) => entry.date === state.today.date)
      .map(({ id, personId, code, value, kind }) => ({ id, personId, code, value, kind }));
    return structuredClone({
      area: this.area,
      demo: this.#isDemo(),
      demoReason: ctx.demoReason,
      now: ctx.now.toISOString(),
      weather: { rain: ctx.rain, temp: ctx.temp },
      shops: this.shops.map((shop) => ({
        id: shop.id, name: shop.name, source: shop.source, stale: this.#isStale(shop),
        openNow: openStatus(shop, ctx.now, ctx.timezone), minutes: minutesTo(ctx, shop),
        items: shop.items.map(({ name, price }) => ({ name, price })),
      })),
      ownShops: state.shops,
      asked: state.asked,
      saved: this.saved ?? true,
      people: effectivePeople(state),
      statedPeople: state.people,
      learned: { today, lasting: promote(state.log) },
      eaten: state.eaten,
      proposal: this.#showProposal(),
      slip: this.slip,
    });
  }
}

export class App {
  static page = null;

  static async create({ shops, storage, area, clock = () => new Date(), geo, fetchFn }) {
    const { lat, lon } = shops[0] ?? { lat: 0, lon: 0 };
    const page = new Page({ shops, storage, area: area ?? { lat, lon, timezone: TIMEZONE }, clock, geo, fetchFn });
    // No location question and no weather call yet: both wait until they are useful.
    page.ctx = await getContext({ area: page.area, now: clock(), demoReason: page.mode, fetchFn: undefined });
    page.state = rollDay(page.state, localDate(page.ctx.now, page.ctx.timezone));
    return page;
  }
}

/** localStorage behind the two methods the page needs. */
const browserStorage = {
  get: (key) => localStorage.getItem(key),
  set: (key, value) => localStorage.setItem(key, value),
};

const askLocation = () => new Promise((resolve, reject) => {
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
    reject,
    { timeout: 10000, maximumAge: 300000 },
  );
});

// Node tests import this file too, so touch the page only in a browser.
if (typeof document !== "undefined") {
  const { shops, ...area } = await (await fetch(new URL("./data/area.json", import.meta.url))).json();
  App.page = await App.create({ shops, area, storage: browserStorage, geo: askLocation, fetchFn: fetch.bind(globalThis) });
  const { mountView } = await import("./js/view.js");
  mountView(App.page);
}

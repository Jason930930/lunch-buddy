// The group chat: one phone, several people taking turns, and the companion as one more
// member. Holds who said what. It draws nothing, so it can be tested without a page.
import { translator } from "./i18n.js";
import { understand } from "./phrases.js";

const MAX_TEXT = 6000;
const MAX_MESSAGES = 200;
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What each button says on behalf of the person who presses it. */
const WORDS = {
  ask: "ask", accept: "accept", others: "s_others", undo: "s_undo", no_limits: "first_no", choose_backup: "s_choose", relax: "s_relax",
  too_expensive: "s_too_expensive", too_far: "s_too_far", ate_yesterday: "s_ate_yesterday", not_this: "s_not_this",
};
const REPLIES = ["too_expensive", "too_far", "ate_yesterday", "not_this"];

export class Chat {
  #listeners = [];
  #queue = Promise.resolve();
  #nextId = 1;
  #members;

  constructor(page) {
    this.page = page;
    this.messages = []; // {id, from: person id | "ai" | "system", ...}
    this.speaker = "you";
    this.waiting = 0; // how many messages have no answer yet
    this.agent = null; // {ready(), ask(text)}, once the AI part has loaded
    this.language = "zh";
    this.#members = this.#names();
    page.onChange(() => this.#noticePeople());
  }

  get people() {
    return this.page.getState().people;
  }

  onChange(listener) {
    this.#listeners.push(listener);
  }

  changed() {
    for (const listener of this.#listeners) listener();
  }

  #names() {
    return new Map(this.page.state.people.map((person) => [person.id, person.name]));
  }

  #post(message) {
    const posted = { id: this.#nextId, known: false, ...message };
    this.#nextId += 1;
    this.messages = [...this.messages, posted].slice(-MAX_MESSAGES);
    this.changed();
    return posted;
  }

  /** The companion's message, with the names it may mention as they were then. */
  #answer(message) {
    return this.#post({ from: "ai", names: Object.fromEntries(this.#names()), ...message });
  }

  #noticePeople() {
    const now = this.#names();
    const before = this.#members;
    this.#members = now;
    if (!now.has(this.speaker)) this.speaker = "you";
    for (const [id, name] of now) if (!before.has(id)) this.#post({ from: "system", key: "joined", values: { name } });
    for (const [id, name] of before) if (!now.has(id)) this.#post({ from: "system", key: "left", values: { name } });
    this.changed();
  }

  setSpeaker(id) {
    if (!this.#names().has(id)) return false;
    this.speaker = id;
    this.changed();
    return true;
  }

  /** The suggestion that can still be answered: the newest one, if the page still has it. */
  isLive(message) {
    const { proposal, slip } = this.page;
    return Boolean(proposal && !slip && message.proposal && message === this.messages.findLast((one) => one.proposal || one.slip)
      && message.proposal.main?.id === proposal.main?.id && message.proposal.status === proposal.status);
  }

  /** Do things one after another, in the order people said them. */
  #inTurn(work) {
    this.waiting += 1;
    this.changed();
    const turn = this.#queue.then(async () => {
      try {
        await work();
      } catch (error) {
        console.error(error);
        this.#answer({ kind: "failed", reason: "" });
      }
      this.waiting -= 1;
      this.changed();
    });
    this.#queue = turn;
    return turn;
  }

  #say(content) {
    const { speaker } = this;
    return this.#post({ from: speaker, name: this.#names().get(speaker), ...content });
  }

  /** Someone presses a button. It shows as something they said. */
  press(action, data = {}) {
    const { speaker } = this;
    this.#say({ key: WORDS[action], values: this.#valuesFor(action, data) });
    const meaning = REPLIES.includes(action) ? { action: "reply", code: action } : { action, ...data };
    return this.#inTurn(() => this.#act(meaning, speaker));
  }

  #valuesFor(action, { optionId, need }) {
    const option = this.page.proposal?.backups?.find((one) => one.id === optionId);
    if (action === "choose_backup" && option) return { dish: option.plates.length > 1 ? option.shop.name : option.item.name };
    return need ? { need } : {};
  }

  /** Someone types a message. With AI it goes there; without, simple sentences still work. */
  async send(typed) {
    const text = typed.trim().slice(0, MAX_TEXT);
    if (!text) return;
    const { speaker } = this;
    const message = this.#say({ text });
    await this.#inTurn(async () => {
      if (this.agent?.ready()) await this.#askAgent(message);
      else await this.#act(understand(text) ?? { action: "unclear" }, speaker);
    });
  }

  async #act(meaning, speaker) {
    const { page } = this;
    const { action } = meaning;
    if (action === "ask") return this.#suggest(await page.propose());
    if (action === "unclear") return this.#answer({ kind: "unclear" });
    if (action === "no_limits") {
      page.markAsked();
      return this.#answer({ kind: "no_limits" });
    }
    if (action === "limits") return this.#noteLimits(meaning.words, speaker);
    if (action === "undo") return this.#suggest(await page.undoReply(), "undone");
    if (action === "relax") return this.#suggest(await page.relax(meaning.personId, meaning.need), "changed");
    if (!page.proposal || page.slip) return this.#answer({ kind: "ask_first" });
    if (action === "reply") return this.#suggest(await page.reply([{ personId: speaker, code: meaning.code, value: meaning.value }]), "changed");
    if (!page.proposal.main) return this.#answer({ kind: "ask_first" });
    if (action === "others") return this.#answer({ kind: "others", proposal: page.getState().proposal });
    const result = page.accept(meaning.optionId ?? page.proposal.main.id);
    return result.ok ? this.#answer({ kind: "slip", slip: result.slip }) : this.#answer({ kind: "refused", reason: result.reason });
  }

  #suggest(result, how = "first") {
    if (!result.ok) return this.#answer({ kind: "refused", reason: result.reason });
    const { proposal, understood } = this.page.getState();
    return this.#answer({ kind: "proposal", how, proposal, understood });
  }

  /** Food limits said in the chat are added to the speaker's; none is ever taken away here. */
  async #noteLimits(words, speaker) {
    const { page } = this;
    const shown = page.proposal && !page.slip;
    const person = page.getState().statedPeople.find((one) => one.id === speaker);
    if (!person) return this.#answer({ kind: "refused", reason: "" });
    const result = page.updatePerson({ ...person, hard: { diet: person.hard.diet, allergens: [...person.hard.allergens, ...words] } });
    if (!result.ok) return this.#answer({ kind: "refused", reason: result.reason });
    if (speaker === "you") page.markAsked();
    const { hard } = page.getState().statedPeople.find((one) => one.id === speaker);
    if (shown) await page.propose();
    return this.#answer({ kind: "noted", who: speaker, limits: hard, ...(shown && { proposal: page.getState().proposal }) });
  }

  /**
   * Run a change made outside the conversation, such as in the form, and work out the
   * suggestion again when there was one. Several changes in a row share one message.
   */
  update(change) {
    let result;
    return this.#inTurn(async () => {
      const shown = this.page.slip ? null : this.page.proposal;
      result = await change();
      if (!result?.ok || !shown || shown === this.page.proposal) return;
      await this.page.propose();
      const { proposal } = this.page.getState();
      const last = this.messages.at(-1);
      if (last?.kind !== "recount") this.#answer({ kind: "recount", proposal });
      else this.messages = [...this.messages.slice(0, -1), { ...last, proposal, names: Object.fromEntries(this.#names()) }];
    }).then(() => result);
  }

  /** Someone joins. A name that was here before comes back with their food limits. */
  addPerson(typed) {
    const name = typed.trim().slice(0, 40);
    return this.update(() => {
      const { statedPeople, away } = this.page.getState();
      if (!name) return { ok: false, reason: "empty" };
      if (statedPeople.some((person) => person.id !== "you" && sameName(person.name, name))) return { ok: false, reason: "taken" };
      const before = away.find((person) => sameName(person.name, name));
      return before ? this.page.returnPerson(before.id) : this.page.addPerson(name);
    });
  }

  /** Clear the talk and today's replies, for everyone. */
  startOver() {
    return this.#inTurn(() => {
      this.page.startOver();
      this.agent?.reset?.();
      this.messages = [];
    });
  }

  /** What the AI has not heard yet, one line for each speaker, the newest last. */
  #briefing(unheard) {
    const t = translator(this.language);
    const line = (text) => text.replace(/\s*[\r\n]+\s*/g, " / ").replaceAll("[", "(").replaceAll("]", ")").trim();
    const label = (message) => {
      if (message.from === "you") return "Visitor";
      const name = line(message.name).replaceAll("/", " ");
      return /^(?:visitor|page)$/i.test(name) ? `${name} (guest)` : name;
    };
    const words = (message) => message.text ?? t(message.key, { ...message.values, need: message.values?.need && t(`need_${message.values.need}`), dish: message.values?.dish?.[this.language] });
    const page = ({ proposal, slip }) => {
      if (slip) return `They chose ${slip.shop.zh}. The order slip is shown.`;
      if (proposal?.main) return `The suggestion on screen is now ${proposal.main.shop.name.zh}: ${proposal.main.plates.map(({ item }) => item.name.zh).join(", ")}.`;
      return proposal ? `No suggestion: status ${proposal.status}.` : null;
    };
    return unheard.flatMap((message) => {
      if (message.from === "system") return [`[Page] ${line(message.values.name)} ${message.key}.`];
      if (message.from !== "ai") return [`[${label(message)}] ${line(words(message))}`];
      const news = page(message);
      return news ? [`[Page] ${line(news)}`] : [];
    }).join("\n");
  }

  async #askAgent(message) {
    if (message.known) return; // already answered together with an earlier message
    const { page } = this;
    const unheard = this.messages.filter((one) => !one.known);
    const alone = unheard.length === 1 && message.from === "you";
    const [proposal, slip] = [page.proposal, page.slip];
    const firstNew = this.#nextId;
    let text;
    try {
      text = await this.agent.ask(alone ? message.text : this.#briefing(unheard));
    } catch (error) {
      this.#answer({ kind: "failed", reason: error.message, known: true });
      return;
    }
    // The AI heard these, and it caused whatever the page itself posted meanwhile.
    for (const one of [...unheard, ...this.messages.filter((other) => other.id >= firstNew && other.from === "system")]) one.known = true;
    const state = page.getState();
    this.#answer({
      kind: "agent", text, known: true,
      ...(page.proposal && page.proposal !== proposal && { proposal: state.proposal, understood: state.understood }),
      ...(page.slip && page.slip !== slip && { slip: state.slip }),
    });
  }
}

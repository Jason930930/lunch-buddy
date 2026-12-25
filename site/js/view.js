// Draws the group chat and the menu behind it, from the state of App.chat and App.page. All text goes in through textContent, so shop
// and menu text can never become markup.
import { firstLanguage, translator } from "./i18n.js";
import { checkDraft, parseMenu } from "./menu.js";
import { ALLERGENS, DIETS, KINDS, TAGS } from "./places.js";
import { EnterKey } from "../runtime/enter-key.js";

// Said every time: what the suggestion costs. The rest is only shown when there is room.
const COSTS = ["cheaper", "pricier", "closer", "farther", "over_budget", "over_walk", "same_as_yesterday"];
const SHOWN_ELSEWHERE = ["ask_shop", "hours_unknown", "price_unknown"];
const ANSWERS = ["accept", "too_expensive", "too_far", "ate_yesterday", "not_this", "others"];
const ISSUES = "https://github.com/Jason930930/lunch-buddy/issues/new";
const $ = (selector) => document.querySelector(selector);

/** h("button", {class: "x", onclick: f}, "text", child) */
function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value === null || value === undefined) continue;
    if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
    else element.setAttribute(key, value === true ? "" : value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

class View {
  constructor(chat) {
    this.chat = chat;
    this.page = chat.page;
    this.lang = firstLanguage(navigator.languages);
    this.message = "";
    this.openPeople = new Set();
    this.drawn = new Map(); // message id -> {element, signature}
  }

  t = (key, values) => translator(this.lang)(key, values);
  named = (name) => name[this.lang] || name.zh || name.en;
  who = (id, names) => (id === "you" ? this.t("you") : names[id] ?? id);
  walk = (minutes) => (minutes === null ? this.t("walk_unknown") : this.t("walk", { n: minutes }));
  price = (price) => (price === null ? this.t("price_unknown") : this.t("price", { n: price }));

  get colon() {
    return this.lang === "zh" ? "：" : ": ";
  }

  get comma() {
    return this.lang === "zh" ? "、" : ", ";
  }

  start() {
    const { chat } = this;
    $("#language").addEventListener("click", () => {
      this.lang = this.lang === "zh" ? "en" : "zh";
      this.render();
    });
    $("#open-menu").addEventListener("click", () => this.openMenu());
    $("#close-menu").addEventListener("click", () => $("#menu").close());
    $("#composer").addEventListener("submit", (event) => {
      event.preventDefault();
      const box = $("#message");
      const text = box.value;
      box.value = "";
      chat.send(text);
      box.focus();
    });
    $("#message").addEventListener("keydown", (event) => {
      if (event.shiftKey || !EnterKey.sendsMessage(event)) return;
      event.preventDefault();
      $("#composer").requestSubmit();
    });
    $("#join").addEventListener("submit", (event) => this.join(event));
    // The second click of a double click must not answer the suggestion that just appeared.
    for (const place of ["#log", "#chips"]) {
      $(place).addEventListener("click", (event) => {
        // The runtime's own questions come while the AI waits for the answer: never block those.
        if (event.target.closest(".ns-consent, .ns-linker")) return;
        if (event.target.closest("button") && (chat.waiting || event.detail > 1)) event.stopPropagation();
      }, true);
    }
    this.menuForm();
    chat.onChange(() => this.render());
    this.render();
  }

  /** Run a change from the menu, and show the reason there when it is refused. */
  async run(change) {
    this.message = "";
    const result = await this.chat.update(change);
    if (result?.ok === false) this.message = result.reason;
    this.render();
    if (this.message) $("#menu-message").scrollIntoView({ block: "nearest" });
    return result;
  }

  openMenu(part = null) {
    const menu = $("#menu");
    if (!menu.open) menu.showModal();
    const target = part && $(part);
    if (!target) return;
    target.closest("details")?.setAttribute("open", "");
    target.scrollIntoView({ block: "start" });
    target.focus();
  }

  openLimits(id) {
    this.openPeople.add(id);
    this.drawnPeople = null;
    this.render();
    this.openMenu(`[data-key="${CSS.escape(`person-${id}`)}"]`);
  }

  render() {
    const focused = document.activeElement;
    const focusKey = focused?.dataset?.key;
    const inChips = Boolean(focused?.closest?.("#chips"));
    this.state = this.page.getState();
    const { t, chat, state } = this;
    chat.language = this.lang;
    document.documentElement.lang = this.lang === "zh" ? "zh-Hant" : "en";
    document.title = `${t("title")} · ${this.lang === "zh" ? "Lunch Buddy" : "午餐同行人"}`;
    for (const element of document.querySelectorAll("[data-t]")) element.textContent = t(element.dataset.t);
    for (const element of document.querySelectorAll("[data-label]")) element.setAttribute("aria-label", t(element.dataset.label));
    const names = this.names();
    $("#members").textContent = [...state.statedPeople.map(({ id }) => this.who(id, names)), t("ai_member")].join(this.comma);
    $("#message").placeholder = t("say_as", { who: this.who(chat.speaker, names) });
    $("#notice").textContent = this.demoText();
    $("#location").replaceChildren(...this.location());
    $("#menu-message").textContent = this.message;
    $("#speakers").replaceChildren(...this.speakers(names));
    $("#chips").replaceChildren(...this.chips());
    this.drawLog();
    $("#learned").replaceChildren(...this.learned());
    $("#own-shops").replaceChildren(...this.ownShops());
    // Keep a half-filled form: redraw people only when they or the language changed.
    const people = JSON.stringify([this.lang, state.statedPeople, state.away]);
    if (people !== this.drawnPeople) {
      this.drawnPeople = people;
      if (this.keepForms) this.updateSummaries();
      else $("#people").replaceChildren(...this.people());
    }
    if (document.activeElement !== document.body) return;
    const again = focusKey && $(`[data-key="${CSS.escape(focusKey)}"]`);
    if (again) again.focus();
    else if (inChips) $("#chips button")?.focus();
  }

  names = () => Object.fromEntries(this.state.statedPeople.map((person) => [person.id, person.name]));

  demoText() {
    const { t, state } = this;
    return [
      state.demoReason === null ? "" : t(`demo_${state.demoReason}`, { area: this.named(state.area.name) }),
      state.shops.some((shop) => shop.source.kind === "demo") ? t("demo_shops") : "",
      state.saved ? "" : t("not_saved"),
    ].filter(Boolean).join(" ");
  }

  location() {
    const { t, state } = this;
    const real = state.demoReason === null;
    return [
      h("p", { role: "status", id: "location-status" }, real ? t("location_on") : t(`demo_${state.demoReason}`, { area: this.named(state.area.name) })),
      h("button", { "data-key": "location", onclick: () => {
        if (!real) $("#location-status").textContent = t("locating");
        this.run(() => this.page.setDemo(real));
      } }, t(real ? "use_demo" : "use_location")),
    ];
  }

  /** Whose turn it is to hold the phone. */
  speakers(names) {
    const { t, chat } = this;
    return [
      h("span", { id: "speakers-label" }, t("speaking")),
      ...Object.keys(names).map((id) => h("button", { type: "button", "data-key": `speak-${id}`, "aria-pressed": String(id === chat.speaker), onclick: () => chat.setSpeaker(id) }, this.who(id, names))),
      h("button", { type: "button", "data-key": "add-person", "aria-label": t("add_person"), "aria-expanded": String(!$("#join").hidden), "aria-controls": "join", onclick: () => {
        $("#join").hidden = !$("#join").hidden;
        this.render();
        if (!$("#join").hidden) $("#join-name").focus();
      } }, "＋"),
    ];
  }

  async join(event) {
    event.preventDefault();
    const field = $("#join-name");
    const result = await this.chat.addPerson(field.value);
    $("#join-problem").textContent = result.ok ? "" : { empty: this.t("join_empty"), taken: this.t("join_taken") }[result.reason] ?? result.reason;
    if (!result.ok) return field.focus();
    field.value = "";
    $("#join").hidden = true;
    this.chat.setSpeaker(this.state.statedPeople.at(-1).id);
    return $(`[data-key="${CSS.escape(`speak-${this.chat.speaker}`)}"]`)?.focus();
  }

  /** Things the person speaking can say with one press. */
  chips() {
    const { t, chat } = this;
    const live = chat.messages.findLast((message) => chat.isLive(message));
    const say = (action, label = t(action === "ask" || action === "accept" ? action : `s_${action}`)) => h("button", {
      type: "button", class: action === "ask" || action === "accept" ? "primary" : null, "data-key": `say-${action}`, onclick: () => chat.press(action),
    }, label);
    if (live?.proposal.status === "ok") return ANSWERS.map((action) => say(action));
    // Replies from earlier today still count after a reload, when nobody can see them.
    const again = h("button", { type: "button", "data-key": "start-over", onclick: () => chat.startOver() }, t("start_over"));
    return live && this.state.learned.today.length ? [say("ask"), again] : [say("ask")];
  }

  drawLog() {
    const { chat, state } = this;
    const log = $("#log");
    let added = false;
    for (const [id, { element }] of this.drawn) {
      if (chat.messages.some((message) => message.id === id)) continue;
      element.remove();
      this.drawn.delete(id);
    }
    for (const message of chat.messages) {
      const live = chat.isLive(message);
      const signature = JSON.stringify([this.lang, message, live, live && state.asked]);
      const before = this.drawn.get(message.id);
      if (before?.signature === signature) continue;
      const element = this.bubble(message, live);
      if (before) before.element.replaceWith(element);
      else log.append(element);
      added ||= !before || message === chat.messages.at(-1);
      this.drawn.set(message.id, { element, signature });
    }
    $("#empty").hidden = chat.messages.length > 0;
    $("#empty-ai").hidden = Boolean(chat.agent?.ready());
    $("#typing").textContent = chat.waiting ? this.t("thinking") : "";
    if (added || chat.waiting) $("#scroll").scrollTop = $("#scroll").scrollHeight;
  }

  bubble(message, live) {
    const { t } = this;
    const { from } = message;
    if (from === "system") return h("li", { class: "system" }, t(message.key, message.values));
    const mine = from === "you";
    const name = from === "ai" ? t("ai_name") : mine ? t("you") : message.name;
    const color = from === "ai" ? "ai" : mine ? "c0" : `c${1 + (Number(from.slice(1)) % 4)}`;
    return h("li", { class: mine ? "row me" : "row" },
      h("span", { class: `avatar ${color}`, "aria-hidden": "true" }, from === "ai" ? "AI" : this.initial(name)),
      h("div", { class: "said" }, h("span", { class: mine ? "name sr-only" : "name" }, name), ...(from === "ai" ? this.aiSays(message, live) : [h("p", { class: "bubble" }, this.words(message))])));
  }

  /** 小美 is known by 美, Mei by M. */
  initial = (name) => (/^\p{Script=Han}{2,}$/u.test(name) ? [...name].at(-1) : [...name][0].toUpperCase());

  words({ text, key, values = {} }) {
    return text ?? this.t(key, { need: values.need && this.t(`need_${values.need}`), dish: values.dish && this.named(values.dish) });
  }

  /** The companion's words, then a card with the facts. */
  aiSays(message, live) {
    const { t, chat } = this;
    const { kind, proposal, slip, names } = message;
    const bubble = (...content) => h("p", { class: "bubble" }, ...content);
    const button = (label, key, onclick) => h("button", { type: "button", "data-key": `${key}-${message.id}`, onclick }, label);
    const setup = () => button(t("connect_ai"), "connect", () => this.openMenu("#assistant-heading"));
    if (kind === "unclear") return [bubble(t("unclear")), h("div", { class: "actions" }, setup(), button(t("set_limits"), "limits", () => this.openLimits(chat.speaker)))];
    if (kind === "failed") return [bubble(t("failed"), message.reason ? ` (${message.reason})` : ""), h("div", { class: "actions" }, setup())];
    if (kind === "refused") return [bubble(message.reason || t("failed"))];
    if (kind === "ask_first" || kind === "no_limits") return [bubble(t(kind))];
    if (kind === "others") {
      if (!proposal.backups.length) return [bubble(t("others_none"))];
      return [bubble(t("others")), ...proposal.backups.map((option) => this.card(option, names,
        live && h("button", { type: "button", "data-key": `take-${option.id}`, onclick: () => chat.press("choose_backup", { optionId: option.id }) }, t("choose_backup"))))];
    }
    const parts = [];
    if (kind === "agent") parts.push(bubble(message.text));
    if (kind === "slip") parts.push(bubble(t("slip_ready")));
    if (kind === "noted") parts.push(bubble(t("noted", { who: this.who(message.who, names), limits: this.limitWords(message.limits).join(this.comma) })));
    if (slip) return [...parts, this.slip(slip, names)];
    if (!proposal) return parts;
    if (kind !== "agent") parts.push(bubble(this.suggestion(proposal, kind === "proposal" ? message.how : kind === "noted" ? "changed" : kind)));
    if (proposal.status === "ok") parts.push(this.card(proposal.main, names));
    if (live && proposal.status === "relax" && proposal.relax.length) {
      parts.push(h("div", { class: "actions" }, proposal.relax.slice(0, 3).map(({ personId, need, unlocks }) =>
        button(t("relax_one", { who: this.who(personId, names), need: t(`need_${need}`), n: unlocks }), `relax-${personId}-${need}`, () => chat.press("relax", { personId, need })))));
    }
    if (live && message.understood) {
      const what = message.understood.map((entry) => `${this.who(entry.personId, names)}${this.lang === "zh" ? "" : " – "}${this.wish(entry)}`).join(this.comma);
      parts.push(h("p", { class: "understood" }, t("understood", { what }), " ", button(t("undo"), "undo", () => chat.press("undo"))));
    }
    if (live && kind !== "agent" && proposal.status === "ok" && !this.state.asked) {
      parts.push(bubble(t("first_question")), h("div", { class: "actions" },
        button(t("first_yes"), "limits-yes", () => this.openLimits("you")), button(t("first_no"), "limits-no", () => chat.press("no_limits"))));
    }
    return parts;
  }

  /** One clear sentence for the suggestion, with what it costs or saves. */
  suggestion(proposal, how) {
    const { t, state } = this;
    if (proposal.status === "closed") {
      return [t("closed"), proposal.next ? t("closed_next", {
        shop: this.named(proposal.next.shop),
        time: new Date(proposal.next.at).toLocaleString(this.lang === "zh" ? "zh-TW" : "en", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: state.area.timezone }),
      }) : ""].join(" ");
    }
    if (proposal.status === "relax") return t(`relax_${proposal.cause}`);
    const { main, reasons } = proposal;
    const costs = reasons.filter(({ code }) => COSTS.includes(code));
    const extra = reasons.filter(({ code }) => !COSTS.includes(code) && !SHOWN_ELSEWHERE.includes(code));
    const why = [...costs, ...extra.slice(0, Math.max(0, 2 - costs.length))]
      .map(({ code, amount, total }) => t(total ? `r_${code}_total` : `r_${code}`, { n: amount })).join(this.lang === "zh" ? "，" : ", ");
    const place = main.plates.length > 1 ? this.named(main.shop.name) : t("dish_at", { shop: this.named(main.shop.name), dish: this.named(main.item.name) });
    const end = this.lang === "zh" ? "。" : ".";
    return [t(`how_${how}`, { place }), why && `${why[0].toUpperCase()}${why.slice(1)}${end}`].filter(Boolean).join(this.lang === "zh" ? "" : " ");
  }

  card(option, names, action = null) {
    const { t } = this;
    const { shop, plates } = option;
    const report = `${ISSUES}?title=${encodeURIComponent(`Data: ${shop.name.en} (${shop.id})`)}`;
    return h("article", { class: "card" },
      h("h3", {}, this.named(shop.name)),
      h("ul", { class: "plates" }, plates.map((plate) => h("li", {}, `${plates.length > 1 ? `${this.who(plate.personId, names)}${this.colon}` : ""}${this.named(plate.item.name)} · ${this.price(plate.item.price)}`))),
      h("p", {}, [this.walk(option.minutes), t(option.open ? "open_now" : "hours_unknown")].join(" · ")),
      option.needsCheck ? h("p", { class: "warning" }, t("ask_shop")) : null,
      h("p", { class: "source" }, t("source", { kind: t(`source_${shop.source.kind}`), date: shop.source.date }),
        shop.stale ? ` · ${t("stale")}` : "", " · ", h("a", { href: report, target: "_blank", rel: "noopener" }, t("report")),
        shop.site ? [" · ", h("a", { href: shop.site, target: "_blank", rel: "noopener" }, t("shop_site"))] : ""),
      action);
  }

  slip(slip, names) {
    const { t } = this;
    return h("article", { class: "card" },
      h("h3", {}, t("slip")),
      h("p", {}, h("strong", {}, this.named(slip.shop)), ` · ${this.walk(slip.minutes)}`),
      h("ul", { class: "plates" }, slip.lines.map((line) => h("li", {},
        `${slip.lines.length > 1 ? `${this.who(line.personId, names)}${this.colon}` : ""}${this.named(line.item)} · ${this.price(line.price)}`))),
      slip.price === null ? null : h("p", {}, t("slip_total", { n: slip.price })),
      h("ul", { class: "notes" }, slip.notes.map((note) => h("li", {}, t(`n_${note}`)))),
      slip.mapUrl && h("a", { href: slip.mapUrl, target: "_blank", rel: "noopener" }, t("slip_map")));
  }

  wish({ code, value, kind }) {
    const { t } = this;
    const shown = code === "want_kind" ? t(`k_${value}`) : code === "want_tag" ? t(`t_${value}`) : code === "relax" ? t(`need_${value}`) : "";
    return t(`u_${code}`, { value: shown, kind: kind ? t(`k_${kind}`) : "" });
  }

  people() {
    const { t } = this;
    const { statedPeople, away } = this.state;
    return [
      ...statedPeople.map((person) => this.personForm(person)),
      away.length ? h("details", { class: "card" }, h("summary", { "data-key": "away" }, t("away")),
        h("ul", { class: "relax" }, away.map((person) => h("li", {}, `${this.personLine(person)} `,
          h("button", { class: "quiet", onclick: () => this.run(() => this.page.returnPerson(person.id)) }, t("bring_back")), " ",
          h("button", { class: "quiet", onclick: () => this.run(() => this.page.forgetPerson(person.id)) }, t("forget")))))) : "",
    ];
  }

  updateSummaries() {
    for (const person of this.state.statedPeople) {
      const summary = $(`[data-key="${CSS.escape(`person-${person.id}`)}"]`);
      if (summary) summary.textContent = this.personLine(person);
    }
  }

  /** Every change counts at once: a ticked allergy must never wait for a button. */
  saveForm(form, id) {
    return this.run(() => {
      const person = this.page.getState().statedPeople.find((one) => one.id === id);
      if (!person) return { ok: true };
      const data = new FormData(form);
      const limit = (name) => (Number(data.get(name)) >= 1 ? { max: Number(data.get(name)), weight: 3 } : null);
      const extra = data.get("other_limits").split(/[,，、;；]/).map((word) => word.trim().slice(0, 40)).filter(Boolean);
      const wants = data.getAll("wants");
      const next = {
        ...person,
        name: id === "you" ? "" : data.get("name").trim().slice(0, 40) || person.name,
        hard: { diet: data.getAll("diet"), allergens: [...data.getAll("allergens"), ...extra] },
        soft: {
          budget: limit("max_price"), walk: limit("max_walk"),
          kinds: { ...person.soft.kinds, want: wants.filter((key) => KINDS.includes(key)) },
          tags: { ...person.soft.tags, want: wants.filter((key) => key.startsWith("tag:")).map((key) => key.slice(4)) },
        },
      };
      this.keepForms = true; // the visitor is still in this form
      try {
        const result = this.page.updatePerson(next);
        if (result.ok && id === "you" && next.hard.diet.length + next.hard.allergens.length) this.page.markAsked();
        return result;
      } finally {
        this.keepForms = false;
      }
    });
  }

  personForm(person) {
    const { t } = this;
    const { hard, soft, id } = person;
    const checks = (group, keys, prefix, chosen) => h("fieldset", {}, h("legend", {}, t(group)),
      keys.map((key) => h("label", { class: "check" }, h("input", { type: "checkbox", name: group, value: key, checked: chosen.includes(key) }), t(`${prefix}_${key}`))));
    const field = (name, attributes) => h("label", {}, t(name), h("input", { name, ...attributes }));
    const others = [...hard.diet.filter((key) => !DIETS.includes(key)), ...hard.allergens.filter((key) => !ALLERGENS.includes(key))];
    const wanted = [...soft.kinds.want, ...soft.tags.want.map((tag) => `tag:${tag}`)];
    const done = async (event) => {
      event.preventDefault();
      await this.run(() => {
        this.openPeople.delete(id);
        this.drawnPeople = null; // draw the form again, with words turned into ticks
        if (id === "you") this.page.markAsked();
        return null;
      });
      $(`[data-key="${CSS.escape(`person-${id}`)}"]`)?.focus();
    };
    return h("details", { class: "card", open: this.openPeople.has(id), ontoggle: (event) => {
      if (!event.target.isConnected) return;
      if (event.target.open) this.openPeople.add(id);
      else this.openPeople.delete(id);
    } },
      h("summary", { "data-key": `person-${id}` }, this.personLine(person)),
      h("form", { onsubmit: done, onchange: (event) => this.saveForm(event.currentTarget, id) },
        id === "you" ? null : field("name", { value: person.name, maxlength: 40, autocomplete: "off" }),
        checks("diet", DIETS, "d", hard.diet),
        checks("allergens", ALLERGENS, "a", hard.allergens),
        field("other_limits", { value: others.join(", "), maxlength: 200, autocomplete: "off" }),
        field("max_price", { type: "number", min: 1, max: 100000, inputmode: "numeric", value: soft.budget?.max }),
        field("max_walk", { type: "number", min: 1, max: 120, inputmode: "numeric", value: soft.walk?.max }),
        h("fieldset", {}, h("legend", {}, t("wants")),
          [...KINDS.map((key) => [key, `k_${key}`]), ...TAGS.map((key) => [`tag:${key}`, `t_${key}`])].map(([value, label]) =>
            h("label", { class: "check" }, h("input", { type: "checkbox", name: "wants", value, checked: wanted.includes(value) }), t(label)))),
        h("p", { class: "source" }, t("saves_itself")),
        h("button", { class: "primary", type: "submit" }, t("done")),
        id === "you" ? null : h("button", { type: "button", onclick: () => this.run(() => this.page.removePerson(id)) }, t("remove"))));
  }

  limitWords({ diet, allergens }) {
    const { t } = this;
    const word = (prefix, keys, key) => (keys.includes(key) ? t(`${prefix}_${key}`) : key);
    return [...diet.map((key) => word("d", DIETS, key)), ...allergens.map((key) => t("no_food", { food: word("a", ALLERGENS, key).toLowerCase() }))];
  }

  personLine({ id, name, hard, soft }) {
    const { t } = this;
    const facts = [
      ...this.limitWords(hard),
      soft.budget ? `≤ ${t("price", { n: soft.budget.max })}` : null,
      soft.walk ? `≤ ${t("walk", { n: soft.walk.max })}` : null,
    ].filter(Boolean);
    return [id === "you" ? t("you") : name, facts.join(" · ")].filter(Boolean).join(" — ");
  }

  /** Paste a menu without AI: one dish per line, checked in a dialog before saving. */
  menuForm() {
    $("#menu-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.target;
      const data = new FormData(form);
      const draft = { shop_name: data.get("shop"), walk_minutes: data.get("walk"), items: parseMenu(data.get("menu")) };
      const { ok, shop, problems } = checkDraft(draft);
      $("#menu-problem").textContent = ok ? "" : `${this.t("menu_problem")} (${problems[0]})`;
      if (!ok) return;
      this.review(shop, () => {
        this.run(() => this.page.saveMenu(draft));
        form.reset();
        $("#menu-problem").textContent = this.t("menu_saved");
      });
    });
    $("#export").addEventListener("click", () => {
      const link = h("a", { href: URL.createObjectURL(new Blob([this.page.exportMenus()], { type: "application/json" })), download: "lunch-shops.json" });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
  }

  review(shop, save) {
    const { t } = this;
    const dialog = h("dialog", { class: "assistant-review", "aria-labelledby": "menu-review" },
      h("h2", { id: "menu-review", tabindex: "-1", autofocus: true }, t("menu_review", { shop: shop.name.zh })),
      h("p", {}, t("menu_review_note")),
      h("ul", {}, shop.items.map((item) => h("li", {}, `${item.name.zh} · ${item.price === null ? t("price_unknown") : t("price", { n: item.price })}`))),
      h("button", { class: "primary", onclick: () => {
        dialog.close();
        save();
      } }, t("save")),
      h("button", { onclick: () => dialog.close() }, t("cancel")));
    dialog.addEventListener("close", () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  }

  ownShops() {
    const { t, state } = this;
    $("#export").hidden = !state.ownShops.length;
    return state.ownShops.map((shop) => h("details", { class: "card", open: this.openShop === shop.id, ontoggle: (event) => {
      if (event.target.open) this.openShop = shop.id;
      else if (this.openShop === shop.id && event.target.isConnected) this.openShop = null;
    } },
      h("summary", { "data-key": `shop-${shop.id}` }, `${this.named(shop.name)} (${shop.items.length})`),
      h("p", { class: "source" }, t("confirm_note")),
      shop.items.map((item) => this.dishFacts(shop, item)),
      h("button", { "data-key": `remove-${shop.id}`, onclick: () => this.run(() => this.page.removeShop(shop.id)) }, t("remove_shop"))));
  }

  /** What the shop said about one dish: yes, no, or nothing yet. */
  dishFacts(shop, item) {
    const { t } = this;
    const answers = { yes: true, no: false, unknown: null };
    const fact = (group, key, label, words) => h("label", { class: "fact" }, label,
      h("select", { "data-key": `fact-${shop.id}-${item.id}-${key}`, onchange: (event) => {
        const value = answers[event.target.value];
        this.run(() => this.page.confirmDish(shop.id, item.id, { [group]: { [key]: value } }));
      } }, Object.keys(answers).reverse().map((answer) => h("option", { value: answer, selected: item[group][key] === answers[answer] }, t(words[answer])))));
    return h("fieldset", {}, h("legend", {}, `${this.named(item.name)} · ${item.price === null ? t("price_unknown") : t("price", { n: item.price })}`),
      DIETS.map((key) => fact("diet", key, t(`d_${key}`), { unknown: "f_unknown", yes: "f_fits", no: "f_not" })),
      ALLERGENS.map((key) => fact("allergens", key, t(`a_${key}`), { unknown: "f_unknown", yes: "f_contains", no: "f_free" })));
  }

  learned() {
    const { t, state } = this;
    const { today, lasting } = state.learned;
    const again = h("button", { "data-key": "start-over-menu", onclick: () => this.chat.startOver() }, t("start_over"));
    if (!today.length && !lasting.length && !state.eaten.length) return [h("p", {}, t("learned_empty"))];
    const row = (entry, note) => h("li", {},
      `${this.who(entry.personId, this.names())}${this.colon}${this.wish(entry)} `, h("small", {}, note), " ",
      h("button", { class: "quiet", "data-key": `forget-${entry.id}`, onclick: () => this.run(() => this.page.forget(entry.id)) }, t("forget")));
    return [h("ul", {}, today.map((entry) => row(entry, t("learned_today"))), lasting.map((entry) => row(entry, t("learned_lasting", { n: entry.days }))),
      state.eaten.toReversed().map((meal) => h("li", {}, `${t("ate", { date: meal.date, kind: t(`k_${meal.kind}`) })} `,
        h("button", { class: "quiet", "data-key": `forget-eaten:${meal.date}`, onclick: () => this.run(() => this.page.forget(`eaten:${meal.date}`)) }, t("forget"))))), today.length ? again : ""];
  }
}

export function mountView(chat) {
  const view = new View(chat);
  view.start();
  return view;
}

// Draws the page from App.page's state. All text goes in through textContent, so shop
// and menu text can never become markup.
import { firstLanguage, translator } from "./i18n.js";
import { checkDraft, parseMenu } from "./menu.js";
import { ALLERGENS, DIETS, KINDS, TAGS } from "./places.js";
import { newPerson } from "./store.js";

const REPLIES = ["too_expensive", "too_far", "ate_yesterday", "not_this"];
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
  constructor(page) {
    this.page = page;
    this.lang = firstLanguage(navigator.languages);
    this.understood = null;
    this.message = "";
  }

  t = (key, values) => translator(this.lang)(key, values);
  named = (name) => name[this.lang] || name.zh || name.en;
  who = (id, people) => (id === "you" ? this.t("you") : people.find((person) => person.id === id)?.name ?? id);

  walk = (minutes) => (minutes === null ? this.t("walk_unknown") : this.t("walk", { n: minutes }));

  get colon() {
    return this.lang === "zh" ? "：" : ": ";
  }

  start() {
    $("#language").addEventListener("click", () => {
      this.lang = this.lang === "zh" ? "en" : "zh";
      this.render();
    });
    $("#ask").addEventListener("click", () => this.run(async () => {
      this.understood = null;
      $("#result").textContent = this.t("thinking");
      await this.page.propose();
      $("#result").scrollIntoView({ block: "nearest" });
    }));
    this.menuForm();
    this.page.onChange(() => this.render());
    this.render();
  }

  /** Run a page method; show its reason when it refuses. */
  async run(work) {
    this.message = "";
    const result = await work();
    if (result?.ok === false) this.message = result.reason;
    this.render();
    return result;
  }

  render() {
    const focusKey = document.activeElement?.dataset?.key;
    this.state = this.page.getState();
    const { t } = this;
    document.documentElement.lang = this.lang === "zh" ? "zh-Hant" : "en";
    document.title = `${t("title")} · ${this.lang === "zh" ? "Lunch Buddy" : "午餐同行人"}`;
    for (const element of document.querySelectorAll("[data-t]")) element.textContent = t(element.dataset.t);
    $("#notice").replaceChildren(...this.notice());
    $("#result").replaceChildren(...this.result());
    $("#learned").replaceChildren(...this.learned());
    $("#own-shops").replaceChildren(...this.ownShops());
    // Keep a half-filled form: redraw people only when they or the language changed.
    const people = JSON.stringify([this.lang, this.state.statedPeople]);
    if (people !== this.drawnPeople) {
      this.drawnPeople = people;
      $("#people").replaceChildren(...this.people());
    }
    if (focusKey && document.activeElement === document.body) document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus();
  }

  notice() {
    const { t, state } = this;
    const area = this.named(state.area.name);
    const fictional = state.shops.some((shop) => shop.source.kind === "demo");
    const real = state.demoReason === null;
    const move = async () => {
      if (!real) $("#notice-status").textContent = t("locating");
      await this.run(() => this.page.setDemo(real));
    };
    return [
      h("div", { role: "status", id: "notice-status" }, real ? "" : t(`demo_${state.demoReason}`, { area }), fictional ? ` ${t("demo_shops")}` : ""),
      h("button", { class: "quiet", "data-key": "location", onclick: move }, t(real ? "use_demo" : "use_location")),
      state.saved ? null : h("p", {}, t("not_saved")),
    ].filter(Boolean);
  }

  result() {
    const { t, state } = this;
    const { proposal, slip } = state;
    const parts = [];
    if (this.message) parts.push(h("p", { class: "warning", role: "alert" }, this.message));
    if (!proposal) return parts;
    if (this.understood) parts.push(this.understoodLine());
    if (slip) return [...parts, this.slip(slip)];
    if (proposal.status === "closed") {
      parts.push(h("p", { class: "card" }, t("closed"), " ", proposal.next ? t("closed_next", {
        shop: this.named(proposal.next.shop),
        time: new Date(proposal.next.at).toLocaleString(this.lang === "zh" ? "zh-TW" : "en", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: state.area.timezone }),
      }) : ""));
    } else if (proposal.status === "relax") {
      parts.push(h("div", { class: "card" }, h("p", {}, t(`relax_${proposal.cause}`)),
        h("ul", {}, proposal.relax.slice(0, 3).map(({ personId, need, unlocks }) =>
          h("li", {}, t("relax_one", { who: this.who(personId, state.people), need: t(`need_${need}`), n: unlocks }))))));
    } else {
      parts.push(this.option(proposal.main, proposal.reasons), this.replies(), state.asked ? "" : this.firstQuestion());
      if (proposal.backups.length) parts.push(h("div", { class: "backups" }, proposal.backups.map((option) => this.option(option))));
    }
    return parts;
  }

  firstQuestion() {
    const { t } = this;
    return h("div", { class: "card question" }, h("p", {}, t("first_question")),
      h("button", { "data-key": "limits-yes", onclick: () => {
        this.page.markAsked();
        const form = $("#people details");
        form.open = true;
        form.querySelector("input[type=checkbox]").focus();
      } }, t("first_yes")),
      h("button", { "data-key": "limits-no", onclick: () => this.page.markAsked() }, t("first_no")));
  }

  understoodLine() {
    const { t } = this;
    const what = this.understood.map((entry) => this.wish(entry)).join(this.lang === "zh" ? "、" : ", ");
    return h("p", { class: "understood" }, t("understood", { what }), " ",
      h("button", { class: "quiet", "data-key": "undo", onclick: () => {
        this.understood = null;
        this.run(() => this.page.undoReply());
      } }, t("undo")));
  }

  wish({ code, value, kind }) {
    const { t } = this;
    const shown = code === "want_kind" ? t(`k_${value}`) : code === "want_tag" ? t(`t_${value}`) : "";
    return t(`u_${code}`, { value: shown, kind: kind ? t(`k_${kind}`) : "" });
  }

  option(option, reasons = null) {
    const { t, state } = this;
    const { shop, plates } = option;
    const why = (reasons ?? []).filter(({ code }) => !["ask_shop", "hours_unknown", "price_unknown"].includes(code));
    const price = ({ item }) => (item.price === null ? t("price_unknown") : t("price", { n: item.price }));
    const together = plates.length > 1;
    const report = `${ISSUES}?title=${encodeURIComponent(`Data: ${shop.name.en} (${shop.id})`)}`;
    return h("article", { class: reasons ? "card main" : "card" },
      h("p", { class: "label" }, t(reasons ? "main_label" : "backup_label")),
      h(reasons ? "h2" : "h3", {}, together ? this.named(shop.name) : this.named(option.item.name)),
      together ? h("ul", {}, plates.map((plate) => h("li", {}, `${this.who(plate.personId, state.people)}${this.colon}${this.named(plate.item.name)} · ${price(plate)}`)))
        : h("p", {}, `${this.named(shop.name)} · ${price(plates[0])}`),
      h("p", {}, [this.walk(option.minutes), t(option.open ? "open_now" : "hours_unknown")].join(" · ")),
      why.length ? h("p", { class: "why" }, why.slice(0, 2).map(({ code, amount }) => t(`r_${code}`, { n: amount })).join(this.lang === "zh" ? "，" : ", ")) : null,
      option.needsCheck ? h("p", { class: "warning" }, t("ask_shop")) : null,
      h("p", { class: "source" }, t("source", { kind: t(`source_${shop.source.kind}`), date: shop.source.date }),
        shop.stale ? ` · ${t("stale")}` : "", " · ", h("a", { href: report, target: "_blank", rel: "noopener" }, t("report"))),
      reasons ? null : h("button", { "data-key": `take-${option.id}`, onclick: () => this.take(option.id) }, t("choose_backup")));
  }

  replies() {
    const { t } = this;
    return h("div", { class: "replies" },
      h("button", { class: "primary", "data-key": "accept", onclick: () => this.take(this.page.getState().proposal.main.id) }, t("accept")),
      REPLIES.map((code) => h("button", { "data-key": code, onclick: () => this.run(async () => {
        const { kind } = this.page.getState().proposal.main.item;
        const result = await this.page.reply([{ personId: "you", code }]);
        if (result.ok) this.understood = result.understood.map((entry) => ({ ...entry, kind }));
        return result;
      }) }, t(`s_${code}`))));
  }

  take(id) {
    this.understood = null;
    this.run(() => this.page.accept(id));
    $("#slip-title")?.focus();
  }

  slip(slip) {
    const { t, state } = this;
    return h("article", { class: "card main" },
      h("h2", { id: "slip-title", tabindex: "-1" }, t("slip")),
      h("p", {}, h("strong", {}, this.named(slip.shop)), ` · ${this.walk(slip.minutes)}`),
      h("ul", {}, slip.lines.map((line) => h("li", {}, [
        slip.lines.length > 1 ? `${this.who(line.personId, state.people)}${this.colon}` : "", this.named(line.item), " ",
        line.price === null ? t("price_unknown") : t("price", { n: line.price }),
      ].join("")))),
      slip.price === null ? null : h("p", {}, t("slip_total", { n: slip.price })),
      h("ul", { class: "notes" }, slip.notes.map((note) => h("li", {}, t(`n_${note}`)))),
      slip.mapUrl && h("a", { href: slip.mapUrl, target: "_blank", rel: "noopener" }, t("slip_map")));
  }

  people() {
    const people = this.page.getState().statedPeople;
    return [
      ...people.map((person) => this.personForm(person, people)),
      h("button", { "data-key": "add-person", onclick: () => {
        const taken = new Set(people.map((person) => person.id));
        let number = 2;
        while (taken.has(`p${number}`)) number += 1;
        this.run(() => this.page.setPeople([...people, newPerson(`p${number}`, `${this.lang === "zh" ? "朋友" : "Friend"} ${number}`)]));
        $("#people details:last-of-type").open = true;
      } }, this.t("add_person")),
    ];
  }

  personForm(person, people) {
    const { t } = this;
    const { hard, soft } = person;
    const checks = (group, keys, prefix, chosen) => h("fieldset", {}, h("legend", {}, t(group)),
      keys.map((key) => h("label", { class: "check" }, h("input", { type: "checkbox", name: group, value: key, checked: chosen.includes(key) }), t(`${prefix}_${key}`))));
    const field = (name, attributes) => h("label", {}, t(name), h("input", { name, ...attributes }));
    const others = [...hard.diet.filter((key) => !DIETS.includes(key)), ...hard.allergens.filter((key) => !ALLERGENS.includes(key))];
    const save = (event) => {
      event.preventDefault();
      const data = new FormData(event.target);
      const limit = (name, before) => (Number(data.get(name)) > 0 ? { max: Number(data.get(name)), weight: before?.weight ?? 3 } : null);
      const extra = data.get("other_limits").split(/[,，、]/).map((word) => word.trim()).filter(Boolean);
      const wants = data.getAll("wants");
      const next = {
        ...person,
        name: person.id === "you" ? "" : data.get("name").trim().slice(0, 40) || person.name,
        hard: { diet: data.getAll("diet"), allergens: [...data.getAll("allergens"), ...extra] },
        soft: {
          budget: limit("max_price", soft.budget), walk: limit("max_walk", soft.walk),
          kinds: { ...soft.kinds, want: wants.filter((key) => KINDS.includes(key)) },
          tags: { ...soft.tags, want: wants.filter((key) => key.startsWith("tag:")).map((key) => key.slice(4)) },
        },
      };
      this.understood = null;
      this.run(async () => {
        const had = this.page.getState().proposal;
        const result = this.page.setPeople(people.map((other) => (other.id === person.id ? next : other)));
        if (!result.ok) return result;
        this.page.markAsked();
        return had ? this.page.propose() : result;
      });
    };
    const wanted = [...soft.kinds.want, ...soft.tags.want.map((tag) => `tag:${tag}`)];
    return h("details", { class: "card" },
      h("summary", { "data-key": `person-${person.id}` }, this.personLine(person)),
      h("form", { onsubmit: save },
        person.id === "you" ? null : field("name", { value: person.name, maxlength: 40, autocomplete: "off" }),
        checks("diet", DIETS, "d", hard.diet),
        checks("allergens", ALLERGENS, "a", hard.allergens),
        field("other_limits", { value: others.join(", "), maxlength: 200, autocomplete: "off" }),
        field("max_price", { type: "number", min: 1, max: 100000, inputmode: "numeric", value: soft.budget?.max }),
        field("max_walk", { type: "number", min: 1, max: 120, inputmode: "numeric", value: soft.walk?.max }),
        h("fieldset", {}, h("legend", {}, t("wants")),
          [...KINDS.map((key) => [key, `k_${key}`]), ...TAGS.map((key) => [`tag:${key}`, `t_${key}`])].map(([value, label]) =>
            h("label", { class: "check" }, h("input", { type: "checkbox", name: "wants", value, checked: wanted.includes(value) }), t(label)))),
        h("button", { class: "primary", type: "submit" }, t("save")),
        person.id === "you" ? null : h("button", { type: "button", onclick: () => this.run(() =>
          this.page.setPeople(people.filter((other) => other.id !== person.id))) }, t("remove"))));
  }

  personLine({ id, name, hard, soft }) {
    const { t } = this;
    const word = (prefix, keys) => (key) => (keys.includes(key) ? t(`${prefix}_${key}`) : key);
    const facts = [
      ...hard.diet.map(word("d", DIETS)),
      ...hard.allergens.map((key) => `${t("allergens")}: ${word("a", ALLERGENS)(key)}`),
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

  dishFacts(shop, item) {
    const { t } = this;
    const change = (event) => {
      const boxes = [...event.target.closest("fieldset").querySelectorAll("input:checked")].map((box) => box.value);
      this.run(() => this.page.confirmDish(shop.id, item.id, { diet: boxes.filter((key) => DIETS.includes(key)), freeOf: boxes.filter((key) => ALLERGENS.includes(key)) }));
    };
    const box = (key, label, checked) => h("label", { class: "check" },
      h("input", { type: "checkbox", value: key, checked, "data-key": `fact-${shop.id}-${item.id}-${key}`, onchange: change }), label);
    return h("fieldset", {}, h("legend", {}, `${this.named(item.name)} · ${item.price === null ? t("price_unknown") : t("price", { n: item.price })}`),
      DIETS.map((key) => box(key, t(`d_${key}`), item.diet[key] === true)),
      ALLERGENS.map((key) => box(key, t("free_of", { what: t(`a_${key}`) }), item.allergens[key] === false)));
  }

  learned() {
    const { t, state } = this;
    const { today, lasting } = state.learned;
    if (!today.length && !lasting.length) return [h("p", {}, t("learned_empty"))];
    const row = (entry, note) => h("li", {},
      `${this.who(entry.personId, state.people)}${this.colon}${this.wish(entry)} `, h("small", {}, note), " ",
      h("button", { class: "quiet", "data-key": `forget-${entry.id}`, onclick: () => {
        this.understood = null;
        this.run(() => this.page.forget(entry.id));
      } }, t("forget")));
    return [h("ul", {}, today.map((entry) => row(entry, t("learned_today"))), lasting.map((entry) => row(entry, t("learned_lasting", { n: entry.days }))))];
  }
}

export function mountView(page) {
  const view = new View(page);
  view.start();
  return view;
}

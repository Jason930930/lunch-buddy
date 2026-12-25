// Draws the page from App.page's state. All text goes in through textContent, so shop
// and menu text can never become markup.
import { firstLanguage, translator } from "./i18n.js";
import { checkDraft, parseMenu } from "./menu.js";
import { ALLERGENS, DIETS, KINDS, TAGS } from "./places.js";

// Said every time: what the suggestion costs. The rest is only shown when there is room.
const COSTS = ["cheaper", "pricier", "closer", "farther", "over_budget", "over_walk", "same_as_yesterday"];
const SHOWN_ELSEWHERE = ["ask_shop", "hours_unknown", "price_unknown"];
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
    this.message = "";
    this.queue = Promise.resolve();
    this.waiting = 0; // how many actions have not finished yet
    this.openPeople = new Set();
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
      $("#result").textContent = this.t("thinking");
      await this.page.propose();
      $("#result").scrollIntoView({ block: "nearest" });
    }));
    // The second click of a double click must not answer the suggestion that just appeared.
    $("#result").addEventListener("click", (event) => {
      if (this.waiting || event.detail > 1) event.stopPropagation();
    }, true);
    this.menuForm();
    this.page.onChange(() => this.render());
    this.render();
  }

  /** Run page methods one after another, and show the reason when one refuses. */
  run(work) {
    this.waiting += 1;
    this.queue = this.queue.then(async () => {
      this.message = "";
      try {
        const result = await work();
        if (result?.ok === false) this.message = result.reason;
      } catch (error) {
        console.error(error);
        this.message = this.t("failed");
      }
      this.waiting -= 1;
      this.render();
      $("#result [role=alert]")?.scrollIntoView({ block: "nearest" });
    });
    return this.queue;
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
    const people = JSON.stringify([this.lang, this.state.statedPeople, this.state.away]);
    if (people !== this.drawnPeople) {
      this.drawnPeople = people;
      if (this.keepForms) this.updateSummaries();
      else $("#people").replaceChildren(...this.people());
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
    if (state.understood) parts.push(this.understoodLine());
    if (slip) return [...parts, this.slip(slip)];
    if (proposal.status === "closed") {
      parts.push(h("p", { class: "card" }, t("closed"), " ", proposal.next ? t("closed_next", {
        shop: this.named(proposal.next.shop),
        time: new Date(proposal.next.at).toLocaleString(this.lang === "zh" ? "zh-TW" : "en", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: state.area.timezone }),
      }) : ""));
    } else if (proposal.status === "relax") {
      parts.push(h("div", { class: "card" }, h("p", {}, t(`relax_${proposal.cause}`)),
        h("ul", { class: "relax" }, proposal.relax.slice(0, 3).map(({ personId, need, unlocks }) => h("li", {},
          t("relax_one", { who: this.who(personId, state.people), need: t(`need_${need}`), n: unlocks }), " ",
          h("button", { "data-key": `relax-${personId}-${need}`, onclick: () => this.run(() => this.page.relax(personId, need)) }, t("relax_do")))))));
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
        const form = $("#people details");
        form.open = true;
        form.querySelector("input[type=checkbox]").focus();
      } }, t("first_yes")),
      h("button", { "data-key": "limits-no", onclick: () => this.page.markAsked() }, t("first_no")));
  }

  understoodLine() {
    const { t, state } = this;
    const what = state.understood.map((entry) => (state.people.length > 1 ? `${this.who(entry.personId, state.people)}${this.colon}` : "") + this.wish(entry)).join(this.lang === "zh" ? "、" : ", ");
    return h("p", { class: "understood" }, t("understood", { what }), " ",
      h("button", { class: "quiet", "data-key": "undo", onclick: () => this.run(() => this.page.undoReply()) }, t("undo")));
  }

  wish({ code, value, kind }) {
    const { t } = this;
    const shown = code === "want_kind" ? t(`k_${value}`) : code === "want_tag" ? t(`t_${value}`) : code === "relax" ? t(`need_${value}`) : "";
    return t(`u_${code}`, { value: shown, kind: kind ? t(`k_${kind}`) : "" });
  }

  option(option, reasons = null) {
    const { t, state } = this;
    const { shop, plates } = option;
    const costs = (reasons ?? []).filter(({ code }) => COSTS.includes(code));
    const extra = (reasons ?? []).filter(({ code }) => !COSTS.includes(code) && !SHOWN_ELSEWHERE.includes(code));
    const why = [...costs, ...extra.slice(0, Math.max(0, 2 - costs.length))];
    const price = ({ item }) => (item.price === null ? t("price_unknown") : t("price", { n: item.price }));
    const together = plates.length > 1;
    const report = `${ISSUES}?title=${encodeURIComponent(`Data: ${shop.name.en} (${shop.id})`)}`;
    return h("article", { class: reasons ? "card main" : "card" },
      h("p", { class: "label" }, t(reasons ? "main_label" : "backup_label")),
      h(reasons ? "h2" : "h3", {}, together ? this.named(shop.name) : this.named(option.item.name)),
      together ? h("ul", {}, plates.map((plate) => h("li", {}, `${this.who(plate.personId, state.people)}${this.colon}${this.named(plate.item.name)} · ${price(plate)}`)))
        : h("p", {}, `${this.named(shop.name)} · ${price(plates[0])}`),
      h("p", {}, [this.walk(option.minutes), t(option.open ? "open_now" : "hours_unknown")].join(" · ")),
      why.length ? h("p", { class: "why" }, why.map(({ code, amount, total }) => t(total ? `r_${code}_total` : `r_${code}`, { n: amount })).join(this.lang === "zh" ? "，" : ", ")) : null,
      option.needsCheck ? h("p", { class: "warning" }, t("ask_shop")) : null,
      h("p", { class: "source" }, t("source", { kind: t(`source_${shop.source.kind}`), date: shop.source.date }),
        shop.stale ? ` · ${t("stale")}` : "", " · ", h("a", { href: report, target: "_blank", rel: "noopener" }, t("report"))),
      reasons ? null : h("button", { "data-key": `take-${option.id}`, onclick: () => this.take(option.id) }, t("choose_backup")));
  }

  replies() {
    const { t } = this;
    return h("div", { class: "replies" },
      h("button", { class: "primary", "data-key": "accept", onclick: () => this.take(this.page.getState().proposal.main.id) }, t("accept")),
      REPLIES.map((code) => h("button", { "data-key": code, onclick: () => this.run(() => this.page.reply([{ personId: "you", code }])) }, t(`s_${code}`))));
  }

  async take(id) {
    await this.run(() => this.page.accept(id));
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
    const { t } = this;
    const { statedPeople, away } = this.page.getState();
    return [
      ...statedPeople.map((person) => this.personForm(person)),
      h("button", { "data-key": "add-person", onclick: () => this.changePeople(() => {
        const result = this.page.addPerson(`${this.lang === "zh" ? "朋友" : "Friend"} ${this.page.getState().statedPeople.length + 1}`);
        if (result.ok) {
          this.openPeople.add(result.person.id);
          this.drawnPeople = null;
        }
        return result;
      }) }, t("add_person")),
      away.length ? h("details", { class: "card" }, h("summary", { "data-key": "away" }, t("away")),
        h("ul", { class: "relax" }, away.map((person) => h("li", {}, `${this.personLine(person)} `,
          h("button", { class: "quiet", onclick: () => this.changePeople(() => this.page.returnPerson(person.id)) }, t("bring_back")), " ",
          h("button", { class: "quiet", onclick: () => this.run(() => this.page.forgetPerson(person.id)) }, t("forget")))))) : "",
    ];
  }

  /** Change who is eating, or a limit, and work out the suggestion on screen again. */
  changePeople(change) {
    return this.run(async () => {
      const shown = this.page.getState().proposal;
      const result = await change();
      return result.ok && shown ? this.page.propose() : result;
    });
  }

  updateSummaries() {
    for (const person of this.state.statedPeople) {
      const summary = $(`[data-key="${CSS.escape(`person-${person.id}`)}"]`);
      if (summary) summary.textContent = this.personLine(person);
    }
  }

  /** Every change counts at once: a ticked allergy must never wait for a button. */
  saveForm(form, id) {
    return this.changePeople(() => {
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
        id === "you" ? null : h("button", { type: "button", onclick: () => this.changePeople(() => this.page.removePerson(id)) }, t("remove"))));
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
    if (!today.length && !lasting.length && !state.eaten.length) return [h("p", {}, t("learned_empty"))];
    const row = (entry, note) => h("li", {},
      `${this.who(entry.personId, state.people)}${this.colon}${this.wish(entry)} `, h("small", {}, note), " ",
      h("button", { class: "quiet", "data-key": `forget-${entry.id}`, onclick: () => this.run(() => this.page.forget(entry.id)) }, t("forget")));
    return [h("ul", {}, today.map((entry) => row(entry, t("learned_today"))), lasting.map((entry) => row(entry, t("learned_lasting", { n: entry.days }))),
      state.eaten.toReversed().map((meal) => h("li", {}, `${t("ate", { date: meal.date, kind: t(`k_${meal.kind}`) })} `,
        h("button", { class: "quiet", "data-key": `forget-eaten:${meal.date}`, onclick: () => this.run(() => this.page.forget(`eaten:${meal.date}`)) }, t("forget")))))];
  }
}

export function mountView(page) {
  const view = new View(page);
  view.start();
  return view;
}

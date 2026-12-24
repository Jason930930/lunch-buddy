// The one entry point between the lunch engine and everything that uses it: the page's
// own buttons and the agents call the same methods, so both follow the same rules.

/** One visitor's lunch session: the shops, the people eating and the current proposal. */
class Page {
  constructor({ shops, storage, area = null }) {
    this.shops = shops;
    this.storage = storage;
    this.area = area;
    this.people = [];
    this.proposal = null;
  }

  /** A fresh, plain-data copy of what the page knows. */
  getState() {
    return structuredClone({
      area: this.area,
      demo: this.shops.some((shop) => shop.source.kind === "demo"),
      shops: this.shops.map((shop) => ({ id: shop.id, name: shop.name, openNow: null })),
      people: this.people,
      proposal: this.proposal,
    });
  }
}

export class App {
  static page = null;

  static async create(options) {
    return new Page(options);
  }
}

// Node tests import this file too, so touch the page only in a browser.
if (typeof document !== "undefined") {
  const area = await (await fetch(new URL("./data/area.json", import.meta.url))).json();
  const { shops, ...areaInfo } = area;
  App.page = await App.create({ shops, area: areaInfo, storage: new Map() });
  const list = document.querySelector("#shop-list");
  for (const shop of App.page.getState().shops) {
    const row = document.createElement("li");
    row.textContent = `${shop.name.zh} · ${shop.name.en}`;
    list.append(row);
  }
}

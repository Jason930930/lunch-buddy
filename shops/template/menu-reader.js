// The one read this shop shares: what is on today's menu and what is left.

export function todayMenu({ name, demo, date, hours, items }) {
  return {
    shop: name, demo, date, hours,
    items: items.map(({ name: dish, price, left, diet, allergens }) => ({
      name: dish, price, left, soldOut: left === null ? null : left === 0, diet, allergens,
    })),
  };
}

export const ACTION = {
  name: "get_today_menu",
  description: "Read this shop's menu: dishes, prices in NT$, how many are left (null = unknown), diet and allergen facts (null = not confirmed), opening hours, the date the shop last updated it, and whether the shop is a fictional demo. Changes nothing.",
  effect: "read",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: async () => todayMenu(await (await fetch(new URL("./menu.json", import.meta.url), { cache: "no-store" })).json()),
};

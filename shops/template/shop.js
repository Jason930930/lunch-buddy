// Shows the menu on the shop's own page. Text goes in through textContent only.
import { ACTION } from "./menu-reader.js";

const menu = await ACTION.execute();
const add = (parent, tag, text) => {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
};
const both = ({ zh, en }) => (zh === en ? zh : `${zh} / ${en}`);
document.querySelector("#demo").hidden = !menu.demo;
document.querySelector("#hours").textContent = `${both(menu.hours)} · 更新 / Updated ${menu.date}`;
const rows = document.querySelector("#menu");
for (const item of menu.items) {
  const row = document.createElement("tr");
  add(row, "td", both(item.name));
  add(row, "td", item.price === null ? "?" : `NT$${item.price}`);
  add(row, "td", item.soldOut ? "賣完了 / Sold out" : item.left === null ? "請詢問 / Please ask" : `剩 ${item.left} / ${item.left} left`);
  rows.append(row);
}

// Writes data/nycu-shops.json (and visit-form/shops.js): the shops to visit around NYCU Guangfu campus, without dishes yet.
// Hours: the university's winter break timetable of 2026-12-21, valid 2026-12-28 to 2027-02-14.
//   https://ga.nycu.edu.tw/userfiles/gach/files/20261221155211113.pdf
// Positions, and hours off campus: OpenStreetMap contributors (ODbL). Walks: OpenStreetMap foot routes.
import { writeFileSync } from "node:fs";

const FROM = { zh: "學生活動中心", en: "Student Activity Center", lat: 24.7865, lon: 120.99977 };
const PLACES = {
  r1: { stop: 7, zh: "女二舍", lat: 24.78457, lon: 120.9997, walk: 4 },
  first: { stop: 1, zh: "第一餐廳", lat: 24.78643, lon: 120.99957, walk: 1 },
  waffle: { stop: 4, zh: "資訊技術服務中心戶外餐亭", lat: 24.78762, lon: 120.99754, walk: 5 },
  second1: { stop: 3, zh: "二餐 1 樓", lat: 24.78915, lon: 120.99728, walk: 7 },
  second2: { stop: 3, zh: "二餐 2 樓", lat: 24.78915, lon: 120.99728, walk: 7 },
  second3: { stop: 3, zh: "二餐 3 樓", lat: 24.78915, lon: 120.99728, walk: 7 },
  south: { stop: 5, zh: "綜合一館南區戶外餐亭", lat: 24.78426, lon: 120.99725, walk: 7 },
  r3: { stop: 6, zh: "研三舍", lat: 24.78384, lon: 120.99695, walk: 7 },
  gate: { stop: 2, zh: "北大門外（大學路）" },
};
const MF = [1, 2, 3, 4, 5];
const h = (days, ...ranges) => ranges.map((range) => ({ days, open: range.slice(0, 5), close: range.slice(6) }));
const day = (date, after) => ({ from: date, to: date, ...(after && { after }) });
const campus = (id, place, zh, en, sells, hours, closed = []) => ({ id, place, zh, en, sells, hours, closed });
const LUNCH_DINNER = ["11:00-13:30", "16:30-19:30"];

const LIST = [
  campus("ahua-braised", "r1", "A華加湯滷味", "A-Hua Braised Snacks in Broth", "滷味", h([...MF, 6, 7], "11:00-20:00")),
  campus("chicken-rice", "r1", "好呷雞米飯料理", "Hao Jia Chicken & Rice", "快餐、炒飯", h([...MF, 7], ...LUNCH_DINNER)),
  campus("bisiduo", "r1", "比司多早午餐", "Bisiduo Brunch", "早午餐", h([...MF, 6], "06:00-14:00")),
  campus("ramen-way", "r1", "極麵道", "Ji Mian Dao Noodles", "麵食、丼飯", h([...MF, 7], ...LUNCH_DINNER)),
  campus("quanmei-buffet", "r1", "全美自助餐", "Quanmei Buffet", "自助餐", h(MF, ...LUNCH_DINNER)),
  campus("jintai-roast", "r1", "金泰燒臘", "Jintai Roast Meats", "燒臘、快餐", h([...MF, 7], ...LUNCH_DINNER),
    ["2027-01-03", "2027-01-17", "2027-01-31", "2027-02-07"].map((date) => day(date))),
  campus("thai-chopsticks", "r1", "泰筷", "Thai Kuai", "泰式料理（和開心茶事同一攤）", h(MF, "11:00-14:00", "16:30-18:30")),
  campus("lala-kitchen", "first", "LALA Kitchen", "LALA Kitchen", "早午餐、特餐、飲品", h([2, 3, 4, 5, 6], "11:30-21:00")),
  campus("cabin-waffle", "waffle", "小木屋鬆餅", "Cabin Waffles", "鬆餅、飲品", h([...MF, 6, 7], "10:00-18:00")),
  campus("laya-burger", "second1", "拉亞漢堡", "Laya Burger", "早午餐", [...h(MF, "06:00-13:00"), ...h([6], "07:00-13:00")]),
  campus("direct-fire-box", "second1", "直火盒子低卡餐盒", "Zhihuo Low-Calorie Boxes", "健康餐盒", [...h(MF, ...LUNCH_DINNER), ...h([7], "16:30-19:30")]),
  campus("taizu-squid", "second1", "太祖魷魚羹", "Taizu Squid Soup", "臺灣小吃", h([1, 2, 3, 4, 6, 7], "10:30-14:00", "16:30-20:00")),
  campus("fujimuraya", "second1", "藤村屋滷味", "Fujimuraya Braised Snacks", "滷味", h([...MF, 6], "11:00-19:30")),
  campus("grandma-rice", "second1", "阿嬤的飯桶", "Grandma's Rice Bucket", "中式快餐", h(MF, "10:30-13:30", "16:30-19:30"), [day("2027-01-08"), day("2027-01-15")]),
  campus("heshixuan-don", "second2", "和食軒丼飯", "Heshixuan Rice Bowls", "日式丼飯", h([...MF, 7], "11:30-13:30", "17:00-19:00"),
    [day("2027-01-10", "14:00"), day("2027-01-22"), day("2027-01-24", "14:00"), day("2027-01-29")]),
  campus("suyiyuan", "second2", "素怡園", "Suyiyuan Vegetarian", "素食", [...h(MF, "11:00-13:30", "16:30-19:00"), ...h([6], "11:00-13:30")],
    [{ from: "2027-01-25", to: "2027-02-14" }]),
  campus("mingsong-noodles", "second2", "茗松快餐、麵食部", "Mingsong Meals & Noodles", "快餐、麵食", h(MF, "11:00-13:30", "16:30-19:00")),
  campus("congee-day", "second2", "粥饈餓日", "Zhouxiu Congee", "各式粥品", h(MF, "11:00-13:30", "16:30-19:00")),
  campus("here-space", "second3", "HERE SPACE", "HERE SPACE", "咖啡、飲品、輕食", h(MF, "12:00-17:00")),
  campus("cream-kitchen", "south", "奶油廚房", "Cream Kitchen", "飲料、甜食、輕食", h(MF, "08:30-15:30")),
  campus("yayanshe", "r3", "鴨研舍", "Yayanshe Duck", "台灣小吃", h([...MF, 7], "11:00-13:30", "17:30-19:30")),
  campus("lee-kee", "r3", "李記小館", "Lee's Diner", "燒臘快餐", h([...MF, 6], "11:00-13:30", "17:30-19:30")),
  campus("yuntaige", "r3", "蕓泰閣東南亞料理", "Yuntaige Southeast Asian", "東南亞料理", h([...MF, 7], "11:00-13:30", "17:30-19:30")),
  campus("yizao-brunch", "r3", "義早早午餐", "Yizao Brunch", "西式早午餐", h(MF, "07:00-14:00")),
  { ...campus("tab-tea", "gate", "TAB", "TAB Tea and Beverages", "飲料、麵食", [...h(MF, "10:00-23:30"), ...h([6], "11:00-23:00"), ...h([7], "11:00-23:30")]), lat: 24.78964, lon: 121.00006, walk: 6, osm: "2026-03-17" },
  { ...campus("manjue", "gate", "漫爵紐約輕食", "Manjue New York Deli", "義式、輕食", null), lat: 24.78977, lon: 121.0011, walk: 7, osm: "2026-02-06" },
  { ...campus("burger-bang", "gate", "漢堡邦", "Burger Bang", "漢堡", null), lat: 24.78957, lon: 120.99929, walk: 7, osm: "2026-07-22" },
  { ...campus("lab227", "gate", "貳貳柒lab227", "lab227", "餐廳（地圖沒寫賣什麼）", null), lat: 24.78993, lon: 120.99874, walk: 8, osm: "2026-03-17" },
];

const shops = LIST.map(({ place, zh, en, sells, osm, closed, ...shop }) => {
  const { stop, zh: where, ...spot } = PLACES[place];
  return {
    id: shop.id, name: { zh, en }, stop, where, sells, ...spot, ...shop,
    ...(closed.length && { closed }), ...(!osm && { hoursUntil: "2027-02-14" }),
    items: [], source: { kind: "osm", date: osm ?? "2026-12-21" }, official: !osm,
  };
});
shops.sort((a, b) => a.stop - b.stop);
const area = { id: "nycu-guangfu", name: { zh: "陽明交大光復校區", en: "NYCU Guangfu Campus" }, lat: FROM.lat, lon: FROM.lon, timezone: "Asia/Taipei", from: FROM, shops };
writeFileSync(new URL("../data/nycu-shops.json", import.meta.url), `${JSON.stringify(area, null, 1)}\n`);
writeFileSync(new URL("../visit-form/shops.js", import.meta.url), `window.SHOPS = ${JSON.stringify(shops.map(({ items, source, lat, lon, ...shop }) => shop))};\n`);
console.log(`${shops.length} shops, ${shops.filter((shop) => shop.official).length} from the university's timetable`);

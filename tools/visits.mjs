// Turns the answers of the visit form into shop data. Usage:
//   node tools/visits.mjs <visits.json> [area.json]
// visits.json is {shopId: visit}, or the database rows {id, data} of the form, one per line.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { ALLERGENS, DIETS, validateShops } from "../site/js/places.js";

const known = (value) => (value === true || value === false ? value : null);
const facts = (keys, given) => Object.fromEntries(keys.map((key) => [key, known(given?.[key])]));
const price = (value) => (Number(value) > 0 ? Number(value) : null);

export function toArea({ shops, from, ...area }, visits, english) {
  const notes = [];
  const done = [];
  for (const { stop, where, sells, walk, official, ...shop } of shops) {
    const visit = visits[shop.id];
    const note = (text) => notes.push(`${shop.name.zh}: ${text}`);
    if (!visit) { note("not visited"); continue; }
    if (visit.gone) { note("gone"); continue; }
    const items = (visit.items ?? []).filter((item) => item.zh?.trim()).map((item) => {
      const zh = item.zh.trim();
      if (!english[zh]) note(`no English name for ${zh}`);
      return { id: item.key, name: { zh, en: english[zh] ?? "" }, price: price(item.price), kind: item.kind || "other", tags: item.tags ?? [],
        diet: facts(DIETS, item.diet), allergens: facts(ALLERGENS, item.allergens) };
    });
    if (!items.length) { note("no dishes yet"); continue; }
    const ready = { ...shop, items, source: { kind: visit.source ?? "visit", date: visit.date } };
    if (visit.hoursOk === false) {
      note(`check the hours (${visit.note ?? ""})`);
      ready.hours = null;
      delete ready.hoursUntil;
      delete ready.closed;
    }
    done.push(ready);
  }
  return { area: { ...area, shops: done }, notes };
}

function readVisits(file) {
  const text = readFileSync(file, "utf8").trim();
  try {
    const whole = JSON.parse(text);
    if (!Array.isArray(whole) && !("data" in whole)) return whole;
    return Object.fromEntries([whole].flat().map(({ id, data }) => [id, data]));
  } catch {
    return Object.fromEntries(text.split("\n").filter(Boolean).map((line) => JSON.parse(line)).filter((row) => row.data).map(({ id, data }) => [id, data]));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [visits, target = "site/data/area.json"] = process.argv.slice(2);
  const names = "data/nycu-english.json";
  const { area, notes } = toArea(JSON.parse(readFileSync("data/nycu-shops.json", "utf8")), readVisits(visits), existsSync(names) ? JSON.parse(readFileSync(names, "utf8")) : {});
  const problems = validateShops(area.shops);
  for (const line of [...notes, ...problems]) console.log(`- ${line}`);
  if (problems.length || !area.shops.length) {
    console.log("Nothing was written.");
    process.exitCode = 1;
  } else {
    writeFileSync(target, `${JSON.stringify(area, null, 1)}\n`);
    console.log(`${target}: ${area.shops.length} shops`);
  }
}

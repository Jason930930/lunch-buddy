// Turns every shops/<name>/menu.json into a complete agent site in dist/shops/<name>/.
// Usage: node tools/build_shops.mjs
import { execFile } from "node:child_process";
import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { ALLERGENS, DIETS } from "../site/js/places.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TEMPLATE = join(ROOT, "shops", "template");
const BUILD = join(ROOT, "vendor/agentic-web/skills/agentify-website/scripts/build_network.mjs");
const SITE = join(ROOT, "site");
const NAME = "lunch_shop";
const run = promisify(execFile);
const escapeHtml = (text) => text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

/** Problems in one shop's menu.json, one sentence each. */
export function checkMenu(menu) {
  const problems = [];
  const named = (name) => Boolean(name?.zh && name?.en);
  const known = (value) => value === true || value === false || value === null;
  if (!named(menu.name)) problems.push("name needs zh and en.");
  if (typeof menu.demo !== "boolean") problems.push("demo must be true or false.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(menu.date ?? "")) problems.push("date must look like 2026-12-25.");
  if (!named(menu.hours)) problems.push("hours needs zh and en.");
  if (!menu.items?.length) problems.push("items is empty.");
  for (const item of menu.items ?? []) {
    const about = (text) => problems.push(`${item.id ?? "a dish"}: ${text}`);
    if (!named(item.name)) about("name needs zh and en.");
    if (item.price !== null && !(Number.isFinite(item.price) && item.price >= 0)) about("price must be a number or null.");
    if (item.left !== null && !(Number.isInteger(item.left) && item.left >= 0)) about("left must be a whole number or null.");
    if (!DIETS.every((key) => known(item.diet?.[key]))) about("every diet value must be true, false or null.");
    if (!ALLERGENS.every((key) => known(item.allergens?.[key]))) about("every allergen value must be true, false or null.");
  }
  return problems;
}

async function manifestFor(menu) {
  const manifest = JSON.parse(await readFile(join(SITE, "agent-manifest.json"), "utf8"));
  const hocon = await readFile(join(TEMPLATE, `${NAME}.hocon`), "utf8");
  const text = JSON.stringify(manifest).replaceAll("lunch_companion_guide", `${NAME}_guide`).replaceAll("lunch_companion", NAME);
  const shop = JSON.parse(text);
  shop.brand = menu.name.en;
  shop.allowed_peers = [];
  shop.peer_policy.note = "Local agents and page-local actions only.";
  shop.actions.agentTools = ["get_today_menu"];
  Object.assign(shop.networks[0], {
    description: /"description": "([^"]+)"/.exec(hocon)[1],
    tags: ["agentified-website", "lunch", ...(menu.demo ? ["demo"] : [])],
    sample_queries: JSON.parse(/"sample_queries": (\[[^\]]+\])/.exec(hocon)[1]),
  });
  return JSON.stringify(shop, null, 2);
}

export async function buildShop(menu, out) {
  const problems = checkMenu(menu);
  if (problems.length) throw new Error(`menu.json: ${problems.join(" ")}`);
  await mkdir(join(out, "bridge"), { recursive: true });
  await cp(TEMPLATE, out, { recursive: true });
  await cp(join(SITE, "runtime"), join(out, "runtime"), { recursive: true });
  await cp(join(SITE, "styles.css"), join(out, "styles.css"));

  // The assistant section and its script come from the main site, without its own parts.
  const page = await readFile(join(SITE, "index.html"), "utf8");
  const section = page.slice(page.indexOf('<section id="assistant"'), page.indexOf("</section>", page.indexOf('<section id="assistant"')) + 11)
    .replace(/ data-t="assistant">[^<]*/, ">問這家店 / Ask this shop").replace(/ data-t="assistant_intro">[^<]*/, ">例如「今天還有什麼？」 / Such as “What is left today?”")
    .replace(/ data-t="assistant_note">[^<]*/, ">你的 key 只傳給你選的 AI 供應商。 / Your key goes only to the AI provider you choose.");
  const name = escapeHtml(menu.name.zh === menu.name.en ? menu.name.zh : `${menu.name.zh} / ${menu.name.en}`);
  const html = await readFile(join(TEMPLATE, "index.html"), "utf8");
  await writeFile(join(out, "index.html"), html.replaceAll("{{name}}", () => name).replace("{{assistant}}", () => section));

  const script = await readFile(join(SITE, "site.js"), "utf8");
  await writeFile(join(out, "site.js"), script
    .replace(/import \{ App \}.*\nimport \{ checkDraft \}.*\n/, "")
    .replace(/static GREETING = .*;/, 'static GREETING = "今天想吃什麼？ / What would you like today?";')
    .replace(/static DIALOGS = \{[\s\S]*?\n  \};/, "static DIALOGS = {};")
    .replace(/    if \(action !== "save_menu"\)[\s\S]*?    return details;/, "    return {};"));

  await writeFile(join(out, "menu.json"), `${JSON.stringify(menu, null, 2)}\n`);
  await writeFile(join(out, "agent-manifest.json"), await manifestFor(menu));
  await writeFile(join(out, "links.json"), `${JSON.stringify({ version: 1, networks: { [NAME]: {} } })}\n`);
  const { stdout } = await run(process.execPath, [BUILD, join(out, `${NAME}.hocon`), "--manifest", join(out, "agent-manifest.json")]);
  return stdout;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = (await readdir(join(ROOT, "shops"), { withFileTypes: true })).filter((entry) => entry.isDirectory() && entry.name !== "template").map((entry) => entry.name);
  await Promise.all(names.map(async (name) => {
    const menu = JSON.parse(await readFile(join(ROOT, "shops", name, "menu.json"), "utf8"));
    await buildShop(menu, join(ROOT, "dist", "shops", name));
    console.log(`built dist/shops/${name}`);
  }));
}

// Usage: node tools/validate_data.mjs [file ...]. Checks shop data before it is published.
import { readFileSync } from "node:fs";
import { validateShops } from "../site/js/places.js";

const files = process.argv.length > 2 ? process.argv.slice(2) : ["site/data/area.json"];
for (const file of files) {
  const { shops } = JSON.parse(readFileSync(file, "utf8"));
  const problems = validateShops(shops);
  console.log(`${file}: ${shops.length} shops, ${problems.length} problems`);
  for (const problem of problems) console.log(`  - ${problem}`);
  if (problems.length) process.exitCode = 1;
}

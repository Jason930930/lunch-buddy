import { readFileSync } from "node:fs";

export const AREA = JSON.parse(readFileSync(new URL("../site/data/area.json", import.meta.url), "utf8"));
export const DEMO_SHOPS = AREA.shops;

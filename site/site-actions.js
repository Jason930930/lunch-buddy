// Registers the page's operations with the agent runtime. The rules live in app.js.
import { App } from "./app.js";

export const ACTIONS = [
  {
    name: "get_lunch_state",
    description: "Read the shops on this page, whether they are demo data, the people eating and the current lunch proposal. Changes nothing. Call it before answering questions about the shops.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => App.page.getState(),
  },
];

export function registerActions(actions) {
  for (const action of ACTIONS) actions.register(action);
}

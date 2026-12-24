// What other agent sites may read from this one: only the public list of shops.
export function registerActions(actions) {
  actions.register({
    name: "get_lunch_state",
    description: "Read the lunch shops this site lists, with dishes, prices and whether they are demo data. Changes nothing.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => (await fetch(new URL("../data/area.json", import.meta.url))).json(),
  });
}

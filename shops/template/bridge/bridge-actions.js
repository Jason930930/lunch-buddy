// Any site may read the menu: it holds only what the shop's public page shows.
import { ACTION } from "../menu-reader.js";

export function registerActions(actions) {
  actions.register({ ...ACTION, availability: "bridge", callerOrigins: ["*"] });
}

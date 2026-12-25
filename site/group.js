// Connects the group chat to the agent runtime: typed messages go to the agents, and
// the runtime's own questions, such as contacting a partner site, appear in the chat.
import { App } from "./app.js";
import { parseAgentResponse } from "./runtime/cruse.js";
import { AssistantMount } from "./site.js";

const { chat } = App;
const { engine } = AssistantMount;

/** The runtime adds its questions to its own, hidden chat. Show them in this one. */
function showQuestions() {
  const cards = document.querySelectorAll("#ns-msgs .ns-consent, #ns-msgs .ns-linker");
  for (const card of cards) document.querySelector("#log").append(card);
  const scroll = document.querySelector("#scroll");
  if (cards.length) scroll.scrollTop = scroll.scrollHeight;
}

if (engine) {
  new MutationObserver(showQuestions).observe(document.querySelector("#ns-msgs"), { childList: true });

  AssistantMount.focusConsentCard = () => {
    showQuestions();
    const card = [...document.querySelectorAll("#log .ns-consent")].at(-1);
    const title = card?.querySelector(".ns-consent-title");
    if (!title) return;
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    if (document.querySelector("#message").value) return; // someone is typing
    title.tabIndex = -1; // Enter cannot answer a title, so a stray Enter answers nothing
    title.focus();
  };
  AssistantMount.keepFocusInChat = () => {
    if (document.activeElement === document.body || document.activeElement === null) document.querySelector("#message").focus();
  };

  chat.agent = {
    ready: () => !AssistantMount.needsKey(engine),
    reset: () => engine.resetHistory(),
    async ask(text) {
      let result = null;
      for await (const event of engine.streamTurn(text)) if (event.type === "turn.completed") result = event.result;
      if (!result) throw new Error("The AI gave no answer.");
      return parseAgentResponse(result.text).text || "…";
    },
  };
  chat.changed();
}

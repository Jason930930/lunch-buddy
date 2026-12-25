# Lunch Buddy 午餐同行人

A group chat for lunch on one phone: friends take turns, and the companion is one more member. Ask "What should I eat?" and get one clear suggestion. Say "too pricey" or "too far" and it adjusts. It works for one person or a group, where everyone gets a dish they can eat at the same shop.

像群組聊天一樣，大家共用一支手機輪流說話，AI 也是群組裡的一員。問它「吃什麼？」，它直接給你一個主張。回它「有點貴」「太遠了」，它就會調整。一個人或一群人都能用。

**Try it: https://jason930930.github.io/lunch-buddy/**

An entry for the Open Agentic Web Challenge. The agents run in the visitor's browser, on the visitor's own AI key. Without a key, the buttons and simple sentences such as "I'm vegan" still work.

## How it decides

- The AI understands what people say and phrases the answer. Ordinary, tested code filters, scores and supplies every reason (`site/js/`).
- Allergies and diets are never traded away. A known ingredient, or one named in the dish itself, rules the dish out. When a fact is not confirmed, it says to ask the shop.
- Each person scores each choice from 0 to 100. Anything someone scores below 50 is out; then the best average wins.
- A reply counts for today. The same wish on three different days becomes a lasting preference, which people can see and delete.

## Keys and privacy

- No key is in this repository or on the site. Each visitor uses their own, or signs in with Otari or OpenRouter from the menu.
- The key stays in the visitor's browser and goes only to the AI provider they chose. People, food limits and replies are stored in that browser too.
- With AI on, what the group types goes to that provider.

## Run it

Needs Node 22 or newer.

```
git clone https://github.com/cognizant-ai-labs/agentic-web vendor/agentic-web
npm run build
npm test
npm run serve    # http://localhost:8080
npm run check    # the challenge's own check, in a second terminal
```

## Parts

- `site/`: the website, with its agents in `lunch_companion.hocon`
- `shops/`: three fictional demo shops, and a template that gives any shop its own agent
- `docs/`: the plan and the conversation tests (Chinese)

## Asking a shop's own agent

Each shop in `shops/` can be a site with its own agent. After `node tools/link_shops.mjs <address of the shops>` and a build, the companion can ask a shop what is left today. The visitor sees the shop's name and the question on a card first, and nothing is sent unless they agree. The public site is not linked to the shops yet.

## Known limits

- The shops shown now are fictional demo data.
- It places no orders and takes no payment.
- One shared conversation: friends do not join from their own phones. The messages are gone after a reload; people, food limits and preferences stay.

`site/runtime/` is copied unchanged from [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache-2.0; see `site/runtime/LICENSE.txt`). Weather comes from [Open-Meteo](https://open-meteo.com/).

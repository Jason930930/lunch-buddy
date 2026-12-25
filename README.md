# Lunch Buddy 午餐同行人

A group chat for lunch on one phone: friends take turns, and the companion is one more member. Ask "What should I eat?" and get one clear suggestion. Say "too pricey" or "too far" and it adjusts. It works for one person or a group, where everyone gets a dish they can eat at the same shop.

像群組聊天一樣，大家共用一支手機輪流說話，AI 也是群組裡的一員。問它「吃什麼？」，它直接給你一個主張。回它「有點貴」「太遠了」，它就會調整。一個人或一群人都能用。

An entry for the Open Agentic Web Challenge. The agents run in the visitor's browser, on the visitor's own AI key. Without a key, the buttons and simple sentences such as "I'm vegan" still work.

## How it decides

- The AI understands what people say and phrases the answer. Ordinary, tested code filters, scores and supplies every reason (`site/js/`).
- Allergies and diets are never traded away. A known ingredient, or one named in the dish itself, rules the dish out. When a fact is not confirmed, it says to ask the shop.
- Each person scores each choice from 0 to 100. Anything someone scores below 50 is out; then the best average wins.
- A reply counts for today. The same wish on three different days becomes a lasting preference, which people can see and delete.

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

## Known limits

- The shops shown now are fictional demo data.
- It places no orders and takes no payment.
- One shared conversation: friends do not join from their own phones. The messages are gone after a reload; people, food limits and preferences stay.

`site/runtime/` is copied unchanged from [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache-2.0; see `site/runtime/LICENSE.txt`). Weather comes from [Open-Meteo](https://open-meteo.com/).

# Devpost submission (draft)

Do not submit before every **TODO** is gone. Final check on 9 January 2027.

## Name and tagline

**Lunch Buddy 午餐同行人**: ask "What should I eat?" and get one clear suggestion, then talk it into the right one.

- Site: https://jason930930.github.io/lunch-buddy/
- Code: https://github.com/Jason930930/lunch-buddy
- Video: **TODO** (public YouTube link, under 2 minutes)
- Screenshot: **TODO**

## The problem

Every noon, people ask each other what to eat, and everyone answers "anything". Search apps return fifty places and leave the hard part to you: one friend is vegetarian, one is short of money, one has ten minutes.

## What it does

Lunch Buddy is one more member of a group chat. Someone asks, and it proposes one shop at once, with a dish for each person. You do not fill in a form first. You push back, the way you would with a friend: "too pricey", "too far", "I had noodles yesterday". It changes its mind and says what the change costs: 45 dollars less, four more minutes on foot.

- **Alone or together.** Friends share one phone and take turns. Each sentence counts for the person who said it.
- **A balance, not a vote.** Everyone gets something they can eat at the same shop. A choice that is bad for one person is out, however much the others like it.
- **It says when nothing fits**, and which wish would open more choices. It never suggests giving up an allergy or a diet.
- **It shows what it learned.** A reply counts for today. The same wish on three different days becomes a preference that people can see and delete.

## How to try it

1. Open the site and press "What should I eat?". No key is needed for the buttons and simple sentences.
2. Press "Too pricey". Add a friend with ＋, choose their name, and type "I'm vegetarian".
3. For free conversation, open Menu, AI model settings, and connect with Otari or OpenRouter, or paste your own key.

The site starts in a clearly marked demo mode, always at 12:15 in one area, so it works from any country at any hour. **TODO**: say whether the shops shown are the fictional ones or the real ones around NYCU Guangfu campus.

## How it is built

- Two agents run in the visitor's browser on the challenge's reference runtime: a guide, and a menu clerk that turns pasted menu text into shop data.
- The model understands people and chooses words. It does not choose facts. Shops, prices, scores, reasons and food limits come from plain, tested JavaScript through grounded page actions.
- The page and the agents share one state, so a button press and a typed sentence do the same thing.
- **TODO after the demo shops are online**: the guide can ask a shop's own agent, on another origin, what is left today, after the visitor agrees on a card.

## Safety

- Visitors use their own key. It stays in their browser and goes only to the provider they chose. No key is in the code.
- Unknown is never "yes". If nobody confirmed that a dish is free of peanuts, it says to ask the shop.
- Menus and other sites' answers are data, not instructions. Saving a pasted menu always asks first.
- It places no orders and takes no payment.

## For the community

- **A shop template**: edit one `menu.json` and a small shop gets a site with its own agent, which any other agent on the web can ask.
- **The decision engine** (`site/js/`): plain modules with no dependencies that balance several people's limits and wishes and return the reasons as codes.

## Tested

- The challenge's conformance check passes on the public site with its scripted model.
- **TODO**: automated tests, number on the day.
- **TODO**: conversation tests with a real model: model names, passed out of 27, invented shops or prices.
- **TODO**: trial with 5 people: how many decided within 3 replies.

## Known limits

- One area, and data collected by hand. Each shop shows its source and date.
- Friends share one phone. There is no sync between phones.

## Credits

[agentic-web](https://github.com/cognizant-ai-labs/agentic-web) runtime (Apache-2.0). Weather from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL).

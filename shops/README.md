# Give a lunch shop its own agent

Each folder here is one shop. A shop needs a single file, `menu.json`.

1. Copy `rice/` to a new folder and edit its `menu.json`. Set `"demo": false` for a real shop.
2. Run `node tools/build_shops.mjs`. The finished site is in `dist/shops/<folder>/`.
3. Put that folder on any static host that sends `Access-Control-Allow-Origin: *`, such as GitHub Pages.

People can open the page and read the menu. Any agent on the web can ask the shop what it has today.

- `left`: how many are left. `0` shows as sold out. `null` means unknown.
- `diet` and `allergens`: `true` or `false` only when the shop has confirmed it. Otherwise `null`, and the agent tells people to ask the shop.
- `date`: the day you last updated the file. It is always shown.

`noodle/`, `rice/` and `corner/` are fictional shops, for the demo.

`template/` builds on [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache-2.0). Get it first: `git clone https://github.com/cognizant-ai-labs/agentic-web vendor/agentic-web`.

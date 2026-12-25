import test from "node:test";
import assert from "node:assert/strict";
import { understand } from "../site/js/phrases.js";

const CASES = {
  "吃什麼？": { action: "ask" }, "中午吃啥": { action: "ask" }, "What should I eat?": { action: "ask" },
  "有點遠耶": { action: "reply", code: "too_far" }, "太貴了": { action: "reply", code: "too_expensive" }, "有點貴": { action: "reply", code: "too_expensive" },
  "Too pricey": { action: "reply", code: "too_expensive" }, "昨天才吃過": { action: "reply", code: "ate_yesterday" },
  "我不想吃這個": { action: "reply", code: "not_this" }, "Not this": { action: "reply", code: "not_this" },
  "想吃麵": { action: "reply", code: "want_kind", value: "noodle" }, "我想喝湯": { action: "reply", code: "want_tag", value: "soup" }, "想吃辣的": { action: "reply", code: "want_tag", value: "spicy" },
  "好，就這個": { action: "accept" }, "OK": { action: "accept" }, "還有別的嗎？": { action: "others" },
  "我吃素喔": { action: "limits", words: ["素"] }, "我不吃牛肉和蝦": { action: "limits", words: ["牛肉", "蝦"] },
  "我對花生過敏": { action: "limits", words: ["花生"] }, "I'm allergic to peanuts and milk": { action: "limits", words: ["peanuts", "milk"] },
  "I'm vegan": { action: "limits", words: ["vegan"] }, "I don't eat pork": { action: "limits", words: ["pork"] },
};
for (const [text, expected] of Object.entries(CASES)) test(`"${text}" is understood without AI`, () => assert.deepEqual(understand(text), expected));

test("anything unclear is not guessed", () => {
  for (const text of ["", "小美也要來", "我不吃了", "不吃這家", "我不吃素", "不會太貴", "不貴啊", "你好", "老闆說太遠的那家好吃嗎", "我對花生不過敏", "I'm not vegan", "不好"]) assert.equal(understand(text), null, text);
});

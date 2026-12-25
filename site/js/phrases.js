// Understands a few everyday sentences without AI, so the chat answers visitors who
// have no key. It matches whole sentences only: anything else is null, never a guess.

const ENDING = "(?:了|的|喔|哦|耶|欸|啊|啦|吧|呢|嗎|囉)*";
const zh = (pattern) => new RegExp(`^(?:那|嗯|呃)?(?:我|我們|大家)?(?:覺得|也)?${pattern}${ENDING}$`);

const SENTENCES = [
  [zh("(?:今天|中午|午餐)*(?:要|想|該)?吃(?:什麼|甚麼|啥|哪家|哪裡|哪間)(?:好)?"), { action: "ask" }],
  [/^(?:so )?(?:what|where) (?:should|shall|can|do) (?:i|we) (?:eat|have|go)(?: for lunch| today)*$|^what(?:'s| is) for lunch$/, { action: "ask" }],
  [zh("(?:這個|這家)?(?:還是|真的|有點|有一點|太|好|也太)+貴"), { action: "reply", code: "too_expensive" }],
  [/^(?:it's |that's |it is |that is )?(?:a bit |a little |too |so )+(?:pricey|expensive)(?: for me)?$/, { action: "reply", code: "too_expensive" }],
  [zh("(?:這個|這家)?(?:還是|真的|有點|有一點|太|好|也太)+遠"), { action: "reply", code: "too_far" }],
  [/^(?:it's |that's |it is |that is )?(?:a bit |a little |too |so )+far(?: for me)?$/, { action: "reply", code: "too_far" }],
  [zh("昨天(?:才|剛|就|已經)*吃(?:過)?(?:這個)?"), { action: "reply", code: "ate_yesterday" }],
  [/^(?:i )?(?:just )?had (?:it|that|this) yesterday$/, { action: "reply", code: "ate_yesterday" }],
  [zh("(?:今天)?不(?:太)?想吃(?:這個|這家)?"), { action: "reply", code: "not_this" }],
  [zh("換(?:一個|一家|別的)"), { action: "reply", code: "not_this" }],
  [/^(?:i don't want (?:this|that|it)|not this(?: one)?|something else)$/, { action: "reply", code: "not_this" }],
  [/^(?:好|好啊|ok|okay|可以|行)?[, ]*就(?:吃|去)?(?:這個|這家)(?:吧|了|好了)*$/, { action: "accept" }],
  [/^(?:好|好啊|好喔|好的|好吧|ok|okay|可以|sounds good|i'll take it)$/, { action: "accept" }],
  [zh("(?:還)?有(?:沒有)?(?:別的|其他的?|其他選擇|別的選擇)"), { action: "others" }],
  [/^(?:anything else|(?:any )?other (?:options|choices|ideas))$/, { action: "others" }],
  [/^(?:復原|undo|剛才那句不算|剛剛那句不算)$/, { action: "undo" }],
];

const WISHES = [
  [/^(?:麵|noodles?)$/, "want_kind", "noodle"], [/^(?:飯|rice)$/, "want_kind", "rice"], [/^(?:餃子|水餃|dumplings?)$/, "want_kind", "dumpling"],
  [/^(?:麵包|bread)$/, "want_kind", "bread"], [/^(?:沙拉|輕食|salad)$/, "want_kind", "salad"], [/^(?:湯|有湯|soup)$/, "want_tag", "soup"],
  [/^(?:辣|spicy|something spicy)$/, "want_tag", "spicy"], [/^(?:清淡|something light)$/, "want_tag", "light"], [/^(?:熱|something (?:hot|warm))$/, "want_tag", "hot"],
];
const WISH = [zh("(?:今天)?(?:比較)?想要?(?:吃|喝)(?:一?點|些)?(.+?)"), /^i(?:'d like| want| feel like) (?:some )?(.+)$/];

const LIMITS = [
  zh("(?:是)?(?:只)?吃?(全素|純素|蛋奶素|奶素|蛋素|素|清真)(?:食|食者)?"),
  zh("(?:不|不能|不可以|不敢)吃(.+?)"),
  zh("對(.+?)過敏"),
  /^i(?:'m| am) (?:a )?(vegan|vegetarian)$/,
  /^i(?:'m| am) allergic to (.+)$/,
  /^i (?:can't|cannot|don't|do not) eat (.+)$/,
];
// "這家", "了" or "太多" after "不吃" is not a food, and "不吃素" is not a limit.
const NOT_A_FOOD = /^(?:這|那|它|他|她|了|太|很|多|早|午|晚|飯$|素|東西|this|that|it$|much|now|lunch)|(?:不|沒|沒有)$/;
const MAX_FOOD = 20;

/** What the sentence asks for: {action, code?, value?, words?}, or null when unclear. */
export function understand(text) {
  const plain = text.normalize("NFKC").replaceAll("’", "'").trim().toLowerCase().replace(/[\s?!。.~…]+$/u, "").trim();
  for (const [sentence, meaning] of SENTENCES) if (sentence.test(plain)) return { ...meaning };
  for (const sentence of WISH) {
    const wish = sentence.exec(plain)?.[1];
    const known = wish && WISHES.find(([words]) => words.test(wish));
    if (known) return { action: "reply", code: known[1], value: known[2] };
  }
  for (const [index, sentence] of LIMITS.entries()) {
    const found = sentence.exec(plain)?.[1];
    if (!found) continue;
    const words = found.split(/\s*(?:[、,，和跟]|以及|\band\b|\bor\b)\s*/).filter(Boolean);
    const sure = words.length && words.length <= 6 && words.every((word) => word.length <= MAX_FOOD && (index === 0 || !NOT_A_FOOD.test(word)));
    return sure ? { action: "limits", words } : null;
  }
  return null;
}

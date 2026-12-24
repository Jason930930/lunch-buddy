// What people cannot eat: turns everyday words into the limits the data knows, and
// reads ingredients that a dish's own name gives away. A name can only rule a dish
// out. It never makes one safe.

const NAMES = {
  peanut: /花生|peanut|groundnut/i,
  shellfish: /蝦|蟹|蛤|蚵|牡蠣|干貝|扇貝|花枝蝦|shellfish|shrimp|prawn|crab|clam|oyster|lobster|scallop|mussel/i,
  gluten: /麵|吐司|土司|漢堡|三明治|貝果|餃|餛飩|抄手|包子|小麥|麩質|wheat|gluten|bread|toast|burger|sandwich|bagel|ramen|udon|dumpling/i,
  dairy: /(?<![椰豆])奶(?!素)|起司|乳酪|芝士|拿鐵|(?<!coconut |soy |oat |almond )milk|cheese|latte|dairy|butter(?!nut)|yogurt|lactose/i,
  egg: /(?<!奶)蛋(?!奶素|素|白質)|\beggs?\b|omelet/i,
  soy: /豆腐|豆漿|豆干|豆皮|黃豆|大豆|味噌|\bsoy|\bsoya|tofu|miso/i,
};
const BEEF = /牛(?!奶|乳|油|蒡|軋|蛙|角)|\bbeef|\bsteak/i;
const PORK = /豬|排骨|叉燒|滷肉|魯肉|爌肉|控肉|焢肉|肉燥|貢丸|培根|火腿|香腸|臘肉|\bpork|\bbacon|\bham\b|\bsausage/i;
const MEAT = /肉(?!桂|豆蔻)|雞(?!蛋)|鴨|鵝|羊|魚|鮪|鮭|鱈|鰻|花枝|透抽|魷|章魚|海鮮|chicken|duck|goose|lamb|mutton|meat|fish|tuna|salmon|squid|seafood|turkey/i;
const MEATLESS = /素|蔬食|植物|未來肉|vegan|vegetarian|veggie|plant|impossible|beyond/i;

/** A confirmed yes or no, or null for anything the data does not say. */
export const fact = (facts, key) => (Object.hasOwn(facts, key) && typeof facts[key] === "boolean" ? facts[key] : null);

const nameOf = (item) => `${item.name.zh} ${item.name.en}`;

/** Whether the dish contains this: true, false, or null when nobody knows. */
export function contains(item, food) {
  const said = fact(item.allergens, food);
  if (said !== null) return said;
  const name = nameOf(item);
  if (Object.hasOwn(NAMES, food)) return NAMES[food].test(name) ? true : null;
  return name.toLowerCase().includes(food.trim().toLowerCase()) ? true : null;
}

/** Whether the dish fits this diet, looking at every fact that could rule it out. */
export function fits(item, diet) {
  const said = fact(item.diet, diet);
  const name = nameOf(item);
  // Once the shop has confirmed a diet, only confirmed ingredients can contradict it.
  const animal = !MEATLESS.test(name);
  const has = (key, words) => fact(item.diet, key) === false || (!said && fact(item.diet, key) === null && animal && words.test(name));
  const beef = has("noBeef", BEEF);
  const pork = has("noPork", PORK);
  const holds = (food) => (said ? fact(item.allergens, food) : contains(item, food)) === true;
  const flesh = beef || pork || holds("shellfish") || (!said && animal && MEAT.test(name));
  const ruledOut = {
    noBeef: beef,
    noPork: pork,
    halal: pork,
    vegetarian: flesh,
    vegan: flesh || holds("egg") || holds("dairy") || fact(item.diet, "vegetarian") === false,
  };
  return Object.hasOwn(ruledOut, diet) && ruledOut[diet] ? false : said;
}

// Whole words with an exact meaning here. [diets, allergens, keep the word as well?]
const WORDS = [
  [/^(全素|純素|吃全素|vegan|plant[- ]based)$/, ["vegan"], []],
  [/^(素|吃素|素食|素食者|蛋奶素|奶蛋素|vegetarian|veggie)$/, ["vegetarian"], []],
  [/^蛋素$/, ["vegetarian"], ["dairy"]],
  [/^奶素$/, ["vegetarian"], ["egg"]],
  [/^(牛|牛肉|beef)$/, ["noBeef"], []],
  [/^(豬|豬肉|pork)$/, ["noPork"], []],
  [/^(清真|halal|muslim|穆斯林|回教)$/, ["halal"], []],
  [/^(花生|peanuts?)$/, [], ["peanut"]],
  [/^(蝦|蝦子|蝦蟹|螃蟹|蟹|甲殼類|貝類|shellfish|shrimps?|prawns?|crabs?)$/, [], ["shellfish"]],
  [/^(麩質|小麥|麵粉|gluten|wheat|celiac|coeliac)$/, [], ["gluten"]],
  [/^(奶|牛奶|鮮奶|乳糖|乳製品|奶製品|milk|dairy|lactose)$/, [], ["dairy"]],
  [/^(蛋|雞蛋|蛋類|eggs?)$/, [], ["egg"]],
  [/^(大豆|黃豆|豆類|soy|soya|soybeans?)$/, [], ["soy"]],
  // Wider than the limit we know, so the word stays and the shop still has to be asked.
  [/^(海鮮|seafood)$/, [], ["shellfish"], true],
  [/^(堅果|nuts?)$/, [], ["peanut"], true],
];
const KEYS = { diet: ["vegan", "vegetarian", "noBeef", "noPork", "halal"], allergens: Object.keys(NAMES) };

const plain = (word) => word.normalize("NFKC").trim().toLowerCase()
  .replace(/^對|過敏$/g, "").replace(/^(我)?(不能吃|不吃|不可以吃|no )/, "")
  .replace(/[\s-]*(allergy|allergic|intolerance|intolerant|free)$/, "").trim();

/** Limits in the data's own words, wherever they were entered. Nothing is ever dropped. */
export function normalizeLimits({ diet, allergens }) {
  const found = { diet: [], allergens: [] };
  const read = (word, field) => {
    if (KEYS.diet.includes(word)) return found.diet.push(word);
    if (KEYS.allergens.includes(word)) return found.allergens.push(word);
    const known = WORDS.find(([words]) => words.test(plain(word)));
    if (known) {
      found.diet.push(...known[1]);
      found.allergens.push(...known[2]);
      if (!known[3]) return undefined;
    } else {
      // A longer phrase: add every limit it names, and keep the phrase itself.
      for (const [food, words] of Object.entries(NAMES)) if (words.test(word)) found.allergens.push(food);
      if (BEEF.test(word)) found.diet.push("noBeef");
      if (PORK.test(word)) found.diet.push("noPork");
      if (/全素|純素|vegan/i.test(word)) found.diet.push("vegan");
      else if (/素|vegetarian/i.test(word)) found.diet.push("vegetarian");
      if (/清真|halal/i.test(word)) found.diet.push("halal");
    }
    return found[field].push(word.trim());
  };
  for (const word of diet) read(word, "diet");
  for (const word of allergens) read(word, "allergens");
  return { diet: [...new Set(found.diet)], allergens: [...new Set(found.allergens)] };
}

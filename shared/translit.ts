// Script-aware name variants for sanctions screening.
//
// Suppliers appear in Kazakh importers' paperwork in three scripts: Latin (contract, invoice),
// Cyrillic (the buyer's own notes, bank forms, "Хуавей") and Chinese characters (the supplier's chop,
// the Chinese half of a bilingual contract). Sanctions lists are mostly Latin. Without transliteration
// "Хуавей Текнолоджис" and "华为技术有限公司" never meet "Huawei Technologies Co., Ltd." in the matcher.
//
// For every name we build a small set of Latin variants:
//   1. Cyrillic → Latin (Russian and Kazakh letters, simplified passport-style transliteration);
//   2. Chinese → common English words for company terms (科技 → technology, 贸易 → trading…) and
//      toneless pinyin for everything else (深圳 → shen zhen);
//   3. a "phonetic key": tokens joined and spelling variants folded (kh→h, w→v, y→i, chzh→zh…), so
//      "Хуавей" (khuavey) and "Huawei" fold to the same key.
// The matcher (shared/compliance.ts) compares every variant pair and keeps the best score.
import { pinyin } from "pinyin-pro";

const CYR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  // Kazakh
  ә: "a", ғ: "g", қ: "k", ң: "ng", ө: "o", ұ: "u", ү: "u", һ: "h", і: "i",
};

const HAS_CYR = /[а-яёәғқңөұүһі]/i;
const HAS_HAN = /[㐀-鿿]/;

/** Cyrillic (Russian + Kazakh) → Latin. Other characters are kept. */
export function cyrToLat(s: string): string {
  let out = "";
  for (const ch of s.toLowerCase()) out += CYR[ch] ?? ch;
  return out;
}

/** Company words in Chinese names and the English words used for them in official translations. */
const HAN_TERMS: [string, string][] = [
  ["股份有限公司", " "], ["有限责任公司", " "], ["有限公司", " "], ["分公司", " "], ["公司", " "], ["集团", " group "],
  ["进出口", " import export "], ["新能源", " new energy "], ["半导体", " semiconductor "], ["国际", " international "],
  ["科技", " technology "], ["技术", " technologies "], ["电子", " electronics "], ["贸易", " trading "], ["实业", " industrial "],
  ["工业", " industrial "], ["机械", " machinery "], ["设备", " equipment "], ["纺织", " textile "], ["化工", " chemical "],
  ["物流", " logistics "], ["制造", " manufacturing "], ["电器", " electric "], ["光电", " optoelectronics "], ["通信", " communication "],
  ["航空", " aviation "], ["汽车", " auto "], ["控股", " holding "], ["投资", " investment "], ["发展", " development "],
  ["数字", " digital "], ["网络", " network "], ["软件", " software "], ["信息", " information "], ["医药", " pharmaceutical "],
  ["能源", " energy "], ["材料", " materials "], ["钢铁", " steel "], ["服装", " garment "], ["家具", " furniture "],
  ["香港", " hong kong "],
  // Cities: written as separate words in Latin names, so they must not merge with the brand syllables
  ...([["乌鲁木齐", "urumqi"], ["霍尔果斯", "khorgos"], ["深圳", "shenzhen"], ["广州", "guangzhou"], ["杭州", "hangzhou"], ["上海", "shanghai"],
    ["北京", "beijing"], ["义乌", "yiwu"], ["宁波", "ningbo"], ["东莞", "dongguan"], ["佛山", "foshan"], ["厦门", "xiamen"], ["苏州", "suzhou"],
    ["天津", "tianjin"], ["青岛", "qingdao"], ["重庆", "chongqing"], ["成都", "chengdu"], ["武汉", "wuhan"], ["南京", "nanjing"],
    ["温州", "wenzhou"], ["泉州", "quanzhou"], ["中山", "zhongshan"], ["珠海", "zhuhai"], ["西安", "xian"], ["郑州", "zhengzhou"]] as const)
    .map(([zh, en]) => [zh, ` ${en} `] as [string, string]),
];

/** Chinese characters → English company terms + toneless pinyin, one token per word. */
export function hanToLatin(s: string): string {
  let t = s;
  for (const [zh, en] of HAN_TERMS) t = t.split(zh).join(en);
  // pinyin per character; consecutive non-Chinese text (already translated words, Latin) is kept as is
  const parts = pinyin(t, { toneType: "none", type: "array", nonZh: "consecutive", v: true });
  // Join the syllables of one Chinese run into a word ("shen" + "zhen" → "shenzhen") so that it lines up
  // with the usual Latin spelling of place and brand names.
  const words: string[] = [];
  let run = "";
  for (const p of parts) {
    if (/^[a-z]+$/.test(p) && p.length <= 6 && !/\s/.test(p)) run += p;
    else {
      if (run) words.push(run);
      run = "";
      words.push(p);
    }
  }
  if (run) words.push(run);
  return words.join(" ").replace(/\s+/g, " ").trim();
}

/**
 * Folds spelling variants that differ only by transliteration convention.
 * Input is lower-case Latin; output has no spaces.
 */
export function phoneticKey(latin: string): string {
  return latin
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(/shch/g, "sh")
    .replace(/chzh/g, "zh") // Шэньчжэнь → shenchzhen → shenzhen
    .replace(/dzh/g, "j") // Джексон → dzhekson ~ jackson; -олоджис ~ -ologies
    .replace(/g(?=[ei])/g, "j")
    .replace(/ch(?=[^aeiouy]|$)/g, "k") // technology ~ tekhnolodzhi
    .replace(/ck/g, "k")
    .replace(/ie/g, "i")
    .replace(/tsz/g, "z")
    .replace(/kh/g, "h")
    .replace(/ts/g, "c")
    .replace(/w/g, "v")
    .replace(/(ey|ei|ay|ai)/g, (m) => (m[0] === "e" ? "ei" : "ai"))
    .replace(/y/g, "i")
    .replace(/q/g, "c")
    .replace(/x/g, "s")
    .replace(/(.)\1+/g, "$1"); // doubled letters
}

/** Latin variants of a name in any script (the original is always first). */
export function nameVariants(name: string): string[] {
  const out = [name];
  if (HAS_HAN.test(name)) out.push(hanToLatin(name));
  if (HAS_CYR.test(name)) out.push(cyrToLat(name));
  return [...new Set(out.filter((v) => v.trim()))];
}

export const hasNonLatinScript = (s: string) => HAS_CYR.test(s) || HAS_HAN.test(s);

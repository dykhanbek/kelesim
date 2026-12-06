// Business activity check: does the supplier's registered business scope (经营范围) cover the goods in
// the deal? A textile trader selling electronics, or a consulting firm selling machinery, is a classic
// sign of a shell or an intermediary hiding the real manufacturer — and banks ask about it.
// Keywords are matched in Chinese, English and Russian; the HS chapter of each item decides the category.
import { hsDigits } from "./export-control";
import type { CheckItem, DealInput, L10n } from "./types";

type T3 = L10n & { kk: string };

export interface Category {
  id: string;
  chapters: string[]; // HS chapters (2 digits) or headings (4 digits)
  name: T3;
  words: string[]; // lower-case keywords in zh / en / ru
}

const ch = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(2, "0"));

export const CATEGORIES: Category[] = [
  { id: "textile", chapters: ch(50, 63), name: { ru: "текстиль и одежда", kk: "тоқыма және киім", en: "textiles and apparel" }, words: ["纺织", "服装", "服饰", "面料", "布", "针织", "textile", "garment", "apparel", "clothing", "fabric", "текстил", "одежд", "ткан", "трикотаж"] },
  { id: "footwear", chapters: ["64"], name: { ru: "обувь", kk: "аяқ киім", en: "footwear" }, words: ["鞋", "footwear", "shoe", "обув"] },
  { id: "bags", chapters: ["42"], name: { ru: "сумки и изделия из кожи", kk: "сөмкелер және былғары бұйымдар", en: "bags and leather goods" }, words: ["箱包", "皮具", "皮革", "bag", "leather", "luggage", "сумк", "кож"] },
  { id: "electronics", chapters: ["85"], name: { ru: "электроника и электротехника", kk: "электроника және электротехника", en: "electronics and electrical goods" }, words: ["电子", "电器", "电气", "电子产品", "通讯", "通信", "electronic", "electrical", "electric", "communication", "электрон", "электротех", "электрич", "бытовая техника"] },
  { id: "machinery", chapters: ["84"], name: { ru: "машины и оборудование", kk: "машиналар мен жабдықтар", en: "machinery and equipment" }, words: ["机械", "设备", "机电", "机床", "五金", "machinery", "equipment", "machine", "mechanical", "hardware", "оборудован", "машин", "станк", "механ"] },
  { id: "vehicles", chapters: ["87", "4011"], name: { ru: "транспорт и автозапчасти", kk: "көлік және автобөлшектер", en: "vehicles and auto parts" }, words: ["汽车", "配件", "零部件", "摩托", "轮胎", "auto", "vehicle", "motor", "tyre", "tire", "spare part", "автомоб", "запчаст", "шин", "транспорт"] },
  { id: "furniture", chapters: ["94"], name: { ru: "мебель и светильники", kk: "жиһаз және шамдар", en: "furniture and lighting" }, words: ["家具", "灯具", "照明", "家居", "furniture", "lighting", "lamp", "home", "мебел", "светильн", "освещ"] },
  { id: "toys", chapters: ["95"], name: { ru: "игрушки и спорттовары", kk: "ойыншықтар және спорт тауарлары", en: "toys and sports goods" }, words: ["玩具", "体育用品", "运动", "toy", "sport", "игрушк", "спорт"] },
  { id: "cosmetics", chapters: ["33", "34"], name: { ru: "косметика и бытовая химия", kk: "косметика және тұрмыстық химия", en: "cosmetics and household chemicals" }, words: ["化妆品", "日化", "洗涤", "cosmetic", "personal care", "detergent", "косметик", "бытов", "парфюм"] },
  { id: "food", chapters: ch(1, 24), name: { ru: "продукты питания", kk: "азық-түлік", en: "food products" }, words: ["食品", "农产品", "饮料", "茶", "food", "agricultural", "beverage", "продукт", "пищев", "сельхоз", "напит"] },
  { id: "chemicals", chapters: [...ch(28, 32), ...ch(35, 38)], name: { ru: "химическая продукция", kk: "химия өнімдері", en: "chemicals" }, words: ["化工", "化学", "涂料", "chemical", "paint", "coating", "хими", "краск"] },
  { id: "plastics", chapters: ["39", "40"], name: { ru: "пластмассы и резина", kk: "пластмассалар және резеңке", en: "plastics and rubber" }, words: ["塑料", "橡胶", "塑胶", "plastic", "rubber", "polymer", "пласт", "резин", "полимер"] },
  { id: "metals", chapters: ch(72, 83), name: { ru: "металлы и изделия из металла", kk: "металдар және металл бұйымдары", en: "metals and metal products" }, words: ["金属", "钢", "铝", "铜", "五金", "metal", "steel", "aluminium", "aluminum", "copper", "hardware", "метал", "стал", "алюмин"] },
  { id: "building", chapters: ch(68, 70), name: { ru: "стройматериалы, керамика и стекло", kk: "құрылыс материалдары, керамика және шыны", en: "building materials, ceramics and glass" }, words: ["建材", "建筑材料", "陶瓷", "玻璃", "石材", "building material", "ceramic", "glass", "stone", "стройматериал", "керам", "стекл", "плитк"] },
  { id: "medical", chapters: ["30", "9018", "9019", "9020", "9021", "9022"], name: { ru: "медицинские товары", kk: "медициналық тауарлар", en: "medical goods" }, words: ["医疗", "医药", "药", "医疗器械", "medical", "pharmaceutical", "медицин", "фарма", "лекарств"] },
  { id: "instruments", chapters: ["90", "91"], name: { ru: "приборы и оптика", kk: "аспаптар және оптика", en: "instruments and optics" }, words: ["仪器", "仪表", "光学", "钟表", "instrument", "optical", "meter", "watch", "прибор", "оптик", "часы"] },
  { id: "paper", chapters: ["48", "49"], name: { ru: "бумага и полиграфия", kk: "қағаз және полиграфия", en: "paper and printing" }, words: ["纸", "印刷", "包装", "paper", "printing", "packaging", "бумаг", "полиграф", "упаков"] },
];

/** Words that mark a trading company (intermediary) rather than a manufacturer. */
const TRADING = ["贸易", "进出口", "商贸", "国际贸易", "trading", "trade", "import and export", "import & export", "торгов", "импорт"];
const MANUFACTURING = ["生产", "制造", "加工", "工厂", "manufactur", "production", "factory", "производ", "изготов", "завод", "фабрик"];
/** Scope wording that permits selling almost anything ("general merchandise"). */
const GENERAL = ["日用百货", "百货", "一般商品", "general merchandise", "general goods", "товары народного потребления", "широкого потребления"];

export function categoryOf(hs: string): Category | undefined {
  const d = hsDigits(hs);
  if (d.length < 2) return undefined;
  return CATEGORIES.find((c) => c.chapters.some((p) => d.startsWith(p)));
}

const containsAny = (text: string, words: string[]) => words.some((w) => text.includes(w));

export interface ScopeAnalysis {
  covered: Category[];
  missing: Category[];
  trading: boolean;
  manufacturing: boolean;
  general: boolean;
}

export function analyseScope(scope: string, deal: Pick<DealInput, "goods">): ScopeAnalysis {
  const text = scope.toLowerCase();
  const cats = [...new Map(deal.goods.map((g) => categoryOf(g.hs_code)).filter((c): c is Category => Boolean(c)).map((c) => [c.id, c])).values()];
  const general = containsAny(text, GENERAL);
  const covered = cats.filter((c) => containsAny(text, c.words));
  const missing = cats.filter((c) => !covered.includes(c));
  return { covered, missing, trading: containsAny(text, TRADING), manufacturing: containsAny(text, MANUFACTURING), general };
}

/** Check item "activity"; null when no business scope was entered or the deal is for services. */
export function activityItem(deal: DealInput): CheckItem | null {
  const scope = deal.counterparty.business_scope?.trim();
  if (!scope || deal.contract_type === "services") return null;
  const a = analyseScope(scope, deal);
  const list = (cs: Category[], lang: "ru" | "kk" | "en") => cs.map((c) => c.name[lang]).join(", ");
  const intermediary = a.trading && !a.manufacturing;
  const middle = intermediary
    ? { ru: " Поставщик зарегистрирован как торговая компания, а не производитель: вы платите посреднику.", kk: " Жеткізуші өндіруші емес, сауда компаниясы ретінде тіркелген: сіз делдалға төлейсіз.", en: " The supplier is registered as a trading company, not a manufacturer: you are paying an intermediary." }
    : { ru: "", kk: "", en: "" };
  const meta = { covered: a.covered.map((c) => c.id), missing: a.missing.map((c) => c.id), trading: a.trading, manufacturing: a.manufacturing, general: a.general };
  if (a.missing.length && !a.general) {
    return {
      id: "activity", status: "yellow",
      title: { ru: "Сфера деятельности не совпадает с товаром", kk: "Қызмет саласы тауарға сәйкес келмейді", en: "Business scope does not match the goods" },
      text: {
        ru: `В зарегистрированной сфере деятельности поставщика нет товаров группы «${list(a.missing, "ru")}».${middle.ru} Банк может спросить, почему компания продаёт не свой профиль.`,
        kk: `Жеткізушінің тіркелген қызмет саласында «${list(a.missing, "kk")}» тобының тауарлары жоқ.${middle.kk} Банк компанияның неге өз бейінінен тыс тауар сататынын сұрауы мүмкін.`,
        en: `The supplier's registered business scope does not include ${list(a.missing, "en")}.${middle.en} The bank may ask why the company sells goods outside its profile.`,
      },
      action: { ru: "Запросите у поставщика объяснение и данные фабрики-изготовителя или найдите поставщика, который сам производит товар.", kk: "Жеткізушіден түсініктеме және өндіруші фабриканың деректерін сұратыңыз немесе тауарды өзі өндіретін жеткізушіні табыңыз.", en: "Ask the supplier to explain and name the manufacturing factory, or find a supplier that makes the goods itself." },
      meta,
    };
  }
  return {
    id: "activity", status: "green",
    title: { ru: "Сфера деятельности соответствует товару", kk: "Қызмет саласы тауарға сәйкес", en: "Business scope matches the goods" },
    text: {
      ru: `${a.general ? "Сфера деятельности разрешает торговлю широким кругом товаров." : `Сфера деятельности включает: ${list(a.covered, "ru") || "товары из сделки"}.`}${middle.ru}`,
      kk: `${a.general ? "Қызмет саласы көптеген тауарлармен сауда жасауға рұқсат береді." : `Қызмет саласына кіреді: ${list(a.covered, "kk") || "мәміле тауарлары"}.`}${middle.kk}`,
      en: `${a.general ? "The scope allows trading a wide range of goods." : `The scope covers: ${list(a.covered, "en") || "the goods in the deal"}.`}${middle.en}`,
    },
    meta,
  };
}

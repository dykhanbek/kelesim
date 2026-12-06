// Company verification for Chinese suppliers by the Unified Social Credit Code (USCC, 统一社会信用代码).
//
// Every legal entity registered in mainland China since 2015 has an 18-character code (GB 32100-2015):
//   1    registration authority (9 = market regulation → companies and individual businesses)
//   2    entity type (for authority 9: 1 = enterprise, 2 = individual business, 3 = farmers' cooperative)
//   3–8  administrative division code of the registering office (province, city, district)
//   9–17 organisation code
//   18   check character (weighted sum modulo 31)
// The code is printed on the business licence and on the company chop. A wrong check character means a
// typo or a forged document; a region that differs from the address in the contract is a red flag too.
// This does NOT prove that the company is active — that needs the official register (gsxt.gov.cn).
import type { CheckItem, CounterpartyInput, L10n } from "./types";

const CHARSET = "0123456789ABCDEFGHJKLMNPQRTUWXY"; // 31 characters: no I, O, S, V, Z
const WEIGHTS = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28];

/** Province-level divisions (first two digits of the division code). */
export const PROVINCES: Record<string, { zh: string; en: string; ru: string }> = {
  "11": { zh: "北京", en: "Beijing", ru: "Пекин" }, "12": { zh: "天津", en: "Tianjin", ru: "Тяньцзинь" },
  "13": { zh: "河北", en: "Hebei", ru: "Хэбэй" }, "14": { zh: "山西", en: "Shanxi", ru: "Шаньси" },
  "15": { zh: "内蒙古", en: "Inner Mongolia", ru: "Внутренняя Монголия" }, "21": { zh: "辽宁", en: "Liaoning", ru: "Ляонин" },
  "22": { zh: "吉林", en: "Jilin", ru: "Цзилинь" }, "23": { zh: "黑龙江", en: "Heilongjiang", ru: "Хэйлунцзян" },
  "31": { zh: "上海", en: "Shanghai", ru: "Шанхай" }, "32": { zh: "江苏", en: "Jiangsu", ru: "Цзянсу" },
  "33": { zh: "浙江", en: "Zhejiang", ru: "Чжэцзян" }, "34": { zh: "安徽", en: "Anhui", ru: "Аньхой" },
  "35": { zh: "福建", en: "Fujian", ru: "Фуцзянь" }, "36": { zh: "江西", en: "Jiangxi", ru: "Цзянси" },
  "37": { zh: "山东", en: "Shandong", ru: "Шаньдун" }, "41": { zh: "河南", en: "Henan", ru: "Хэнань" },
  "42": { zh: "湖北", en: "Hubei", ru: "Хубэй" }, "43": { zh: "湖南", en: "Hunan", ru: "Хунань" },
  "44": { zh: "广东", en: "Guangdong", ru: "Гуандун" }, "45": { zh: "广西", en: "Guangxi", ru: "Гуанси" },
  "46": { zh: "海南", en: "Hainan", ru: "Хайнань" }, "50": { zh: "重庆", en: "Chongqing", ru: "Чунцин" },
  "51": { zh: "四川", en: "Sichuan", ru: "Сычуань" }, "52": { zh: "贵州", en: "Guizhou", ru: "Гуйчжоу" },
  "53": { zh: "云南", en: "Yunnan", ru: "Юньнань" }, "54": { zh: "西藏", en: "Tibet", ru: "Тибет" },
  "61": { zh: "陕西", en: "Shaanxi", ru: "Шэньси" }, "62": { zh: "甘肃", en: "Gansu", ru: "Ганьсу" },
  "63": { zh: "青海", en: "Qinghai", ru: "Цинхай" }, "64": { zh: "宁夏", en: "Ningxia", ru: "Нинся" },
  "65": { zh: "新疆", en: "Xinjiang", ru: "Синьцзян" },
};

/** Main trading cities (first four digits). */
export const CITIES: Record<string, { zh: string; en: string; ru: string }> = {
  "1101": { zh: "北京", en: "Beijing", ru: "Пекин" }, "1201": { zh: "天津", en: "Tianjin", ru: "Тяньцзинь" },
  "3101": { zh: "上海", en: "Shanghai", ru: "Шанхай" }, "5001": { zh: "重庆", en: "Chongqing", ru: "Чунцин" },
  "4401": { zh: "广州", en: "Guangzhou", ru: "Гуанчжоу" }, "4403": { zh: "深圳", en: "Shenzhen", ru: "Шэньчжэнь" },
  "4404": { zh: "珠海", en: "Zhuhai", ru: "Чжухай" }, "4406": { zh: "佛山", en: "Foshan", ru: "Фошань" },
  "4419": { zh: "东莞", en: "Dongguan", ru: "Дунгуань" }, "4420": { zh: "中山", en: "Zhongshan", ru: "Чжуншань" },
  "3301": { zh: "杭州", en: "Hangzhou", ru: "Ханчжоу" }, "3302": { zh: "宁波", en: "Ningbo", ru: "Нинбо" },
  "3303": { zh: "温州", en: "Wenzhou", ru: "Вэньчжоу" }, "3307": { zh: "金华", en: "Jinhua", ru: "Цзиньхуа" },
  "3201": { zh: "南京", en: "Nanjing", ru: "Нанкин" }, "3205": { zh: "苏州", en: "Suzhou", ru: "Сучжоу" },
  "3502": { zh: "厦门", en: "Xiamen", ru: "Сямэнь" }, "3505": { zh: "泉州", en: "Quanzhou", ru: "Цюаньчжоу" },
  "3702": { zh: "青岛", en: "Qingdao", ru: "Циндао" }, "4101": { zh: "郑州", en: "Zhengzhou", ru: "Чжэнчжоу" },
  "4201": { zh: "武汉", en: "Wuhan", ru: "Ухань" }, "5101": { zh: "成都", en: "Chengdu", ru: "Чэнду" },
  "6101": { zh: "西安", en: "Xi'an", ru: "Сиань" }, "6501": { zh: "乌鲁木齐", en: "Urumqi", ru: "Урумчи" },
  "6540": { zh: "伊犁", en: "Ili", ru: "Или" },
};
/** County-level cities that importers know by name (six digits). */
export const COUNTIES: Record<string, { zh: string; en: string; ru: string }> = {
  "330782": { zh: "义乌", en: "Yiwu", ru: "Иу" },
  "654004": { zh: "霍尔果斯", en: "Khorgos", ru: "Хоргос" },
};

const TYPES: Record<string, L10n & { kk: string }> = {
  "91": { ru: "компания (предприятие)", kk: "компания (кәсіпорын)", en: "company (enterprise)" },
  "92": { ru: "индивидуальный предприниматель (个体工商户)", kk: "жеке кәсіпкер (个体工商户)", en: "individual business (个体工商户)" },
  "93": { ru: "крестьянский кооператив", kk: "шаруа кооперативі", en: "farmers' cooperative" },
};

export const normalizeUscc = (code: string) => (code || "").toUpperCase().replace(/[\s\-–—]/g, "");

/** Check character of the first 17 characters, or null if they contain an invalid character. */
export function usccCheckChar(first17: string): string | null {
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const v = CHARSET.indexOf(first17[i]);
    if (v < 0) return null;
    sum += v * WEIGHTS[i];
  }
  const c = 31 - (sum % 31);
  return CHARSET[c === 31 ? 0 : c];
}

export interface UsccInfo {
  valid: boolean;
  /** why it is invalid */
  error?: "length" | "chars" | "check";
  authority?: string;
  type?: string;
  division?: string;
  province?: { zh: string; en: string; ru: string };
  city?: { zh: string; en: string; ru: string };
}

export function parseUscc(raw: string): UsccInfo {
  const code = normalizeUscc(raw);
  if (code.length !== 18) return { valid: false, error: "length" };
  if (![...code].every((ch) => CHARSET.includes(ch))) return { valid: false, error: "chars" };
  const division = code.slice(2, 8);
  const info: UsccInfo = {
    valid: usccCheckChar(code.slice(0, 17)) === code[17],
    authority: code[0],
    type: code.slice(0, 2),
    division,
    province: PROVINCES[division.slice(0, 2)],
    city: COUNTIES[division] ?? CITIES[division.slice(0, 4)],
  };
  if (!info.valid) info.error = "check";
  return info;
}

/** Province / city named in a free-text address, in Chinese, Latin or Russian. */
function placesIn(address: string): { code: string; level: "province" | "city" }[] {
  const a = address.toLowerCase();
  const has = (p: { zh: string; en: string; ru: string }) => a.includes(p.zh) || a.includes(p.en.toLowerCase().replace("'", "")) || a.includes(p.en.toLowerCase()) || a.includes(p.ru.toLowerCase());
  return [
    ...Object.entries(PROVINCES).filter(([, p]) => has(p)).map(([code]) => ({ code, level: "province" as const })),
    ...Object.entries(CITIES).filter(([, p]) => has(p)).map(([code]) => ({ code, level: "city" as const })),
    ...Object.entries(COUNTIES).filter(([, p]) => has(p)).map(([code]) => ({ code: code.slice(0, 4), level: "city" as const })),
  ];
}

/** Does the region encoded in the USCC agree with the address? null = cannot tell. */
export function regionMatchesAddress(info: UsccInfo, address: string): boolean | null {
  if (!info.division) return null;
  const places = placesIn(address);
  if (!places.length) return null;
  return places.some((p) => (p.level === "province" ? info.division!.startsWith(p.code) : info.division!.startsWith(p.code)));
}

const place = (info: UsccInfo, lang: "ru" | "en") =>
  [info.city?.[lang], info.province?.[lang]].filter((x, i, a) => x && a.indexOf(x) === i).join(", ") || `${lang === "ru" ? "код района" : "division"} ${info.division}`;

/** Check item "company"; null when the supplier is not Chinese or no code was entered. */
export function companyItem(cp: Pick<CounterpartyInput, "country" | "reg_code" | "address" | "name">): CheckItem | null {
  if ((cp.country || "").toUpperCase() !== "CN" || !cp.reg_code?.trim()) return null;
  const info = parseUscc(cp.reg_code);
  const code = normalizeUscc(cp.reg_code);
  const title = { ru: "Регистрационный код поставщика", kk: "Жеткізушінің тіркеу коды", en: "Supplier registration code" };
  if (!info.valid) {
    const why = info.error === "length"
      ? { ru: `в коде ${code.length} знаков вместо 18`, kk: `кодта 18 орнына ${code.length} таңба`, en: `the code has ${code.length} characters instead of 18` }
      : info.error === "chars"
        ? { ru: "в коде есть недопустимые символы (I, O, S, V, Z не используются)", kk: "кодта рұқсат етілмеген таңбалар бар (I, O, S, V, Z қолданылмайды)", en: "the code contains invalid characters (I, O, S, V, Z are never used)" }
        : { ru: "не сходится контрольный символ", kk: "бақылау таңбасы сәйкес келмейді", en: "the check character does not match" };
    return {
      id: "company", status: "yellow",
      title: { ru: "Код USCC не прошёл проверку", kk: "USCC коды тексеруден өтпеді", en: "The USCC failed validation" },
      text: { ru: `${code}: ${why.ru}. Это опечатка или признак поддельной лицензии.`, kk: `${code}: ${why.kk}. Бұл қате жазу немесе жалған лицензия белгісі.`, en: `${code}: ${why.en}. Either a typo or a sign of a forged licence.` },
      action: { ru: "Сверьте код с фото бизнес-лицензии и печати поставщика, затем найдите компанию на gsxt.gov.cn.", kk: "Кодты жеткізушінің бизнес-лицензиясы мен мөрінің фотосымен салыстырып, компанияны gsxt.gov.cn сайтынан табыңыз.", en: "Compare the code with a photo of the business licence and chop, then look the company up on gsxt.gov.cn." },
      meta: { code, error: info.error },
    };
  }
  const type = TYPES[info.type ?? ""];
  const where = { ru: place(info, "ru"), en: place(info, "en") };
  const match = regionMatchesAddress(info, cp.address);
  const individual = info.type === "92";
  const flags: { ru: string; kk: string; en: string }[] = [];
  if (match === false) flags.push({ ru: `код выдан в регионе ${where.ru}, а в адресе указан другой регион`, kk: `код ${where.ru} өңірінде берілген, ал мекенжайда басқа өңір`, en: `the code was issued in ${where.en} but the address names another region` });
  if (individual) flags.push({ ru: "это индивидуальный предприниматель, а не компания: ответственность и возможности ИП ограничены", kk: "бұл компания емес, жеке кәсіпкер: жауапкершілігі шектеулі", en: "this is an individual business, not a company: liability and capacity are limited" });
  const base = {
    ru: `${code}: контрольный символ верный. ${type ? `Тип: ${type.ru}. ` : ""}Регион регистрации: ${where.ru}.`,
    kk: `${code}: бақылау таңбасы дұрыс. ${type ? `Түрі: ${type.kk}. ` : ""}Тіркелген өңірі: ${where.ru}.`,
    en: `${code}: the check character is valid. ${type ? `Type: ${type.en}. ` : ""}Registered in ${where.en}.`,
  };
  if (flags.length) {
    return {
      id: "company", status: "yellow",
      title: { ru: "Данные о регистрации не сходятся", kk: "Тіркеу деректері сәйкес келмейді", en: "Registration details do not match" },
      text: { ru: `${base.ru} Но ${flags.map((f) => f.ru).join("; ")}.`, kk: `${base.kk} Бірақ ${flags.map((f) => f.kk).join("; ")}.`, en: `${base.en} However, ${flags.map((f) => f.en).join("; ")}.` },
      action: { ru: "Запросите у поставщика свежую выписку из реестра и объяснение, почему адрес отличается.", kk: "Жеткізушіден тізілімнен жаңа үзінді және мекенжайдың неге басқаша екенін сұратыңыз.", en: "Ask the supplier for a fresh registry extract and an explanation of the different address." },
      meta: { code, division: info.division, type: info.type, region_match: match },
    };
  }
  return {
    id: "company", status: "green", title,
    text: { ru: `${base.ru} Статус (действует / ликвидирована) проверьте в реестре — см. проверку в госреестрах ниже.`, kk: `${base.kk} Мәртебесін (әрекет етеді / таратылған) тізілімнен тексеріңіз.`, en: `${base.en} Check the status (active / deregistered) in the official register — see the register checks below.` },
    meta: { code, division: info.division, type: info.type, region_match: match },
  };
}

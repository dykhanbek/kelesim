// Guided due-diligence in official Chinese registers: litigation, enforcement and insolvency.
//
// Kelisim cannot query these registers automatically (they sit behind captchas, and the commercial
// aggregators Qichacha / Tianyancha are paid). Instead the user is guided through five free official
// lookups, each with a link and what to search for, and records the result. The answers feed the check
// and the readiness score. For a full report there is the paid "Supplier check" service.
import type { CheckItem, CounterpartyInput, DiligenceAnswer, DiligenceKey, L10n, RiskLevel } from "./types";

type T3 = L10n & { kk: string };

export interface DiligenceSource {
  key: DiligenceKey;
  title: T3;
  how: T3;
  url: string;
  /** risk when something is found */
  ifFound: RiskLevel;
  found: T3;
}

export const DILIGENCE: DiligenceSource[] = [
  {
    key: "registry", ifFound: "red", url: "https://www.gsxt.gov.cn",
    title: { ru: "Статус в госреестре компаний КНР", kk: "ҚХР компаниялар тізіліміндегі мәртебесі", en: "Status in the national company register" },
    how: { ru: "Введите код USCC или название на китайском. Статус должен быть 存续 / 在业 (действует). «Найдено» — если компания 注销 / 吊销 (ликвидирована, лицензия отозвана).", kk: "USCC кодын немесе қытайша атауын енгізіңіз. Мәртебесі 存续 / 在业 (әрекет етеді) болуы керек. «Табылды» — компания 注销 / 吊销 болса.", en: "Search by USCC or Chinese name. The status should be 存续 / 在业 (active). Mark \"found\" if it is 注销 / 吊销 (deregistered, licence revoked)." },
    found: { ru: "компания ликвидирована или лицензия отозвана", kk: "компания таратылған немесе лицензиясы кері қайтарылған", en: "the company is deregistered or its licence revoked" },
  },
  {
    key: "abnormal", ifFound: "yellow", url: "https://www.gsxt.gov.cn",
    title: { ru: "Список нарушителей (经营异常名录)", kk: "Бұзушылар тізімі (经营异常名录)", en: "Abnormal operations list (经营异常名录)" },
    how: { ru: "В карточке компании на том же сайте — раздел 经营异常 и 严重违法失信. Компании попадают туда за непредставленную отчётность или «не найдены по адресу».", kk: "Сол сайттағы компания карточкасында — 经营异常 және 严重违法失信 бөлімдері.", en: "On the same company page: sections 经营异常 and 严重违法失信. Companies land there for missing reports or \"not found at the registered address\"." },
    found: { ru: "компания в списке нарушителей (не сдаёт отчётность или не найдена по адресу)", kk: "компания бұзушылар тізімінде", en: "the company is on the abnormal operations list" },
  },
  {
    key: "enforcement", ifFound: "red", url: "https://zxgk.court.gov.cn",
    title: { ru: "Должники по решениям судов (失信被执行人)", kk: "Сот шешімдері бойынша борышкерлер (失信被执行人)", en: "Dishonest judgment debtors (失信被执行人)" },
    how: { ru: "China Enforcement Information: поиск по названию на китайском и коду USCC. Наличие в списке 失信 значит, что компания не исполняет решения судов.", kk: "China Enforcement Information: қытайша атауы және USCC коды бойынша іздеу.", en: "China Enforcement Information: search by Chinese name and USCC. Being on the 失信 list means the company ignores court judgments." },
    found: { ru: "компания в списке недобросовестных должников по решениям судов", kk: "компания сот шешімдері бойынша адал емес борышкерлер тізімінде", en: "the company is a listed dishonest judgment debtor" },
  },
  {
    key: "court", ifFound: "yellow", url: "https://wenshu.court.gov.cn",
    title: { ru: "Судебные дела (裁判文书网)", kk: "Сот істері (裁判文书网)", en: "Court cases (China Judgements Online)" },
    how: { ru: "Поиск по названию на китайском. Важны споры с покупателями о поставке, качестве и возврате предоплаты (买卖合同纠纷).", kk: "Қытайша атауы бойынша іздеу. Сатып алушылармен жеткізу, сапа және алдын ала төлемді қайтару туралы даулар маңызды.", en: "Search by Chinese name. Look for disputes with buyers over delivery, quality and refunds (买卖合同纠纷)." },
    found: { ru: "есть судебные споры с покупателями", kk: "сатып алушылармен сот даулары бар", en: "there are court disputes with buyers" },
  },
  {
    key: "insolvency", ifFound: "red", url: "https://pccz.court.gov.cn",
    title: { ru: "Банкротство и реструктуризация (破产重整)", kk: "Банкроттық және қайта құрылымдау (破产重整)", en: "Bankruptcy and restructuring (破产重整)" },
    how: { ru: "Национальный реестр дел о банкротстве: поиск по названию на китайском.", kk: "Банкроттық істерінің ұлттық тізілімі: қытайша атауы бойынша іздеу.", en: "National bankruptcy case register: search by Chinese name." },
    found: { ru: "в отношении компании идёт дело о банкротстве", kk: "компанияға қатысты банкроттық ісі жүріп жатыр", en: "the company is in bankruptcy proceedings" },
  },
];

export const DILIGENCE_KEYS = DILIGENCE.map((d) => d.key);

export function diligenceSummary(answers: Partial<Record<DiligenceKey, DiligenceAnswer>> = {}) {
  const done = DILIGENCE.filter((d) => answers[d.key]);
  const found = DILIGENCE.filter((d) => answers[d.key] === "found");
  const status: RiskLevel = found.some((d) => d.ifFound === "red") ? "red" : found.length ? "yellow" : "green";
  return { done: done.length, total: DILIGENCE.length, found, status };
}

/** Check item "diligence"; null until the user records at least one lookup. Only for Chinese suppliers. */
export function diligenceItem(cp: Pick<CounterpartyInput, "country" | "diligence">): CheckItem | null {
  if ((cp.country || "").toUpperCase() !== "CN") return null;
  const s = diligenceSummary(cp.diligence);
  if (!s.done) return null;
  const join = (lang: "ru" | "kk" | "en") => s.found.map((d) => d.found[lang]).join("; ");
  const pending = s.total - s.done;
  const tail = pending
    ? { ru: ` Не проверено: ${pending} из ${s.total}.`, kk: ` Тексерілмеген: ${s.total}-тің ${pending}.`, en: ` Not checked yet: ${pending} of ${s.total}.` }
    : { ru: "", kk: "", en: "" };
  if (s.found.length) {
    return {
      id: "diligence", status: s.status,
      title: s.status === "red"
        ? { ru: "Суды или банкротство: платить опасно", kk: "Соттар немесе банкроттық: төлеу қауіпті", en: "Court or insolvency records: paying is risky" }
        : { ru: "Найдены записи в госреестрах", kk: "Мемлекеттік тізілімдерде жазбалар табылды", en: "Records found in official registers" },
      text: { ru: `По данным госреестров КНР: ${join("ru")}.${tail.ru}`, kk: `ҚХР мемлекеттік тізілімдері бойынша: ${join("kk")}.${tail.kk}`, en: `Official Chinese registers show: ${join("en")}.${tail.en}` },
      action: s.status === "red"
        ? { ru: "Не переводите предоплату. Выберите другого поставщика или работайте только по аккредитиву / постоплате.", kk: "Алдын ала төлем жібермеңіз. Басқа жеткізушіні таңдаңыз немесе тек аккредитив / кейінгі төлеммен жұмыс істеңіз.", en: "Do not send a prepayment. Choose another supplier or work only by letter of credit / payment after delivery." }
        : { ru: "Попросите поставщика объяснить записи и снизьте предоплату.", kk: "Жеткізушіден жазбаларды түсіндіруді сұрап, алдын ала төлемді азайтыңыз.", en: "Ask the supplier to explain the records and reduce the prepayment." },
      meta: { found: s.found.map((d) => d.key), done: s.done, total: s.total },
    };
  }
  return {
    id: "diligence", status: "green",
    title: { ru: "Госреестры: нарушений не найдено", kk: "Мемлекеттік тізілімдер: бұзушылық табылмады", en: "Official registers: nothing found" },
    text: { ru: `Проверено ${s.done} из ${s.total} реестров: компания действует, долгов по решениям судов, банкротства и споров не найдено.${tail.ru}`, kk: `${s.total} тізілімнің ${s.done} тексерілді: компания әрекет етеді, сот борыштары, банкроттық және даулар табылмады.${tail.kk}`, en: `${s.done} of ${s.total} registers checked: the company is active, no judgment debts, insolvency or disputes found.${tail.en}` },
    meta: { found: [], done: s.done, total: s.total },
  };
}

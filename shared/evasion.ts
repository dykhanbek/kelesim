// Transaction-level sanctions risk beyond the supplier itself:
//  • end-user and payment-beneficiary screening against the sanctions lists;
//  • sanctions-evasion red flags from the joint BIS / FinCEN alerts on export-control evasion
//    (third-party payments, transshipment hubs, a beneficiary bank in a third country, offshore
//    intermediaries). One flag is not proof of evasion; it is what a bank compliance officer asks about.
import { MATCH_THRESHOLD, nameSimilarity, POSSIBLE_MATCH_THRESHOLD } from "./compliance";
import { chplHits } from "./export-control";
import type { SanctionsEntry } from "./sanctions-data";
import type { CheckItem, DealInput, L10n, RiskLevel } from "./types";

type T3 = L10n & { kk: string };

/** Jurisdictions named in BIS / FinCEN alerts as common transshipment points for high-priority goods. */
export const TRANSSHIPMENT_HUBS = ["AE", "AM", "GE", "KG", "TJ", "UZ", "TR", "HK", "RS"];
/** Supplier jurisdictions typical for paper intermediaries between a Chinese factory and the buyer. */
const OFFSHORE_INTERMEDIARY = ["HK", "AE", "SG", "VG", "KY", "SC"];

// ───────────────────────── End user and payee screening ─────────────────────────

interface PartyScreen { name: string; role: "end_user" | "payee"; entry?: string; list?: string; score: number; status: RiskLevel }

function screenName(name: string, role: PartyScreen["role"], orgs: SanctionsEntry[]): PartyScreen {
  let best: PartyScreen = { name, role, score: 0, status: "green" };
  for (const e of orgs) {
    const score = Math.max(...[e.name, ...e.aliases].map((n) => nameSimilarity(name, n)));
    if (score > best.score) best = { name, role, entry: e.name, list: e.list, score, status: score >= MATCH_THRESHOLD ? "red" : score >= POSSIBLE_MATCH_THRESHOLD ? "yellow" : "green" };
  }
  return best;
}

/** Names that must be screened besides the supplier: the end user and a third-party payee. */
export function transactionParties(deal: Pick<DealInput, "route" | "payment">): { name: string; role: PartyScreen["role"] }[] {
  const out: { name: string; role: PartyScreen["role"] }[] = [];
  if (deal.route?.end_user_name?.trim()) out.push({ name: deal.route.end_user_name.trim(), role: "end_user" });
  if (deal.payment?.beneficiary === "third_party" && deal.payment.beneficiary_name.trim()) out.push({ name: deal.payment.beneficiary_name.trim(), role: "payee" });
  return out;
}

const ROLE: Record<PartyScreen["role"], T3> = {
  end_user: { ru: "конечный получатель", kk: "түпкі алушы", en: "end user" },
  payee: { ru: "получатель платежа", kk: "төлем алушы", en: "payment beneficiary" },
};

/** Check item "enduser"; null when there is neither a named end user nor a third-party payee. */
export function endUserItem(deal: DealInput, orgs: SanctionsEntry[]): CheckItem | null {
  const parties = transactionParties(deal).map((p) => screenName(p.name, p.role, orgs));
  if (!parties.length) return null;
  const worst = parties.find((p) => p.status === "red") ?? parties.find((p) => p.status === "yellow");
  const meta = { parties };
  if (worst) {
    const r = ROLE[worst.role];
    const pct = Math.round(worst.score * 100);
    return {
      id: "enduser", status: worst.status,
      title: worst.status === "red"
        ? { ru: `Совпадение в санкционном списке: ${r.ru}`, kk: `Санкциялық тізімде сәйкестік: ${r.kk}`, en: `Sanctions match: ${r.en}` }
        : { ru: `Возможное совпадение: ${r.ru}`, kk: `Ықтимал сәйкестік: ${r.kk}`, en: `Possible match: ${r.en}` },
      text: {
        ru: `«${worst.name}» ${worst.status === "red" ? "совпадает" : "похож"} на запись списка ${worst.list} (${worst.entry}, ${pct}%). Поставка или платёж в адрес лица под санкциями запрещены, даже если сам поставщик чист.`,
        kk: `«${worst.name}» ${worst.list} тізіміндегі жазбаға ${worst.status === "red" ? "сәйкес келеді" : "ұқсас"} (${worst.entry}, ${pct}%). Жеткізуші таза болса да, санкциядағы тұлғаға жеткізу немесе төлеу тыйым салынған.`,
        en: `"${worst.name}" ${worst.status === "red" ? "matches" : "resembles"} a ${worst.list} entry (${worst.entry}, ${pct}%). Supplying or paying a sanctioned party is prohibited even when the supplier itself is clean.`,
      },
      action: worst.status === "red"
        ? { ru: "Не проводите сделку с этим получателем.", kk: "Бұл алушымен мәміле жасамаңыз.", en: "Do not proceed with this recipient." }
        : { ru: "Уточните реквизиты получателя (регистрационный номер, адрес) и перепроверьте.", kk: "Алушының деректемелерін нақтылап, қайта тексеріңіз.", en: "Confirm the recipient's registration number and address, then re-check." },
      meta,
    };
  }
  return {
    id: "enduser", status: "green",
    title: { ru: "Конечный получатель и получатель платежа проверены", kk: "Түпкі алушы мен төлем алушы тексерілді", en: "End user and payee screened" },
    text: { ru: `${parties.map((p) => `«${p.name}» (${ROLE[p.role].ru})`).join(", ")}: совпадений в санкционных списках нет.`, kk: `${parties.map((p) => `«${p.name}» (${ROLE[p.role].kk})`).join(", ")}: санкциялық тізімдерде сәйкестік жоқ.`, en: `${parties.map((p) => `"${p.name}" (${ROLE[p.role].en})`).join(", ")}: no sanctions matches.` },
    meta,
  };
}

// ───────────────────────── Evasion red flags ─────────────────────────

export interface Flag { id: string; text: T3 }

export function evasionFlags(deal: DealInput): { flags: Flag[]; chpl: boolean } {
  const flags: Flag[] = [];
  const supplier = (deal.counterparty.country || "").toUpperCase();
  const pay = deal.payment;
  const bank = (pay?.bank_country || "").toUpperCase();
  const chpl = chplHits(deal).length > 0;
  const hubs = (deal.route?.transit ?? []).map((c) => c.toUpperCase()).filter((c) => TRANSSHIPMENT_HUBS.includes(c));
  if (pay?.beneficiary === "third_party")
    flags.push({ id: "third_party", text: { ru: `деньги получает третье лицо${pay.beneficiary_name ? ` («${pay.beneficiary_name}»)` : ""}, а не продавец по договору`, kk: `ақшаны шарт бойынша сатушы емес, үшінші тұлға алады${pay.beneficiary_name ? ` («${pay.beneficiary_name}»)` : ""}`, en: `the money goes to a third party${pay.beneficiary_name ? ` ("${pay.beneficiary_name}")` : ""}, not the seller under the contract` } });
  // Chinese exporters often hold accounts in Hong Kong: that alone is not a red flag
  const cnHk = supplier === "CN" && bank === "HK";
  if (bank && supplier && bank !== supplier && !cnHk)
    flags.push({ id: "bank_country", text: { ru: `банк получателя находится в другой стране (${bank}), чем поставщик (${supplier})`, kk: `алушының банкі жеткізушіден (${supplier}) басқа елде (${bank})`, en: `the beneficiary's bank is in a different country (${bank}) from the supplier (${supplier})` } });
  if (bank && TRANSSHIPMENT_HUBS.includes(bank) && bank !== supplier && !cnHk)
    flags.push({ id: "bank_hub", text: { ru: `оплата через юрисдикцию, которую BIS/FinCEN называют транзитным хабом (${bank})`, kk: `BIS/FinCEN транзиттік хаб деп атайтын юрисдикция арқылы төлем (${bank})`, en: `payment through a jurisdiction named by BIS/FinCEN as a transshipment hub (${bank})` } });
  if (hubs.length && chpl)
    flags.push({ id: "hub_transit", text: { ru: `товары из перечня CHPL идут транзитом через ${hubs.join(", ")}`, kk: `CHPL тізіміндегі тауарлар ${hubs.join(", ")} арқылы транзитпен өтеді`, en: `CHPL goods transit through ${hubs.join(", ")}` } });
  if (OFFSHORE_INTERMEDIARY.includes(supplier) && deal.route?.origin && deal.route.origin.toUpperCase() !== supplier)
    flags.push({ id: "offshore", text: { ru: `поставщик зарегистрирован в ${supplier}, а товар произведён в ${deal.route.origin.toUpperCase()}: вероятна компания-прокладка`, kk: `жеткізуші ${supplier} елінде тіркелген, ал тауар ${deal.route.origin.toUpperCase()} елінде өндірілген: делдал компания болуы ықтимал`, en: `the supplier is registered in ${supplier} but the goods are made in ${deal.route.origin.toUpperCase()}: likely a paper intermediary` } });
  if (deal.route?.reexport && deal.route.end_user_country && deal.route.end_user_country.toUpperCase() !== "KZ" && !deal.route.end_user_name.trim())
    flags.push({ id: "unknown_end_user", text: { ru: "товар перепродаётся за рубеж, а конечный получатель не назван", kk: "тауар шетелге қайта сатылады, ал түпкі алушы аталмаған", en: "the goods are resold abroad and the end user is not named" } });
  return { flags, chpl };
}

/** Check item "evasion"; null for services, or when there are no flags and no payment details were given. */
export function evasionItem(deal: DealInput): CheckItem | null {
  if (deal.contract_type === "services") return null;
  const { flags, chpl } = evasionFlags(deal);
  if (!flags.length) {
    if (!deal.payment) return null;
    return {
      id: "evasion", status: "green",
      title: { ru: "Признаков обхода санкций не найдено", kk: "Санкцияларды айналып өту белгілері табылмады", en: "No sanctions-evasion red flags" },
      text: { ru: "Деньги получает продавец по договору, банк в его стране, маршрут без транзитных хабов.", kk: "Ақшаны шарт бойынша сатушы алады, банк оның елінде, бағыт транзиттік хабтарсыз.", en: "The seller under the contract receives the money, the bank is in its country, and the route avoids transshipment hubs." },
      meta: { flags: [] },
    };
  }
  const serious = flags.some((f) => ["third_party", "bank_hub", "hub_transit"].includes(f.id));
  const status: RiskLevel = chpl && serious ? "red" : "yellow";
  const join = (lang: "ru" | "kk" | "en") => flags.map((f) => f.text[lang]).join("; ");
  return {
    id: "evasion", status,
    title: status === "red"
      ? { ru: "Схема похожа на обход санкций", kk: "Схема санкцияларды айналып өтуге ұқсайды", en: "The set-up resembles sanctions evasion" }
      : { ru: "Есть признаки, о которых спросит банк", kk: "Банк сұрайтын белгілер бар", en: "Red flags the bank will ask about" },
    text: {
      ru: `${capital(join("ru"))}.${chpl ? " Товары входят в перечень высокоприоритетных (CHPL), поэтому банки и регуляторы проверяют такие сделки особенно строго." : ""}`,
      kk: `${capital(join("kk"))}.${chpl ? " Тауарлар басым тізімге (CHPL) кіреді, сондықтан банктер мұндай мәмілелерді ерекше қатаң тексереді." : ""}`,
      en: `${capital(join("en"))}.${chpl ? " The goods are on the high-priority list (CHPL), so banks and regulators scrutinise such deals closely." : ""}`,
    },
    action: status === "red"
      ? { ru: "Платите только продавцу по договору в его стране, без транзита через хабы, или откажитесь от сделки.", kk: "Тек шарттағы сатушыға оның елінде, хабтар арқылы транзитсіз төлеңіз немесе мәміледен бас тартыңыз.", en: "Pay only the contractual seller in its own country with no hub transit, or drop the deal." }
      : { ru: "Подготовьте объяснение для банка: трёхстороннее соглашение об оплате, данные фабрики, документы о конечном использовании.", kk: "Банк үшін түсініктеме дайындаңыз: төлем туралы үшжақты келісім, фабрика деректері, түпкі пайдалану құжаттары.", en: "Prepare an explanation for the bank: a tripartite payment agreement, factory details, end-use documents." },
    meta: { flags: flags.map((f) => f.id), chpl },
  };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

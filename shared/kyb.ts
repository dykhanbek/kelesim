// KYB-lite: screens the counterparty's ownership chain and director entered by the user
// (parent companies → ultimate beneficial owner) against sanctions lists (OFAC, EU, UK, UN)
// and politically-exposed-person (PEP) data. A sanctioned owner makes the deal red even
// when the supplier itself is not listed; a PEP is not a prohibition but needs enhanced checks.
import { MATCH_THRESHOLD, nameSimilarity, normalizeName, POSSIBLE_MATCH_THRESHOLD } from "./compliance";
import type { SanctionsEntry } from "./sanctions-data";
import type { CheckItem, CounterpartyInput, L10n, RelatedParty, RiskLevel } from "./types";

export interface PartyHit {
  party: RelatedParty;
  list: string;
  entry: string;
  program: string;
  score: number;
  status: RiskLevel;
  pep: boolean;
}

/** Person names: order-insensitive ("Li Wei" = "Wei Li"); otherwise the usual similarity. */
export function personSimilarity(a: string, b: string): number {
  const ta = normalizeName(a).sort().join(" ");
  const tb = normalizeName(b).sort().join(" ");
  if (!ta || !tb) return 0;
  if (ta === tb) return 1;
  return nameSimilarity(ta, tb);
}

export function screenParty(p: RelatedParty, orgs: SanctionsEntry[], persons: SanctionsEntry[]): PartyHit[] {
  const hits: PartyHit[] = [];
  const country = (p.country || "").toUpperCase();
  if (p.kind === "company") {
    for (const e of orgs) {
      const score = Math.max(...[e.name, ...e.aliases].map((n) => nameSimilarity(p.name, n)));
      if (score >= POSSIBLE_MATCH_THRESHOLD) hits.push({ party: p, list: e.list, entry: e.name, program: e.program, score, status: score >= MATCH_THRESHOLD ? "red" : "yellow", pep: false });
    }
  } else {
    for (const e of persons) {
      const score = Math.max(...[e.name, ...e.aliases].map((n) => personSimilarity(p.name, n)));
      if (score < 0.9) continue;
      const pep = e.list === "PEP";
      // Same name is not proof for people (namesakes): red only for an exact name AND matching country.
      const sameCountry = !country || !e.country || e.country.split(";").includes(country);
      const status: RiskLevel = pep ? "yellow" : score === 1 && sameCountry ? "red" : "yellow";
      hits.push({ party: p, list: e.list, entry: e.name, program: e.program, score, status, pep });
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 3);
}

export function screenRelated(cp: Pick<CounterpartyInput, "related">, orgs: SanctionsEntry[], persons: SanctionsEntry[]): PartyHit[] {
  return (cp.related ?? []).filter((p) => p.name.trim()).flatMap((p) => screenParty(p, orgs, persons));
}

const ROLE: Record<RelatedParty["role"], L10n & { kk: string }> = {
  parent: { ru: "материнская компания", kk: "бас компания", en: "parent company" },
  owner: { ru: "владелец", kk: "иесі", en: "owner" },
  beneficiary: { ru: "конечный бенефициар", kk: "түпкілікті бенефициар", en: "ultimate beneficial owner" },
  director: { ru: "руководитель", kk: "басшы", en: "director" },
};

/** "Supplier → Parent Ltd → John Doe" (ownership order as entered; director is not part of the chain). */
export function ownershipChain(cpName: string, related: RelatedParty[] = []): string {
  const chain = related.filter((p) => p.role !== "director" && p.name.trim()).map((p) => p.name.trim());
  return [cpName, ...chain].join(" → ");
}

export const hasBeneficiary = (cp: Pick<CounterpartyInput, "related">) =>
  (cp.related ?? []).some((p) => p.role === "beneficiary" && p.kind === "person" && p.name.trim());

export interface Holding {
  name: string;
  role: RelatedParty["role"];
  kind: RelatedParty["kind"];
  /** company this party owns */
  owns: string;
  /** direct share in `owns`, % (null = unknown) */
  direct: number | null;
  /** indirect share in the supplier through the chain, % (null = unknown) */
  effective: number | null;
}

/**
 * Effective (look-through) ownership of the supplier. Each party owns the company named in `of`, or the
 * nearest company above it in the list, or the supplier itself. Effective share = product of the shares
 * along the path: 60% of a parent that holds 80% of the supplier = 48% of the supplier.
 */
export function ownershipGraph(cp: Pick<CounterpartyInput, "name" | "related">): Holding[] {
  const list = (cp.related ?? []).filter((p) => p.name.trim() && p.role !== "director");
  const out: Holding[] = [];
  const eff = new Map<string, number | null>([[cp.name.trim().toLowerCase(), 100]]);
  list.forEach((p, i) => {
    let owns = (p.of ?? "").trim();
    if (!owns || !eff.has(owns.toLowerCase())) {
      const above = [...list.slice(0, i)].reverse().find((q) => q.kind === "company");
      owns = above ? above.name.trim() : cp.name.trim();
    }
    const parent = eff.get(owns.toLowerCase()) ?? null;
    const direct = typeof p.share === "number" && p.share > 0 ? Math.min(100, p.share) : null;
    const effective = parent !== null && direct !== null ? Math.round(((parent * direct) / 100) * 10) / 10 : null;
    out.push({ name: p.name.trim(), role: p.role, kind: p.kind, owns, direct, effective });
    if (p.kind === "company" && !eff.has(p.name.trim().toLowerCase())) eff.set(p.name.trim().toLowerCase(), effective);
  });
  return out;
}

/**
 * Aggregate stake of listed parties in the supplier (OFAC / EU 50% rule: an entity owned 50% or more,
 * directly or indirectly, individually or in aggregate, by blocked persons is itself blocked).
 * null = at least one listed owner has an unknown share.
 */
export function blockedStake(cp: Pick<CounterpartyInput, "name" | "related">, hits: PartyHit[]): number | null {
  const holdings = ownershipGraph(cp);
  const listed = new Set(hits.filter((h) => h.status === "red" && h.party.role !== "director").map((h) => h.party.name.trim().toLowerCase()));
  if (!listed.size) return 0;
  // a listed company's own owners are covered by its stake: count only the topmost listed holdings
  let total = 0;
  for (const h of holdings) {
    if (!listed.has(h.name.toLowerCase())) continue;
    const parentListed = listed.has(h.owns.toLowerCase());
    if (parentListed) continue;
    if (h.effective === null) return null;
    total += h.effective;
  }
  return Math.round(total * 10) / 10;
}

/** Check item for the ownership chain; null when the user entered no related parties. */
export function ownershipItem(cp: CounterpartyInput, hits: PartyHit[]): CheckItem | null {
  const related = (cp.related ?? []).filter((p) => p.name.trim());
  if (!related.length) return null;
  const chain = ownershipChain(cp.name, related);
  const red = hits.find((h) => h.status === "red");
  const pep = hits.find((h) => h.pep);
  const maybe = hits.find((h) => h.status === "yellow" && !h.pep);
  const holdings = ownershipGraph(cp);
  const meta = { hits: hits.map((h) => ({ name: h.party.name, role: h.party.role, list: h.list, entry: h.entry, score: h.score, status: h.status, pep: h.pep })), chain, holdings };
  const stake = blockedStake(cp, hits);
  const directorListed = hits.some((h) => h.status === "red" && h.party.role === "director");
  if (red && !directorListed && stake !== null && stake < 50) {
    return {
      id: "ownership",
      status: "yellow",
      title: { ru: "Миноритарная доля у лица под санкциями", kk: "Санкциядағы тұлғада миноритарлық үлес", en: "Minority stake held by a sanctioned party" },
      text: {
        ru: `${chain}. Лица из санкционных списков владеют в совокупности ${stake}% поставщика — меньше 50%, поэтому по правилу 50% компания сама не считается подсанкционной. Но ЕС учитывает фактический контроль, а банк проведёт углублённую проверку.`,
        kk: `${chain}. Санкциялық тізімдегі тұлғалар жеткізушінің жиынтығы ${stake}% иеленеді — 50%-дан аз, сондықтан 50% ережесі бойынша компания санкциялық деп саналмайды. Бірақ ЕО нақты бақылауды ескереді, банк тереңдетілген тексеру жүргізеді.`,
        en: `${chain}. Listed parties own ${stake}% of the supplier in aggregate — below 50%, so under the 50% rule the company itself is not blocked. The EU also looks at actual control, and the bank will apply enhanced due diligence.`,
      },
      action: { ru: "Получите подтверждение структуры владения и убедитесь, что лицо под санкциями не контролирует компанию (директор, право подписи).", kk: "Иелік құрылымының растауын алып, санкциядағы тұлғаның компанияны бақыламайтынына көз жеткізіңіз.", en: "Get the ownership structure confirmed and make sure the listed party does not control the company (director, signing rights)." },
      meta: { ...meta, stake },
    };
  }
  if (red) {
    const r = ROLE[red.party.role];
    return {
      id: "ownership",
      status: "red",
      title: { ru: "Санкционный риск в цепочке владения", kk: "Иелік тізбегінде санкциялық тәуекел", en: "Sanctions risk in the ownership chain" },
      text: {
        ru: `${chain}. ${capital(r.ru)} «${red.party.name}» совпадает с записью списка ${red.list} (${red.entry}).${stake ? ` Совокупная доля лиц из списков в поставщике: ${stake}%.` : ""} Компания, принадлежащая лицу под санкциями, обычно тоже считается подсанкционной (правило 50% OFAC/ЕС) — банк, скорее всего, заблокирует платёж.`,
        kk: `${chain}. ${capital(r.kk)} «${red.party.name}» ${red.list} тізіміндегі жазбаға сәйкес келеді (${red.entry}). Санкциядағы тұлғаға тиесілі компания әдетте де санкциялық деп саналады (OFAC/ЕО 50% ережесі) — банк төлемді бұғаттауы ықтимал.`,
        en: `${chain}. The ${r.en} "${red.party.name}" matches a ${red.list} entry (${red.entry}).${stake ? ` Listed parties hold ${stake}% of the supplier in aggregate.` : ""} A company owned by a sanctioned party is usually treated as sanctioned too (OFAC/EU 50% rule) — the bank will most likely block the payment.`,
      },
      meta: { ...meta, stake },
      action: { ru: "Не платите до проверки: запросите у поставщика выписку из реестра и структуру владения.", kk: "Тексергенге дейін төлемеңіз: жеткізушіден тізілімнен үзінді мен иелік құрылымын сұратыңыз.", en: "Do not pay before verification: request a registry extract and ownership structure from the supplier." },
    };
  }
  if (pep || maybe) {
    const h = (pep ?? maybe)!;
    const r = ROLE[h.party.role];
    return {
      id: "ownership",
      status: "yellow",
      title: pep
        ? { ru: "В структуре есть политически значимое лицо", kk: "Құрылымда саяси маңызды тұлға бар", en: "A politically exposed person in the structure" }
        : { ru: "Возможное совпадение в цепочке владения", kk: "Иелік тізбегінде ықтимал сәйкестік", en: "Possible match in the ownership chain" },
      text: pep
        ? {
            ru: `${chain}. ${capital(r.ru)} «${h.party.name}» похож на запись базы PEP (${h.entry}, ${h.program}). Это не запрет, но банк проведёт углублённую проверку.`,
            kk: `${chain}. ${capital(r.kk)} «${h.party.name}» PEP базасындағы жазбаға ұқсас (${h.entry}, ${h.program}). Бұл тыйым емес, бірақ банк тереңдетілген тексеру жүргізеді.`,
            en: `${chain}. The ${r.en} "${h.party.name}" resembles a PEP record (${h.entry}, ${h.program}). Not a prohibition, but the bank will apply enhanced due diligence.`,
          }
        : {
            ru: `${chain}. ${capital(r.ru)} «${h.party.name}» похож на запись списка ${h.list} (${h.entry}, ${Math.round(h.score * 100)}%). Возможно, это однофамилец или другая компания.`,
            kk: `${chain}. ${capital(r.kk)} «${h.party.name}» ${h.list} тізіміндегі жазбаға ұқсас (${h.entry}, ${Math.round(h.score * 100)}%). Бұл аттас тұлға немесе басқа компания болуы мүмкін.`,
            en: `${chain}. The ${r.en} "${h.party.name}" resembles a ${h.list} entry (${h.entry}, ${Math.round(h.score * 100)}%). It may be a namesake or a different company.`,
          },
      action: { ru: "Запросите паспортные данные / дату рождения владельца и выписку из реестра поставщика.", kk: "Иесінің төлқұжат деректерін / туған күнін және жеткізуші тізілімінен үзінді сұратыңыз.", en: "Request the owner's ID details / date of birth and a registry extract of the supplier." },
      meta,
    };
  }
  return {
    id: "ownership",
    status: "green",
    title: { ru: "Владельцы и руководитель проверены", kk: "Иелері мен басшысы тексерілді", en: "Owners and director screened" },
    text: {
      ru: `${chain}. Совпадений в санкционных списках и базе PEP не найдено.`,
      kk: `${chain}. Санкциялық тізімдер мен PEP базасында сәйкестік табылмады.`,
      en: `${chain}. No matches on sanctions lists or in the PEP data.`,
    },
    meta,
  };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ───────────────────────── Links between counterparties ─────────────────────────

export interface OtherCounterparty {
  name: string;
  related: RelatedParty[];
  /** last check result of that counterparty */
  status: RiskLevel | null;
}

export interface Link {
  /** who links the two companies (owner, director or the company itself) */
  via: string;
  role: RelatedParty["role"] | "supplier";
  other: string;
  otherStatus: RiskLevel | null;
}

/**
 * Finds people and companies shared between this supplier and the user's other counterparties:
 * the same owner or director, or one supplier owning another. Shows hidden groups ("two suppliers,
 * one owner") and exposure to a counterparty that was flagged before.
 */
export function findLinks(cp: Pick<CounterpartyInput, "name" | "related">, others: OtherCounterparty[]): Link[] {
  const mine = [{ name: cp.name, role: "supplier" as const, kind: "company" as const }, ...(cp.related ?? []).filter((p) => p.name.trim())];
  const links: Link[] = [];
  const same = (a: { name: string; kind: string }, b: { name: string; kind: string }) =>
    a.kind === b.kind && (a.kind === "person" ? personSimilarity(a.name, b.name) : nameSimilarity(a.name, b.name)) >= 0.9;
  for (const o of others) {
    if (nameSimilarity(o.name, cp.name) >= 0.95) continue; // the same counterparty
    const theirs = [{ name: o.name, role: "supplier" as const, kind: "company" as const }, ...o.related.filter((p) => p.name.trim())];
    for (const m of mine) {
      if (m.role === "supplier" && theirs.every((t) => t.role === "supplier")) continue;
      const t = theirs.find((x) => !(m.role === "supplier" && x.role === "supplier") && same(m, x));
      if (t) links.push({ via: m.name, role: m.role, other: o.name, otherStatus: o.status });
    }
  }
  return links.slice(0, 10);
}

/** Check item "links"; null when no links were found. */
export function linksItem(links: Link[]): CheckItem | null {
  if (!links.length) return null;
  const risky = links.filter((l) => l.otherStatus === "red" || l.otherStatus === "yellow");
  const list = (ls: Link[]) => ls.map((l) => `${l.via} → ${l.other}`).join("; ");
  if (risky.length) {
    const red = risky.some((l) => l.otherStatus === "red");
    return {
      id: "links", status: "yellow",
      title: { ru: "Связь с контрагентом, у которого есть риск", kk: "Тәуекелі бар контрагентпен байланыс", en: "Linked to a counterparty with a risk flag" },
      text: {
        ru: `Общие владельцы или руководители с вашим контрагентом, проверка которого дала ${red ? "красный" : "жёлтый"} результат: ${list(risky)}. Связанные компании часто используют, чтобы обойти санкции или скрыть проблемного поставщика.`,
        kk: `Тексеруі ${red ? "қызыл" : "сары"} нәтиже берген контрагентпен ортақ иелер немесе басшылар: ${list(risky)}. Байланысты компаниялар санкцияларды айналып өту үшін жиі қолданылады.`,
        en: `Shared owners or directors with a counterparty whose check was ${red ? "red" : "yellow"}: ${list(risky)}. Related companies are often used to get around sanctions or hide a problem supplier.`,
      },
      action: { ru: "Выясните, как компании связаны, и не платите, пока связь не объяснена.", kk: "Компаниялардың қалай байланысқанын анықтаңыз және байланыс түсіндірілгенше төлемеңіз.", en: "Find out how the companies are related and do not pay until the link is explained." },
      meta: { links },
    };
  }
  return {
    id: "links", status: "green",
    title: { ru: "Найдены связи с другими вашими поставщиками", kk: "Басқа жеткізушілеріңізбен байланыстар табылды", en: "Links to your other suppliers found" },
    text: {
      ru: `${list(links)}. Это одна группа компаний: учитывайте при переговорах о цене и при распределении заказов.`,
      kk: `${list(links)}. Бұл бір компаниялар тобы: бағаны келіскенде ескеріңіз.`,
      en: `${list(links)}. This is one group of companies: keep it in mind when negotiating prices and splitting orders.`,
    },
    meta: { links },
  };
}

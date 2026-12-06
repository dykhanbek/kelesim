// Adverse media screening: news about the supplier together with risk words (fraud, sanctions,
// lawsuit, bankruptcy…). Source: the GDELT DOC 2.0 API — free, no key, global news in 65 languages
// machine-translated to English, rolling three-month window. Small Chinese factories rarely make the
// news, so "nothing found" means "nothing in global news", not "clean"; hits are for manual review.
import { normalizeName } from "./compliance";
import type { CheckItem } from "./types";

export const MEDIA_WINDOW_DAYS = 90;
const RISK_WORDS = ["fraud", "scam", "sanctions", "sanctioned", "lawsuit", "sued", "bankruptcy", "insolvency", "investigation", "smuggling", "counterfeit", "fine", "penalty", "arrested"];

export interface MediaArticle { title: string; url: string; domain: string; date: string }
export interface MediaResult {
  source: "gdelt" | "demo" | "unavailable";
  query: string;
  articles: MediaArticle[];
  checked_at: string;
}

/** Name used in the news query: Latin name without legal-form words; null if too short to be specific. */
export function mediaName(name: string): string | null {
  const tokens = normalizeName(name).filter((t) => /^[a-z0-9&'.-]+$/i.test(t));
  const n = tokens.join(" ");
  return tokens.length >= 2 || n.length >= 6 ? n : null;
}

export function gdeltUrl(name: string): string {
  const q = `"${name}" (${RISK_WORDS.join(" OR ")})`;
  const p = new URLSearchParams({ query: q, mode: "ArtList", format: "json", maxrecords: "10", sort: "DateDesc", timespan: `${Math.round(MEDIA_WINDOW_DAYS / 30)}months` });
  return `https://api.gdeltproject.org/api/v2/doc/doc?${p}`;
}

/** Parses the GDELT ArtList JSON; keeps articles whose title mentions the company. */
export function parseGdelt(json: unknown, name: string): MediaArticle[] {
  const arts = (json as { articles?: { url?: string; title?: string; domain?: string; seendate?: string }[] })?.articles ?? [];
  const tokens = name.toLowerCase().split(" ").filter((t) => t.length >= 3);
  return arts
    .filter((a) => a.url && a.title)
    .filter((a) => tokens.some((t) => a.title!.toLowerCase().includes(t)))
    .slice(0, 5)
    .map((a) => ({ title: a.title!.trim().slice(0, 300), url: a.url!, domain: a.domain ?? "", date: (a.seendate ?? "").slice(0, 8).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3") }));
}

/** Fictional suppliers of the demo data: their news is fixed so demo results do not depend on the internet. */
const DEMO_SUPPLIERS = /redline electronics|guangzhou textile|istanbul home textile|shenzhen goods/i;

/** Fictional news for the demo suppliers (shown only with demo data on); null = not a demo supplier. */
export function demoMedia(name: string): MediaArticle[] | null {
  if (!DEMO_SUPPLIERS.test(name)) return null;
  return /redline electronics/i.test(name)
    ? [{ title: "Redline Electronics named in export-control investigation over chip shipments (demo)", url: "https://example.com/demo/redline-investigation", domain: "example.com", date: "2026-10-14" }]
    : [];
}

/** Check item "media"; null when news could not be searched. */
export function mediaItem(m: MediaResult | null | undefined): CheckItem | null {
  if (!m || m.source === "unavailable") return null;
  const demo = m.source === "demo" ? { ru: " (демо-данные)", kk: " (демо-деректер)", en: " (demo data)" } : { ru: "", kk: "", en: "" };
  if (m.articles.length) {
    const list = m.articles.slice(0, 3).map((a) => `${a.title} — ${a.domain}${a.date ? `, ${a.date.split("-").reverse().join(".")}` : ""}`).join("; ");
    return {
      id: "media", status: "yellow",
      title: { ru: "Негативные публикации о поставщике", kk: "Жеткізуші туралы жағымсыз жарияланымдар", en: "Adverse media about the supplier" },
      text: {
        ru: `Найдено публикаций за ${MEDIA_WINDOW_DAYS} дней: ${m.articles.length}${demo.ru}. ${list}.`,
        kk: `${MEDIA_WINDOW_DAYS} күндегі жарияланымдар: ${m.articles.length}${demo.kk}. ${list}.`,
        en: `Articles in the last ${MEDIA_WINDOW_DAYS} days: ${m.articles.length}${demo.en}. ${list}.`,
      },
      action: { ru: "Прочитайте статьи: речь именно об этой компании? Если да — обсудите с поставщиком до оплаты.", kk: "Мақалаларды оқыңыз: әңгіме дәл осы компания туралы ма? Иә болса — төлемге дейін жеткізушімен талқылаңыз.", en: "Read the articles: are they about this exact company? If so, raise it with the supplier before paying." },
      meta: { articles: m.articles, source: m.source, query: m.query },
    };
  }
  return {
    id: "media", status: "green",
    title: { ru: "Негативных новостей не найдено", kk: "Жағымсыз жаңалықтар табылмады", en: "No adverse media found" },
    text: {
      ru: `В мировых новостях за ${MEDIA_WINDOW_DAYS} дней нет публикаций о «${m.query}» вместе со словами «мошенничество», «санкции», «суд», «банкротство»${demo.ru}. Небольшие фабрики редко попадают в новости, так что это не гарантия.`,
      kk: `${MEDIA_WINDOW_DAYS} күндегі әлемдік жаңалықтарда «${m.query}» туралы «алаяқтық», «санкциялар», «сот», «банкроттық» сөздерімен жарияланым жоқ${demo.kk}. Бұл кепілдік емес.`,
      en: `Global news of the last ${MEDIA_WINDOW_DAYS} days has nothing on "${m.query}" with fraud, sanctions, lawsuit or bankruptcy${demo.en}. Small factories rarely make the news, so this is not a guarantee.`,
    },
    meta: { articles: [], source: m.source, query: m.query },
  };
}

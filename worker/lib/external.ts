// Real-world data for the compliance engine: sanctions candidates from D1 (OpenSanctions import)
// and official NBRK exchange rates (fetched once per date and cached in D1).
import { addDays, todayKz } from "../../shared/dates";
import { DEMO_RATES, parseNbrkRates, type RateTable } from "../../shared/fx";
import { ftsQuery } from "../../shared/opensanctions";
import { PERSONS_DEMO, SANCTIONS_DEMO, SANCTIONS_LISTS_VERSION, type SanctionsEntry } from "../../shared/sanctions-data";
import type { CounterpartyInput } from "../../shared/types";
import { demoMedia, gdeltUrl, mediaName, parseGdelt, type MediaResult } from "../../shared/media";
import type { Env } from "../env";

export interface SanctionsSource {
  entries: SanctionsEntry[];
  /** sanctioned persons + PEPs for the owners / director */
  persons: SanctionsEntry[];
  version: string;
}

const demoOn = (env: Env) => env.DEMO_SANCTIONS !== "off";

/** Candidate entries for the counterparty and its owners: FTS search in the imported lists + (optionally) demo entries. */
export async function sanctionsFor(env: Env, cp: Pick<CounterpartyInput, "name" | "name_local" | "related">, extraNames: string[] = []): Promise<SanctionsSource> {
  const demo = demoOn(env) ? SANCTIONS_DEMO : [];
  const demoPersons = demoOn(env) ? PERSONS_DEMO : [];
  const related = (cp.related ?? []).filter((p) => p.name.trim());
  try {
    const meta = await env.DB.prepare("SELECT key, value FROM sanctions_meta").all<{ key: string; value: string }>();
    const m = Object.fromEntries(meta.results.map((r) => [r.key, r.value]));
    if (!m.version) return { entries: SANCTIONS_DEMO, persons: PERSONS_DEMO, version: SANCTIONS_LISTS_VERSION };
    // Organisations: the counterparty itself + owner companies
    const orgNames = [cp.name, cp.name_local, ...related.filter((p) => p.kind === "company").map((p) => p.name), ...extraNames].filter(Boolean);
    const personNames = related.filter((p) => p.kind === "person").map((p) => p.name);
    const [orgs, persons] = await Promise.all([candidates(env, orgNames, "org"), candidates(env, personNames, "person")]);
    const extra = m.persons ? ` · ${Number(m.persons).toLocaleString("ru-RU")} persons` : "";
    return {
      entries: [...orgs, ...demo],
      persons: [...persons, ...demoPersons],
      version: `${m.version} · ${Number(m.count).toLocaleString("ru-RU")} orgs${extra}${demo.length ? " + demo" : ""}`,
    };
  } catch (e) {
    console.warn("sanctions lookup failed, using demo list", e);
    return { entries: SANCTIONS_DEMO, persons: PERSONS_DEMO, version: SANCTIONS_LISTS_VERSION };
  }
}

async function candidates(env: Env, names: string[], kind: "org" | "person"): Promise<SanctionsEntry[]> {
  const q = ftsQuery(names);
  if (!q) return [];
  const rows = await env.DB.prepare(
    `SELECT e.list, e.name, e.aliases, e.countries, e.program, e.kind
       FROM sanctions_fts JOIN sanctions_entities e ON e.rowid_ref = sanctions_fts.rowid
      WHERE sanctions_fts MATCH ? AND e.kind = ? LIMIT 200`,
  )
    .bind(q, kind)
    .all<{ list: string; name: string; aliases: string; countries: string; program: string; kind: "org" | "person" }>();
  return rows.results.map((r) => ({ list: r.list, name: r.name, aliases: r.aliases ? r.aliases.split(";") : [], country: r.countries, program: r.program, kind: r.kind }));
}

const ddmmyyyy = (iso: string) => iso.split("-").reverse().join(".");

async function fetchNbrk(date: string): Promise<Record<string, number> | null> {
  try {
    const res = await fetch(`https://nationalbank.kz/rss/get_rates.cfm?fdate=${ddmmyyyy(date)}`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const rates = parseNbrkRates(await res.text());
    return rates.USD ? rates : null;
  } catch {
    return null;
  }
}

/** Official NBRK rates on `date` (signing date; future dates use today). Falls back to demo rates. */
export async function ratesFor(env: Env, date: string): Promise<RateTable> {
  const today = todayKz();
  const effective = date && date < today ? date : today;
  try {
    // Cached rate for that date, or the last published one within a week (weekends / holidays)
    const cached = await env.DB.prepare(
      "SELECT date, code, kzt FROM fx_rates WHERE date = (SELECT MAX(date) FROM fx_rates WHERE date <= ? AND date >= ?)",
    )
      .bind(effective, addDays(effective, -7))
      .all<{ date: string; code: string; kzt: number }>();
    if (cached.results.length && cached.results[0].date === effective) return toTable(cached.results);
    const fresh = await fetchNbrk(effective);
    if (fresh) {
      await env.DB.batch(
        Object.entries(fresh).map(([code, kzt]) => env.DB.prepare("INSERT OR REPLACE INTO fx_rates (date, code, kzt) VALUES (?, ?, ?)").bind(effective, code, kzt)),
      );
      return { source: "nbrk", date: effective, kzt: fresh };
    }
    if (cached.results.length) return toTable(cached.results);
  } catch (e) {
    console.warn("rates lookup failed", e);
  }
  return DEMO_RATES;
}

function toTable(rows: { date: string; code: string; kzt: number }[]): RateTable {
  return { source: "nbrk", date: rows[0].date, kzt: Object.fromEntries(rows.map((r) => [r.code, r.kzt])) };
}

const MEDIA_TTL_DAYS = 7;

/**
 * Adverse-media search for the supplier (GDELT), cached in D1 for a week per query.
 * Never throws: a network failure gives `source: "unavailable"` and the check simply has no media item.
 */
export async function mediaFor(env: Env, cp: Pick<CounterpartyInput, "name">): Promise<MediaResult | null> {
  const name = mediaName(cp.name);
  if (!name) return null;
  const now = new Date().toISOString();
  if (demoOn(env)) {
    const demo = demoMedia(cp.name);
    if (demo) return { source: "demo", query: name, articles: demo, checked_at: now };
  }
  try {
    const cached = await env.DB.prepare("SELECT json, fetched_at FROM media_cache WHERE query = ?").bind(name).first<{ json: string; fetched_at: string }>();
    if (cached && Date.parse(cached.fetched_at.replace(" ", "T") + "Z") > Date.now() - MEDIA_TTL_DAYS * 86_400_000) return JSON.parse(cached.json) as MediaResult;
  } catch {
    /* cache table missing → fetch */
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(gdeltUrl(name), { signal: ctrl.signal, headers: { "User-Agent": "Kelisim compliance check (kelisim.erseit-aid.workers.dev)" } });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`GDELT ${res.status}`);
    const text = await res.text();
    // GDELT answers plain text (not JSON) for rejected queries
    const json = text.trim().startsWith("{") ? JSON.parse(text) : { articles: [] };
    const result: MediaResult = { source: "gdelt", query: name, articles: parseGdelt(json, name), checked_at: now };
    await env.DB.prepare("INSERT OR REPLACE INTO media_cache (query, json, fetched_at) VALUES (?, ?, datetime('now'))").bind(name, JSON.stringify(result)).run().catch(() => {});
    return result;
  } catch (e) {
    console.warn("adverse media lookup failed", e);
    return { source: "unavailable", query: name, articles: [], checked_at: now };
  }
}

// Success metrics (KPIs) of the pilot, computed from product data: activation, speed, risks caught,
// deadline discipline, retention, usability (SUS), loyalty (NPS), monetisation and self-reported outcomes.
// Pure functions: the Worker loads the raw rows, this module turns them into numbers with targets.
import type { L10n, RiskLevel } from "./types";

type T3 = L10n & { kk: string };
const L = (ru: string, kk: string, en: string): T3 => ({ ru, kk, en });

// ───────────────────────── Survey scoring ─────────────────────────

/** System Usability Scale (Brooke, 1996): ten 1–5 answers → 0..100. Odd items positive, even negative. */
export function susScore(answers: number[]): number | null {
  if (answers.length !== 10 || answers.some((a) => !Number.isInteger(a) || a < 1 || a > 5)) return null;
  const sum = answers.reduce((s, a, i) => s + (i % 2 === 0 ? a - 1 : 5 - a), 0);
  return sum * 2.5;
}

/** Net Promoter Score: % promoters (9–10) − % detractors (0–6), −100..100. */
export function npsScore(values: number[]): number | null {
  const v = values.filter((x) => Number.isInteger(x) && x >= 0 && x <= 10);
  if (!v.length) return null;
  const promoters = v.filter((x) => x >= 9).length;
  const detractors = v.filter((x) => x <= 6).length;
  return Math.round(((promoters - detractors) / v.length) * 100);
}

export function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
/** SQLite "YYYY-MM-DD HH:MM:SS" (UTC) or ISO → ms. */
export const toMs = (s: string) => Date.parse(s.includes("T") ? s : `${s.replace(" ", "T")}Z`);

// ───────────────────────── Deal outcome ─────────────────────────

export type SupplierIssue = "none" | "delay" | "defect" | "nondelivery";
export interface Outcome {
  bank_questions: boolean;
  payment_blocked: boolean;
  supplier: SupplierIssue;
  customs_problem: boolean;
  money_lost: boolean;
  hours_saved: number | null;
}

export function sanitizeOutcome(raw: unknown): Outcome {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const h = Number(r.hours_saved);
  return {
    bank_questions: r.bank_questions === true,
    payment_blocked: r.payment_blocked === true,
    supplier: (["none", "delay", "defect", "nondelivery"] as const).includes(r.supplier as SupplierIssue) ? (r.supplier as SupplierIssue) : "none",
    customs_problem: r.customs_problem === true,
    money_lost: r.money_lost === true,
    hours_saved: Number.isFinite(h) && h >= 0 && h <= 500 ? Math.round(h * 10) / 10 : null,
  };
}

/** A deal "went well" when no money was lost, the payment went through and the goods arrived. */
export const problemFree = (o: Outcome) => !o.money_lost && !o.payment_blocked && o.supplier !== "nondelivery";

// ───────────────────────── KPIs ─────────────────────────

export interface MetricsInput {
  now: Date;
  users: { id: string; created_at: string; source: string; onboarded: boolean }[];
  deals: { user_id: string; created_at: string; first_docs_at: string | null; risk: RiskLevel | null; checked: boolean }[];
  deadlines: { due_date: string; done_at: string | null }[];
  /** user ids with any activity (deal events, reviews, orders) in the last 7 / 30 days */
  active7: string[];
  active30: string[];
  surveys: { sus: number | null; nps: number | null }[];
  outcomes: Outcome[];
  /** paid orders: user, amount, date */
  payments: { user_id: string; price: number; at: string }[];
  /** lawyer fee per contract package used for the cost-saving estimate, KZT */
  lawyerFee: number;
}

export type Unit = "%" | "min" | "h" | "pts" | "kzt" | "n";
export interface Kpi {
  id: string;
  title: T3;
  hint: T3;
  unit: Unit;
  value: number | null;
  /** sample size behind the value */
  n: number;
  target: { op: ">=" | "<="; value: number } | null;
  status: RiskLevel | "none";
}

/** green = target met; yellow = within 25% of the target; red = further away; none = no data or no target. */
export function kpiStatus(value: number | null, target: Kpi["target"]): Kpi["status"] {
  if (value === null || !target) return "none";
  const t = target.value;
  if (target.op === ">=") {
    if (value >= t) return "green";
    return value >= t - Math.abs(t) * 0.25 ? "yellow" : "red";
  }
  if (value <= t) return "green";
  return value <= t + Math.abs(t) * 0.25 ? "yellow" : "red";
}

const kpi = (k: Omit<Kpi, "status">): Kpi => ({ ...k, status: kpiStatus(k.value, k.target) });

export interface FunnelStep { id: string; title: T3; n: number }
export interface SourceRow { source: string; signups: number; activated: number; paid: number }
export interface Metrics { kpis: Kpi[]; funnel: FunnelStep[]; sources: SourceRow[] }

export function computeMetrics(m: MetricsInput): Metrics {
  const users = m.users;
  const ids = new Set(users.map((u) => u.id));
  const deals = m.deals.filter((d) => ids.has(d.user_id));
  const created = new Map(users.map((u) => [u.id, toMs(u.created_at)]));
  const firstDocs = new Map<string, number>();
  for (const d of deals) {
    if (!d.first_docs_at) continue;
    const t = toMs(d.first_docs_at);
    if (!firstDocs.has(d.user_id) || t < firstDocs.get(d.user_id)!) firstDocs.set(d.user_id, t);
  }
  const activated = users.filter((u) => firstDocs.has(u.id));
  const docsDeals = deals.filter((d) => d.first_docs_at);
  const minutes = docsDeals.map((d) => (toMs(d.first_docs_at!) - toMs(d.created_at)) / 60_000).filter((x) => x >= 0);
  const hoursToValue = activated.map((u) => (firstDocs.get(u.id)! - created.get(u.id)!) / 3_600_000).filter((x) => x >= 0);
  const checked = deals.filter((d) => d.checked && d.risk);
  const flagged = checked.filter((d) => d.risk === "yellow" || d.risk === "red");
  const red = checked.filter((d) => d.risk === "red");
  const today = new Date(m.now.getTime() + 5 * 3_600_000).toISOString().slice(0, 10);
  const closedDl = m.deadlines.filter((d) => d.done_at);
  const onTime = closedDl.filter((d) => d.done_at!.slice(0, 10) <= d.due_date);
  const overdueOpen = m.deadlines.filter((d) => !d.done_at && d.due_date < today);
  const dlBase = closedDl.length + overdueOpen.length;
  const old30 = users.filter((u) => m.now.getTime() - toMs(u.created_at) > 30 * 86_400_000);
  const active30 = new Set(m.active30);
  const retained = old30.filter((u) => active30.has(u.id));
  const sus = m.surveys.map((s) => s.sus).filter((x): x is number => x !== null);
  const nps = m.surveys.map((s) => s.nps).filter((x): x is number => x !== null);
  const paidUsers = new Set(m.payments.filter((p) => ids.has(p.user_id) && p.price > 0).map((p) => p.user_id));
  const revenue30 = m.payments.filter((p) => m.now.getTime() - toMs(p.at) <= 30 * 86_400_000).reduce((s, p) => s + p.price, 0);
  const hours = m.outcomes.map((o) => o.hours_saved).filter((x): x is number => x !== null);
  const good = m.outcomes.filter(problemFree);
  const round1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

  const kpis: Kpi[] = [
    kpi({ id: "activation", unit: "%", value: pct(activated.length, users.length), n: users.length, target: { op: ">=", value: 40 },
      title: L("Активация", "Белсендіру", "Activation"), hint: L("Доля зарегистрированных, кто скачал хотя бы один пакет документов", "Кемінде бір құжаттар пакетін жүктеген тіркелгендер үлесі", "Share of sign-ups who downloaded at least one document package") }),
    kpi({ id: "time_to_package", unit: "min", value: round1(median(minutes)), n: minutes.length, target: { op: "<=", value: 15 },
      title: L("Время до пакета документов", "Құжаттар пакетіне дейінгі уақыт", "Time to document package"), hint: L("Медиана: от создания сделки до скачивания пакета", "Медиана: мәмілені құрудан пакетті жүктеуге дейін", "Median from creating a deal to downloading the package") }),
    kpi({ id: "time_to_value", unit: "h", value: round1(median(hoursToValue)), n: hoursToValue.length, target: { op: "<=", value: 24 },
      title: L("Время до первой ценности", "Алғашқы құндылыққа дейінгі уақыт", "Time to first value"), hint: L("Медиана: от регистрации до первого пакета", "Медиана: тіркелуден бірінші пакетке дейін", "Median from sign-up to the first package") }),
    kpi({ id: "risks_flagged", unit: "%", value: pct(flagged.length, checked.length), n: checked.length, target: null,
      title: L("Сделки с найденным риском", "Тәуекел табылған мәмілелер", "Deals with a risk flagged"), hint: L(`Жёлтый или красный результат проверки до оплаты; красных (документы заблокированы): ${red.length}`, `Төлемге дейін сары немесе қызыл нәтиже; қызыл: ${red.length}`, `Yellow or red check result before payment; red (documents blocked): ${red.length}`) }),
    kpi({ id: "on_time", unit: "%", value: pct(onTime.length, dlBase), n: dlBase, target: { op: ">=", value: 90 },
      title: L("Сроки выполнены вовремя", "Мерзімдер уақытында орындалды", "Deadlines met on time"), hint: L(`УНК, оплата, поставка, репатриация; сейчас просрочено: ${overdueOpen.length}`, `УНК, төлем, жеткізу, репатриация; қазір мерзімі өткен: ${overdueOpen.length}`, `UCN, payment, delivery, repatriation; overdue now: ${overdueOpen.length}`) }),
    kpi({ id: "retention30", unit: "%", value: pct(retained.length, old30.length), n: old30.length, target: { op: ">=", value: 40 },
      title: L("Удержание 30 дней", "30 күндік ұстап қалу", "30-day retention"), hint: L(`Активны за последние 30 дней среди зарегистрированных раньше; активных за 7 дней: ${m.active7.length}`, `Соңғы 30 күнде белсенді; 7 күнде белсенді: ${m.active7.length}`, `Active in the last 30 days among earlier sign-ups; active in 7 days: ${m.active7.length}`) }),
    kpi({ id: "sus", unit: "pts", value: round1(mean(sus)), n: sus.length, target: { op: ">=", value: 70 },
      title: L("Удобство (SUS)", "Ыңғайлылық (SUS)", "Usability (SUS)"), hint: L("System Usability Scale, 0–100; 68 — средний уровень", "System Usability Scale, 0–100; 68 — орташа деңгей", "System Usability Scale, 0–100; 68 is average") }),
    kpi({ id: "nps", unit: "pts", value: npsScore(nps), n: nps.length, target: { op: ">=", value: 30 },
      title: L("Готовность рекомендовать (NPS)", "Ұсынуға дайындық (NPS)", "Net Promoter Score"), hint: L("Промоутеры минус критики, −100…100", "Промоутерлер минус сыншылар, −100…100", "Promoters minus detractors, −100…100") }),
    kpi({ id: "paid_conversion", unit: "%", value: pct(paidUsers.size, users.length), n: users.length, target: { op: ">=", value: 5 },
      title: L("Конверсия в оплату", "Төлемге конверсия", "Paid conversion"), hint: L("Доля пользователей с оплаченным тарифом или услугой", "Төленген тарифі немесе қызметі бар пайдаланушылар үлесі", "Share of users with a paid plan or service") }),
    kpi({ id: "revenue30", unit: "kzt", value: revenue30, n: m.payments.length, target: null,
      title: L("Выручка за 30 дней", "30 күндік түсім", "Revenue, last 30 days"), hint: L("Оплаченные тарифы и услуги", "Төленген тарифтер мен қызметтер", "Paid plans and services") }),
    kpi({ id: "hours_saved", unit: "h", value: round1(mean(hours)), n: hours.length, target: { op: ">=", value: 3 },
      title: L("Сэкономлено времени на сделку", "Мәмілеге үнемделген уақыт", "Time saved per deal"), hint: L("Со слов пользователей при закрытии сделки", "Мәмілені жабу кезінде пайдаланушылардың айтуынша", "Self-reported when closing a deal") }),
    kpi({ id: "problem_free", unit: "%", value: pct(good.length, m.outcomes.length), n: m.outcomes.length, target: { op: ">=", value: 90 },
      title: L("Сделки без потерь", "Шығынсыз мәмілелер", "Deals without losses"), hint: L("Деньги не потеряны, платёж прошёл, товар поставлен", "Ақша жоғалмады, төлем өтті, тауар жеткізілді", "No money lost, payment went through, goods delivered") }),
    kpi({ id: "legal_cost_avoided", unit: "kzt", value: docsDeals.length * m.lawyerFee, n: docsDeals.length, target: null,
      title: L("Оценка сэкономленных расходов на юриста", "Заңгерге үнемделген шығын бағасы", "Estimated legal fees avoided"), hint: L(`Пакеты × ${m.lawyerFee.toLocaleString("ru-RU")} ₸ (допущение о стоимости юриста)`, `Пакеттер × ${m.lawyerFee.toLocaleString("ru-RU")} ₸ (болжам)`, `Packages × ${m.lawyerFee.toLocaleString("en-US")} KZT (lawyer-fee assumption)`) }),
  ];

  const usersWith = (pred: (uid: string) => boolean) => users.filter((u) => pred(u.id)).length;
  const dealUsers = new Set(deals.map((d) => d.user_id));
  const checkedUsers = new Set(checked.map((d) => d.user_id));
  const funnel: FunnelStep[] = [
    { id: "signup", title: L("Регистрация", "Тіркелу", "Signed up"), n: users.length },
    { id: "onboarded", title: L("Заполнили профиль", "Профильді толтырды", "Completed onboarding"), n: users.filter((u) => u.onboarded).length },
    { id: "deal", title: L("Создали сделку", "Мәміле құрды", "Created a deal"), n: usersWith((id) => dealUsers.has(id)) },
    { id: "checked", title: L("Проверили сделку", "Мәмілені тексерді", "Checked a deal"), n: usersWith((id) => checkedUsers.has(id)) },
    { id: "package", title: L("Скачали пакет", "Пакетті жүктеді", "Downloaded a package"), n: activated.length },
    { id: "paid", title: L("Оплатили", "Төледі", "Paid"), n: paidUsers.size },
  ];

  const bySource = new Map<string, SourceRow>();
  for (const u of users) {
    const key = u.source || "";
    const row = bySource.get(key) ?? { source: key, signups: 0, activated: 0, paid: 0 };
    row.signups++;
    if (firstDocs.has(u.id)) row.activated++;
    if (paidUsers.has(u.id)) row.paid++;
    bySource.set(key, row);
  }
  const sources = [...bySource.values()].sort((a, b) => b.signups - a.signups);
  return { kpis, funnel, sources };
}

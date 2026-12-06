// Research data for the pilot: the in-product usability survey (SUS + NPS), the outcome of a finished deal,
// and the administrators' success-metrics page computed from them and from product usage.
import { Hono, type Context } from "hono";
import { computeMetrics, sanitizeOutcome, susScore, type Outcome } from "../../shared/metrics";
import type { RiskLevel } from "../../shared/types";
import type { AppEnv } from "../env";
import { requireAdmin } from "../lib/admin";
import { requireAuth } from "../lib/auth";
import { ApiError, readJson, str, uid } from "../lib/http";

/** Lawyer fee per contract package used for the cost-saving estimate (market research: 50–150 thousand KZT). */
export const LAWYER_FEE_KZT = 50_000;

export const feedback = new Hono<AppEnv>();
feedback.use("*", requireAuth);

/** Is the survey due? After the first downloaded package, once per user. */
feedback.get("/survey", async (c) => {
  const user = c.get("user");
  const [done, docs] = await Promise.all([
    c.env.DB.prepare("SELECT created_at FROM feedback WHERE user_id = ? AND kind = 'survey'").bind(user.id).first<{ created_at: string }>(),
    c.env.DB.prepare("SELECT COUNT(*) AS n FROM deal_events e JOIN deals d ON d.id = e.deal_id WHERE d.user_id = ? AND e.kind = 'docs'").bind(user.id).first<{ n: number }>(),
  ]);
  return c.json({ done: Boolean(done), done_at: done?.created_at ?? null, eligible: (docs?.n ?? 0) > 0 });
});

feedback.post("/survey", async (c) => {
  const user = c.get("user");
  const body = await readJson(c);
  const answers = Array.isArray(body.answers) ? body.answers.map(Number) : [];
  const sus = susScore(answers);
  const nps = Number(body.nps);
  if (sus === null || !Number.isInteger(nps) || nps < 0 || nps > 10) throw new ApiError(422, "validation", { survey: "incomplete" });
  const exists = await c.env.DB.prepare("SELECT id FROM feedback WHERE user_id = ? AND kind = 'survey'").bind(user.id).first();
  if (exists) throw new ApiError(409, "survey_done");
  await c.env.DB.prepare("INSERT INTO feedback (id, user_id, kind, sus, nps, answers_json, comment) VALUES (?, ?, 'survey', ?, ?, ?, ?)")
    .bind(uid(), user.id, sus, nps, JSON.stringify(answers), str(body.comment, 2000)).run();
  return c.json({ ok: true, sus }, 201);
});

async function ownDeal(c: Context<AppEnv>, id: string) {
  const d = await c.env.DB.prepare("SELECT id, status FROM deals WHERE id = ? AND user_id = ?").bind(id, c.get("user").id).first<{ id: string; status: string }>();
  if (!d) throw new ApiError(404, "not_found");
  return d;
}

feedback.get("/outcome/:dealId", async (c) => {
  const d = await ownDeal(c, c.req.param("dealId"));
  const row = await c.env.DB.prepare("SELECT answers_json, comment, created_at FROM feedback WHERE deal_id = ? AND kind = 'outcome'").bind(d.id).first<{ answers_json: string; comment: string; created_at: string }>();
  return c.json({ outcome: row ? { ...(JSON.parse(row.answers_json) as Outcome), comment: row.comment, created_at: row.created_at } : null });
});

/** Outcome of a deal whose documents were issued (active or closed). Re-saving replaces it. */
feedback.put("/outcome/:dealId", async (c) => {
  const d = await ownDeal(c, c.req.param("dealId"));
  if (d.status !== "active" && d.status !== "closed") throw new ApiError(409, "deal_not_active");
  const body = await readJson(c);
  const o = sanitizeOutcome(body);
  const db = c.env.DB;
  await db.batch([
    db.prepare("DELETE FROM feedback WHERE deal_id = ? AND kind = 'outcome'").bind(d.id),
    db.prepare("INSERT INTO feedback (id, user_id, kind, deal_id, answers_json, comment) VALUES (?, ?, 'outcome', ?, ?, ?)")
      .bind(uid(), c.get("user").id, d.id, JSON.stringify(o), str(body.comment, 2000)),
  ]);
  return c.json({ ok: true, outcome: o });
});

// ───────────────────────── administrator: success metrics ─────────────────────────

export const metrics = new Hono<AppEnv>();
metrics.use("*", requireAdmin);

const REAL = "u.login NOT LIKE '%@kelisim.demo'";

async function loadMetrics(db: D1Database) {
  const [users, deals, deadlines, a7, a30, surveys, outcomes, payments] = await Promise.all([
    db.prepare(`SELECT u.id, u.created_at, u.signup_source AS source, (u.onboarding_step >= 4 OR EXISTS (SELECT 1 FROM companies c WHERE c.user_id = u.id)) AS onboarded FROM users u WHERE ${REAL}`)
      .all<{ id: string; created_at: string; source: string; onboarded: number }>(),
    db.prepare(`SELECT d.user_id, d.created_at, d.risk, (SELECT MIN(e.ts) FROM deal_events e WHERE e.deal_id = d.id AND e.kind = 'docs') AS first_docs_at,
                       EXISTS (SELECT 1 FROM deal_events e WHERE e.deal_id = d.id AND e.kind = 'checked') AS checked
                  FROM deals d JOIN users u ON u.id = d.user_id WHERE ${REAL}`)
      .all<{ user_id: string; created_at: string; risk: RiskLevel | null; first_docs_at: string | null; checked: number }>(),
    db.prepare(`SELECT dl.due_date, dl.done_at FROM deadlines dl JOIN users u ON u.id = dl.user_id WHERE ${REAL}`).all<{ due_date: string; done_at: string | null }>(),
    activeUsers(db, 7),
    activeUsers(db, 30),
    db.prepare(`SELECT f.sus, f.nps FROM feedback f JOIN users u ON u.id = f.user_id WHERE f.kind = 'survey' AND ${REAL}`).all<{ sus: number | null; nps: number | null }>(),
    db.prepare(`SELECT f.answers_json FROM feedback f JOIN users u ON u.id = f.user_id WHERE f.kind = 'outcome' AND ${REAL}`).all<{ answers_json: string }>(),
    db.prepare(`SELECT o.user_id, o.price, COALESCE(o.done_at, o.updated_at) AS at FROM orders o JOIN users u ON u.id = o.user_id
                 WHERE o.status IN ('in_progress', 'done') AND o.price > 0 AND ${REAL}`).all<{ user_id: string; price: number; at: string }>(),
  ]);
  return computeMetrics({
    now: new Date(),
    users: users.results.map((u) => ({ id: u.id, created_at: u.created_at, source: u.source ?? "", onboarded: Boolean(u.onboarded) })),
    deals: deals.results.map((d) => ({ user_id: d.user_id, created_at: d.created_at, first_docs_at: d.first_docs_at, risk: d.risk, checked: Boolean(d.checked) })),
    deadlines: deadlines.results,
    active7: a7,
    active30: a30,
    surveys: surveys.results,
    outcomes: outcomes.results.map((o) => sanitizeOutcome(JSON.parse(o.answers_json))),
    payments: payments.results,
    lawyerFee: LAWYER_FEE_KZT,
  });
}

async function activeUsers(db: D1Database, days: number): Promise<string[]> {
  const since = `-${days} days`;
  const r = await db.prepare(
    `SELECT DISTINCT uid FROM (
       SELECT d.user_id AS uid FROM deal_events e JOIN deals d ON d.id = e.deal_id WHERE e.ts >= datetime('now', ?)
       UNION SELECT user_id FROM contract_reviews WHERE created_at >= datetime('now', ?)
       UNION SELECT user_id FROM orders WHERE created_at >= datetime('now', ?)
     ) JOIN users u ON u.id = uid WHERE ${REAL}`,
  ).bind(since, since, since).all<{ uid: string }>();
  return r.results.map((x) => x.uid);
}

metrics.get("/", async (c) => c.json(await loadMetrics(c.env.DB)));

/** The same KPIs as CSV for the report / spreadsheet. */
metrics.get("/csv", async (c) => {
  const m = await loadMetrics(c.env.DB);
  const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const rows = [["kpi", "value", "unit", "n", "target", "status"], ...m.kpis.map((k) => [k.title.en, k.value ?? "", k.unit, k.n, k.target ? `${k.target.op} ${k.target.value}` : "", k.status])];
  const funnel = [["funnel step", "users"], ...m.funnel.map((f) => [f.title.en, f.n])];
  const csv = [...rows, [], ...funnel].map((r) => r.map(esc).join(",")).join("\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="kelisim-metrics-${new Date().toISOString().slice(0, 10)}.csv"` } });
});

// Final-release UI: subscription purchase, the usability survey, the deal-outcome form and the
// sign-up source capture used for pilot analysis.
import { ClipboardCheck, MessageSquareHeart } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { activatePlan, PERIODS, PLAN_MONTHLY, PLAN_TITLE, planPrice, type PaidPlan, type Period, type Plan } from "../../shared/plans";
import { formatTenge } from "../../shared/services";
import type { Outcome, SupplierIssue } from "../../shared/metrics";
import { api, HttpError, type Order } from "../api";
import { useAuth } from "../auth";
import { loc, useT } from "../i18n";
import { useF, type FKey } from "../i18n.final";
import { dmy } from "../lib/format";
import { PricingCards } from "../pages/Public";
import { Field, Modal, useUi } from "./ui";

// ───────────────────────── sign-up source ─────────────────────────

const SOURCE_KEY = "kls_source";

/** Remembers ?ref= / ?utm_source= from the first visit, so the sign-up can be attributed to a pilot channel. */
export function captureSource() {
  try {
    const p = new URLSearchParams(location.search);
    const src = (p.get("ref") || p.get("utm_source") || "").toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 40);
    if (src && !localStorage.getItem(SOURCE_KEY)) localStorage.setItem(SOURCE_KEY, src);
  } catch {
    /* storage unavailable */
  }
}
export function signupSource(): string {
  try {
    return localStorage.getItem(SOURCE_KEY) ?? "";
  } catch {
    return "";
  }
}

// ───────────────────────── subscriptions ─────────────────────────

function Checkout({ plan, onClose }: { plan: PaidPlan; onClose: () => void }) {
  const f = useF();
  const { lang } = useT();
  const { me } = useAuth();
  const { toast } = useUi();
  const nav = useNavigate();
  const [months, setMonths] = useState<Period>(1);
  const [busy, setBusy] = useState(false);
  const running = me && me.plan !== "free" && me.plan !== plan && me.plan_expires_at;
  const preview = me ? activatePlan({ plan: me.plan, expiresAt: me.plan_expires_at ?? null }, plan, months) : null;
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ order: Order }>("/orders/plan", { plan, months });
      toast(f("bill.created", { n: r.order.number }));
      nav(`/app/services?order=${r.order.id}`);
    } catch {
      setBusy(false);
      toast(lang === "en" ? "Something went wrong" : "Что-то пошло не так", "err");
    }
  };
  return (
    <Modal title={f("bill.title", { plan: loc(PLAN_TITLE[plan], lang) })} onClose={onClose}>
      <div className="label mb-8">{f("bill.period")}</div>
      <div className="period-opts mb-16" role="radiogroup" aria-label={f("bill.period")}>
        {PERIODS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={months === m} className={months === m ? "on" : ""} onClick={() => setMonths(m)}>
            <span className="small muted">{f(`bill.m${m}` as FKey)}</span>
            <b>{formatTenge(planPrice(plan, m))}</b>
            <span className="small muted">{formatTenge(Math.round(planPrice(plan, m) / m))} / {lang === "en" ? "mo" : lang === "kk" ? "ай" : "мес"}</span>
          </button>
        ))}
      </div>
      <div className="row mb-16" style={{ justifyContent: "space-between" }}>
        <span>{f("bill.total")}</span><b style={{ fontSize: 22 }}>{formatTenge(planPrice(plan, months))}</b>
      </div>
      {preview && <p className="small mb-8">{f("bill.until", { plan: loc(PLAN_TITLE[plan], lang), date: dmy(preview.expiresAt) })}</p>}
      {running && <p className="small muted mb-8">{f("bill.carry")}</p>}
      <p className="small muted mb-16">{f("bill.how")}</p>
      <button className="btn btn-primary btn-block" disabled={busy} onClick={submit}>{f("bill.submit")}</button>
    </Modal>
  );
}

/** Settings → Plan: current plan with its end date, pending payment and the plan cards. */
export function PlanPanel() {
  const f = useF();
  const { t, lang } = useT();
  const { me, refresh } = useAuth();
  const { toast, confirm } = useUi();
  const nav = useNavigate();
  const [buy, setBuy] = useState<PaidPlan | null>(null);
  const [pending, setPending] = useState<Order | null>(null);
  useEffect(() => {
    api.get<{ orders: Order[] }>("/orders").then((r) => setPending(r.orders.find((o) => o.service.startsWith("plan_") && (o.status === "awaiting_payment" || o.status === "payment_reported")) ?? null)).catch(() => {});
  }, []);
  if (!me) return null;
  const select = async (p: Plan) => {
    if (p === "free") {
      if (!(await confirm({ title: t("set.planDownQ", { plan: t("plan.free") }), text: t("set.planDownT") }))) return;
      await api.patch("/account/me", { plan: "free" });
      await refresh();
      toast(t("plan.changed"));
      return;
    }
    if (me.is_demo) {
      await api.patch("/account/me", { plan: p });
      await refresh();
      toast(t("plan.changed"));
      return;
    }
    setBuy(p);
  };
  const title = loc(PLAN_TITLE[me.plan], lang);
  return (
    <>
      <div className="card mb-24 plan-status">
        <div>
          <div className="caps">{t("shell.plan")}</div>
          <h3 className="mt-8">{me.plan === "free" ? title : me.plan_expires_at ? f("bill.until", { plan: title, date: dmy(me.plan_expires_at) }) : f("bill.noExpiry", { plan: title })}</h3>
          {me.is_demo && <p className="small muted mt-8">{f("bill.demoNote")}</p>}
          {pending && <p className="small mt-8" style={{ color: "var(--warn)" }}>{f("bill.pending", { n: pending.number })}</p>}
        </div>
        <div className="row">
          {pending && <button className="btn btn-secondary btn-sm" onClick={() => nav(`/app/services?order=${pending.id}`)}>{f("bill.openOrder")}</button>}
          {me.plan !== "free" && me.plan_expires_at && !me.is_demo && <button className="btn btn-primary btn-sm" onClick={() => setBuy(me.plan as PaidPlan)}>{f("bill.renew")}</button>}
        </div>
      </div>
      <PricingCards current={me.plan} onSelect={select} />
      {buy && <Checkout plan={buy} onClose={() => setBuy(null)} />}
    </>
  );
}

/** Title of an order: a service, or a subscription "Pro plan for 3 mo.". */
export function usePlanOrderTitle() {
  const f = useF();
  const { lang } = useT();
  return (o: Pick<Order, "service" | "details">): string | null => {
    if (o.service !== "plan_basic" && o.service !== "plan_pro") return null;
    const plan = o.service === "plan_pro" ? "pro" : "basic";
    return f("bill.orderTitle", { plan: loc(PLAN_TITLE[plan], lang), m: o.details.months ?? "1" });
  };
}

export const monthlyPrice = (p: PaidPlan) => PLAN_MONTHLY[p];

// ───────────────────────── usability survey (SUS + NPS) ─────────────────────────

const DISMISS_KEY = "kls_survey_later";

export function SurveyCard() {
  const f = useF();
  const { me } = useAuth();
  const [state, setState] = useState<{ done: boolean; eligible: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(() => {
    try { return Number(localStorage.getItem(DISMISS_KEY) ?? 0) > Date.now(); } catch { return false; }
  });
  useEffect(() => { api.get<{ done: boolean; eligible: boolean }>("/feedback/survey").then(setState).catch(() => {}); }, []);
  if (!state || state.done || !state.eligible || hidden || me?.is_demo) return null;
  const later = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 3 * 86_400_000)); } catch { /* ignore */ }
    setHidden(true);
  };
  return (
    <>
      <div className="card mb-24 survey-cta">
        <div className="row" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
          <MessageSquareHeart size={28} style={{ color: "var(--indigo)", flex: "none" }} />
          <div>
            <h3>{f("sv.cta.h")}</h3>
            <p className="small muted mt-8">{f("sv.cta.t")}</p>
          </div>
        </div>
        <div className="row">
          <button className="btn btn-ghost btn-sm" onClick={later}>{f("sv.cta.later")}</button>
          <button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>{f("sv.cta.go")}</button>
        </div>
      </div>
      {open && <SurveyModal onClose={() => setOpen(false)} onDone={() => { setOpen(false); setState({ done: true, eligible: true }); }} />}
    </>
  );
}

export function SurveyModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const f = useF();
  const { toast } = useUi();
  const [answers, setAnswers] = useState<(number | null)[]>(Array(10).fill(null));
  const [nps, setNps] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [err, setErr] = useState(false);
  const send = async () => {
    if (answers.some((a) => a === null) || nps === null) { setErr(true); return; }
    try {
      await api.post("/feedback/survey", { answers, nps, comment });
      toast(f("sv.thanks"));
      onDone();
    } catch (e) {
      if (e instanceof HttpError && e.code === "survey_done") onDone();
      else setErr(true);
    }
  };
  return (
    <Modal title={f("sv.title")} onClose={onClose} wide>
      <p className="small muted mb-8">{f("sv.scale")}</p>
      {answers.map((a, i) => (
        <div className="likert" key={i}>
          <span>{i + 1}. {f(`sv.q${i + 1}` as FKey)}</span>
          <div className="likert-opts" role="radiogroup" aria-label={f(`sv.q${i + 1}` as FKey)}>
            {[1, 2, 3, 4, 5].map((v) => (
              <button key={v} type="button" role="radio" aria-checked={a === v} className={a === v ? "on" : ""} onClick={() => setAnswers(answers.map((x, k) => (k === i ? v : x)))}>{v}</button>
            ))}
          </div>
        </div>
      ))}
      <div className="mt-16">
        <div className="label mb-8">{f("sv.nps")}</div>
        <div className="nps-opts" role="radiogroup" aria-label="NPS">
          {Array.from({ length: 11 }, (_, v) => (
            <button key={v} type="button" role="radio" aria-checked={nps === v} className={nps === v ? "on" : ""} onClick={() => setNps(v)}>{v}</button>
          ))}
        </div>
      </div>
      <Field label={f("sv.comment")}><textarea className="textarea" aria-label={f("sv.comment")} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
      {err && <div className="alert alert-error mb-16" role="alert">{f("sv.missing")}</div>}
      <button className="btn btn-primary btn-block" onClick={send}>{f("sv.send")}</button>
    </Modal>
  );
}

// ───────────────────────── deal outcome ─────────────────────────

type OutcomeForm = Outcome & { comment: string };
const EMPTY_OUTCOME: OutcomeForm = { bank_questions: false, payment_blocked: false, supplier: "none", customs_problem: false, money_lost: false, hours_saved: null, comment: "" };

export function OutcomeCard({ dealId, closed }: { dealId: string; closed: boolean }) {
  const f = useF();
  const { toast } = useUi();
  const [saved, setSaved] = useState<(OutcomeForm & { created_at: string }) | null | undefined>(undefined);
  const [form, setForm] = useState<OutcomeForm>(EMPTY_OUTCOME);
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(closed);
  useEffect(() => {
    api.get<{ outcome: (OutcomeForm & { created_at: string }) | null }>(`/feedback/outcome/${dealId}`).then((r) => {
      setSaved(r.outcome);
      if (r.outcome) setForm({ ...EMPTY_OUTCOME, ...r.outcome });
    }).catch(() => setSaved(null));
  }, [dealId]);
  if (saved === undefined) return null;
  const save = async () => {
    await api.put(`/feedback/outcome/${dealId}`, form);
    toast(f("oc.saved"));
    setSaved({ ...form, created_at: new Date().toISOString() });
    setEditing(false);
  };
  const box = (k: "bank_questions" | "payment_blocked" | "customs_problem" | "money_lost", label: FKey) => (
    <label className="check"><input type="checkbox" checked={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.checked })} /><span>{f(label)}</span></label>
  );
  if (saved && !editing) {
    return (
      <div className="card mb-24 survey-cta">
        <div className="row"><ClipboardCheck size={22} style={{ color: "var(--mint-strong)" }} /><b>{f("oc.done", { date: dmy(saved.created_at) })}</b></div>
        <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>{f("oc.edit")}</button>
      </div>
    );
  }
  if (!open) {
    return (
      <div className="card mb-24 survey-cta">
        <div><h3>{f("oc.h")}</h3><p className="small muted mt-8">{f("oc.t")}</p></div>
        <button className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>{f("oc.save")}</button>
      </div>
    );
  }
  return (
    <div className="card mb-24" id="outcome">
      <h2>{f("oc.h")}</h2>
      <p className="small muted mt-8 mb-16">{f("oc.t")}</p>
      <div className="outcome-grid">
        {box("bank_questions", "oc.bank")}
        {box("payment_blocked", "oc.blocked")}
        <Field label={f("oc.supplier")}>
          <select className="select" aria-label={f("oc.supplier")} value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value as SupplierIssue })}>
            {(["none", "delay", "defect", "nondelivery"] as const).map((s) => <option key={s} value={s}>{f(`oc.s.${s}` as FKey)}</option>)}
          </select>
        </Field>
        {box("customs_problem", "oc.customs")}
        {box("money_lost", "oc.loss")}
        <Field label={f("oc.hours")}>
          <input className="input" inputMode="decimal" aria-label={f("oc.hours")} style={{ maxWidth: 160 }} value={form.hours_saved ?? ""} onChange={(e) => setForm({ ...form, hours_saved: e.target.value === "" ? null : Number(e.target.value.replace(",", ".")) })} />
        </Field>
        <Field label={f("oc.comment")}><textarea className="textarea" aria-label={f("oc.comment")} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} /></Field>
      </div>
      <button className="btn btn-primary" onClick={save}>{f("oc.save")}</button>
    </div>
  );
}

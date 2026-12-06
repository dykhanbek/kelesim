import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import type { ReviewResult } from "../../shared/contract-review";
import { formatTenge, NEXT_STATUSES, ORDER_STATUSES, serviceById, STATUS_LABEL, type OrderStatus } from "../../shared/services";
import { api, HttpError, type Order } from "../api";
import { useAuth } from "../auth";
import { FindingCard } from "../components/ReviewView";
import { Field, Loading, Modal, useUi } from "../components/ui";
import { loc, useT } from "../i18n";
import { useS } from "../i18n.services";
import { dmy } from "../lib/format";
import { STATUS_BADGE } from "./Services";
import { usePlanOrderTitle } from "../components/Final";
import { useF } from "../i18n.final";
import type { Kpi, Metrics } from "../../shared/metrics";

type AdminOrder = Order & { admin_note: string; user_login: string; user_name: string; company: string | null };
interface Detail {
  order: AdminOrder;
  review: { filename: string; text: string; score: number; risk: string; result: ReviewResult } | null;
  deal: { number: string; amount: number; currency: string; counterparty: { name: string; country: string } } | null;
  events: { ts: string; status: OrderStatus; note: string }[];
}
interface Stats { users: number; verified: number; deals: number; reviews: number; orders: number; paid: number; revenue: number; users_week: number }

function OrderModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { t, lang } = useT();
  const s = useS();
  const f = useF();
  const orderTitle = usePlanOrderTitle();
  const { toast } = useUi();
  const [d, setD] = useState<Detail | null>(null);
  const [form, setForm] = useState({ result_text: "", result_url: "", admin_note: "", price: "" });
  const [error, setError] = useState("");

  const load = () => api.get<Detail>(`/admin/orders/${id}`).then((r) => {
    setD(r);
    setForm({ result_text: r.order.result_text, result_url: r.order.result_url, admin_note: r.order.admin_note, price: r.order.price === null ? "" : String(r.order.price) });
  }).catch(onClose);
  useEffect(() => { void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (status?: OrderStatus) => {
    setError("");
    try {
      await api.patch(`/admin/orders/${id}`, { ...form, price: form.price.trim() === "" ? null : Number(form.price.replace(/\s/g, "")), ...(status ? { status } : {}) });
      toast(t("common.saved"));
      onChanged();
      await load();
    } catch (e) {
      const field = e instanceof HttpError ? e.details?.field : "";
      setError(field === "result" ? s("ad.needResult") : field === "result_url" ? s("ad.badUrl") : t("common.error"));
    }
  };
  if (!d) return <Modal title="…" onClose={onClose} wide><Loading variant="inline" /></Modal>;
  const o = d.order;
  const sv = serviceById(o.service);
  const planTitle = orderTitle(o);
  const isPlan = planTitle !== null;
  const activate = async () => {
    setError("");
    try {
      const r = await api.post<{ expires_at: string }>(`/admin/orders/${id}/activate`);
      toast(f("bill.activated", { date: dmy(r.expires_at) }));
      onChanged();
      await load();
    } catch {
      setError(t("common.error"));
    }
  };
  return (
    <Modal title={`${o.number} · ${planTitle ?? (sv ? loc(sv.title, lang) : o.service)}`} onClose={onClose} wide>
      <div className="row mb-16">
        <span className={`badge ${STATUS_BADGE[o.status]}`}>{loc(STATUS_LABEL[o.status], lang)}</span>
        <span className="muted small">{dmy(o.created_at)}</span>
      </div>
      <div className="admin-grid">
        <div>
          <h4>{s("ad.client")}</h4>
          <p>{o.user_name || "—"} · {o.user_login}{o.company ? ` · ${o.company}` : ""}</p>
          <p><span className="muted">{s("ad.contact")}:</span> <b>{o.contact}</b></p>
          <h4 className="mt-16">{s("ad.details")}</h4>
          {sv?.fields.filter((f) => o.details[f.key]).map((f) => <p key={f.key}><span className="muted">{loc(f.label, lang)}:</span> {o.details[f.key]}</p>)}
          {d.deal && <p><span className="muted">{s("sv.deal")}:</span> {d.deal.number} · {d.deal.counterparty?.name} · {d.deal.amount} {d.deal.currency}</p>}
          <h4 className="mt-16">{s("ad.history")}</h4>
          <ul className="timeline">{d.events.map((e, i) => <li key={i}><span className="muted small">{e.ts.replace("T", " ").slice(0, 16)}</span><span>{loc(STATUS_LABEL[e.status], lang)}{e.note ? ` · ${e.note}` : ""}</span></li>)}</ul>
        </div>
        <div>
          <Field label={s("ad.price")}><input className="input" inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label={s("ad.result")}><textarea className="textarea" style={{ minHeight: 140 }} value={form.result_text} placeholder={s("ad.resultPh")} onChange={(e) => setForm({ ...form, result_text: e.target.value })} /></Field>
          <Field label={s("ad.resultUrl")}><input className="input" value={form.result_url} onChange={(e) => setForm({ ...form, result_url: e.target.value })} /></Field>
          <Field label={s("ad.note")}><textarea className="textarea" value={form.admin_note} onChange={(e) => setForm({ ...form, admin_note: e.target.value })} /></Field>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          {isPlan && (o.status === "awaiting_payment" || o.status === "payment_reported") && (
            <button className="btn btn-primary btn-block mb-16" onClick={activate}>{f("bill.activate")}</button>
          )}
          <div className="row">
            <button className="btn btn-secondary btn-sm" onClick={() => save()}>{t("common.save")}</button>
            {NEXT_STATUSES[o.status].filter((n) => !isPlan || n === "cancelled").map((n) => (
              <button key={n} className={`btn btn-sm ${n === "cancelled" ? "btn-ghost" : "btn-primary"}`} onClick={() => save(n)}>→ {loc(STATUS_LABEL[n], lang)}</button>
            ))}
          </div>
        </div>
      </div>
      {d.review && (
        <details className="mt-24">
          <summary><b>{s("ad.contractText")}</b> · {d.review.filename || s("cr.untitled")} · {s("ad.autoReview", { n: d.review.score })}</summary>
          <div className="findings mt-16">{d.review.result.findings.filter((f) => f.sev !== "ok").map((f) => <FindingCard key={f.id} f={f} />)}</div>
          <pre className="letter mt-16" style={{ maxHeight: 420 }}>{d.review.text}</pre>
        </details>
      )}
    </Modal>
  );
}

export function AdminPage() {
  const { t, lang } = useT();
  const s = useS();
  const f = useF();
  const orderTitle = usePlanOrderTitle();
  const { me } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [orders, setOrders] = useState<AdminOrder[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [filter, setFilter] = useState<OrderStatus | "">("");
  const open = sp.get("order");
  const view = sp.get("view") === "metrics" ? "metrics" : "orders";

  const load = () => {
    api.get<{ orders: AdminOrder[] }>(`/admin/orders${filter ? `?status=${filter}` : ""}`).then((r) => setOrders(r.orders)).catch(() => setOrders([]));
    api.get<Stats>("/admin/stats").then(setStats).catch(() => {});
  };
  useEffect(load, [filter]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me?.is_admin) return <Navigate to="/app" replace />;

  return (
    <>
      <div className="crumbs">{t("shell.account")} / {s("nav.admin")}</div>
      <h1 className="mb-16">{s("ad.title")}</h1>
      <div className="tabs admin-tabs" role="tablist">
        <button role="tab" aria-selected={view === "orders"} className={view === "orders" ? "on" : ""} onClick={() => setSp({})}>{f("m.tab.orders")}</button>
        <button role="tab" aria-selected={view === "metrics"} className={view === "metrics" ? "on" : ""} onClick={() => setSp({ view: "metrics" })}>{f("m.tab.metrics")}</button>
      </div>
      {view === "metrics" ? <MetricsView /> : <>
      {stats && (
        <div className="stats stats-4">
          <div className="card stat"><div className="label">{s("ad.users")}</div><div className="value">{stats.users}</div><div className="muted small">{s("ad.usersWeek", { n: stats.users_week })}</div></div>
          <div className="card stat"><div className="label">{s("ad.deals")}</div><div className="value">{stats.deals}</div></div>
          <div className="card stat"><div className="label">{s("ad.reviews")}</div><div className="value">{stats.reviews}</div></div>
          <div className="card stat card-mint"><div className="label">{s("ad.revenue")}</div><div className="value">{formatTenge(stats.revenue)}</div><div className="muted small">{s("ad.paidOrders", { n: stats.paid })}</div></div>
        </div>
      )}
      <div className="card">
        <div className="filters mb-16">
          <select className="select" value={filter} onChange={(e) => setFilter(e.target.value as OrderStatus | "")} aria-label={s("ad.status")}>
            <option value="">{s("ad.all")}</option>
            {ORDER_STATUSES.map((st) => <option key={st} value={st}>{loc(STATUS_LABEL[st], lang)}</option>)}
          </select>
        </div>
        {orders === null ? <Loading variant="inline" /> : orders.length === 0 ? <p className="muted">{s("ad.empty")}</p> : (
          <table className="table responsive">
            <thead><tr><th>№</th><th>{s("ad.service")}</th><th>{s("ad.client")}</th><th>{s("ad.price")}</th><th>{s("ad.status")}</th><th>{s("ad.created")}</th></tr></thead>
            <tbody>
              {orders.map((o) => {
                const sv = serviceById(o.service);
                const pt = orderTitle(o);
                return (
                  <tr key={o.id} className="clickable" onClick={() => setSp({ order: o.id })}>
                    <td><b style={{ fontWeight: 500 }}>{o.number}</b></td>
                    <td>{pt ?? (sv ? loc(sv.title, lang) : o.service)}</td>
                    <td>{o.user_name || o.user_login}<span className="muted small m-block"> {o.contact}</span></td>
                    <td className="m-num">{o.price === null ? "—" : formatTenge(o.price)}</td>
                    <td className="m-inline"><span className={`badge ${STATUS_BADGE[o.status]}`}>{loc(STATUS_LABEL[o.status], lang)}</span></td>
                    <td className="muted small m-inline">{dmy(o.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      </>}
      {open && <OrderModal id={open} onClose={() => setSp({})} onChanged={load} />}
    </>
  );
}

function fmtKpi(k: Kpi, lang: string): string {
  if (k.value === null) return "—";
  const n = k.value.toLocaleString(lang === "en" ? "en-US" : "ru-RU");
  return k.unit === "%" ? `${n}%` : k.unit === "min" ? `${n} ${lang === "en" ? "min" : "мин"}` : k.unit === "h" ? `${n} ${lang === "en" ? "h" : "ч"}` : k.unit === "kzt" ? formatTenge(k.value) : n;
}

/** Success metrics of the pilot: KPI cards with targets, the funnel and acquisition channels. */
function MetricsView() {
  const { lang } = useT();
  const f = useF();
  const [m, setM] = useState<Metrics | null>(null);
  useEffect(() => { api.get<Metrics>("/admin/metrics").then(setM).catch(() => setM(null)); }, []);
  if (!m) return <Loading variant="inline" />;
  const top = m.funnel[0]?.n || 1;
  return (
    <>
      <div className="row mb-16" style={{ justifyContent: "space-between" }}>
        <p className="muted">{f("m.sub")}</p>
        <a className="btn btn-secondary btn-sm" href="/api/admin/metrics/csv">{f("m.export")}</a>
      </div>
      <div className="kpi-grid mb-24">
        {m.kpis.map((k) => (
          <div key={k.id} className={`card kpi st-${k.status}`}>
            <div className="label">{loc(k.title, lang)}</div>
            <div className="value">{fmtKpi(k, lang)}</div>
            <div className="meta"><span>{k.target ? f("m.target", { t: `${k.target.op === ">=" ? "≥" : "≤"} ${fmtKpi({ ...k, value: k.target.value }, lang)}` }) : ""}</span><span>{k.value === null ? f("m.noData") : f("m.n", { n: k.n })}</span></div>
            <div className="small muted">{loc(k.hint, lang)}</div>
          </div>
        ))}
      </div>
      <div className="two-col">
        <div className="card">
          <h3 className="mb-16">{f("m.funnel")}</h3>
          {m.funnel.map((s) => (
            <div className="funnel-row" key={s.id}>
              <span>{loc(s.title, lang)}</span>
              <div className="bar"><span style={{ width: `${(s.n / top) * 100}%` }} /></div>
              <b style={{ textAlign: "right" }}>{s.n}</b>
            </div>
          ))}
        </div>
        <div className="card">
          <h3 className="mb-16">{f("m.sources")}</h3>
          <table className="table">
            <thead><tr><th>{f("m.source")}</th><th>{f("m.signups")}</th><th>{f("m.activated")}</th><th>{f("m.paid")}</th></tr></thead>
            <tbody>{m.sources.map((r) => <tr key={r.source}><td>{r.source || f("m.direct")}</td><td>{r.signups}</td><td>{r.activated}</td><td>{r.paid}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </>
  );
}

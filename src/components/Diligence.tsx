// Supplier due-diligence inputs: registration code + business scope, guided checks in official
// Chinese registers, and who receives the payment. Used in the deal wizard and on the Readiness tab.
import { Check, ExternalLink, Search, Undo2 } from "lucide-react";
import { Link } from "react-router-dom";
import { COUNTRIES } from "../../shared/countries";
import { DILIGENCE, diligenceSummary } from "../../shared/diligence";
import { normalizeUscc, parseUscc } from "../../shared/uscc";
import type { CounterpartyInput, DealPayment, DiligenceAnswer, DiligenceKey } from "../../shared/types";
import { loc, useT } from "../i18n";
import { useF } from "../i18n.final";
import { Field } from "./ui";

export const EMPTY_PAYMENT: DealPayment = { beneficiary: "supplier", beneficiary_name: "", bank_country: "" };

/** USCC with live validation + business scope. */
export function RegistrationFields({ cp, onChange }: { cp: CounterpartyInput; onChange: (p: Partial<CounterpartyInput>) => void }) {
  const f = useF();
  const { lang } = useT();
  const cn = (cp.country || "").toUpperCase() === "CN";
  const code = normalizeUscc(cp.reg_code ?? "");
  const info = cn && code ? parseUscc(code) : null;
  const place = info?.valid ? [info.city, info.province].filter(Boolean).map((p) => (lang === "en" ? p!.en : p!.ru)).filter((x, i, a) => a.indexOf(x) === i).join(", ") : "";
  return (
    <>
      <Field
        label={<>{cn ? f("dd.code") : f("dd.codeOther")} <span className="small muted">({lang === "en" ? "recommended" : lang === "kk" ? "ұсынылады" : "рекомендуется"})</span></>}
        hint={cn ? f("dd.codeHint") : undefined}
        error={info && !info.valid ? (info.error === "length" ? f("dd.codeLen", { n: code.length }) : f("dd.codeBad")) : undefined}
      >
        <div className="input-with-badge">
          <input className={`input mono ${info && !info.valid ? "err" : ""}`} value={cp.reg_code ?? ""} placeholder={cn ? "91440101MA5CKL3T29" : ""} maxLength={40}
            onChange={(e) => onChange({ reg_code: e.target.value })} aria-label={cn ? f("dd.code") : f("dd.codeOther")} />
          {info?.valid && <span className="badge badge-green"><Check size={12} />{f("dd.codeOk", { place: place || info.division || "" })}</span>}
        </div>
      </Field>
      <Field label={<>{f("dd.scope")} <span className="small muted">({lang === "en" ? "optional" : lang === "kk" ? "міндетті емес" : "необязательно"})</span></>} hint={f("dd.scopeHint")}>
        <textarea className="textarea" rows={3} value={cp.business_scope ?? ""} placeholder="纺织品、服装的生产与销售；货物进出口"
          onChange={(e) => onChange({ business_scope: e.target.value })} aria-label={f("dd.scope")} />
      </Field>
    </>
  );
}

/** Five official Chinese registers with "nothing found / found" answers. */
export function RegisterChecks({ value, onChange, compact }: { value: Partial<Record<DiligenceKey, DiligenceAnswer>>; onChange: (v: Partial<Record<DiligenceKey, DiligenceAnswer>>) => void; compact?: boolean }) {
  const f = useF();
  const { lang } = useT();
  const s = diligenceSummary(value);
  const set = (k: DiligenceKey, a: DiligenceAnswer | null) => {
    const next = { ...value };
    if (a) next[k] = a;
    else delete next[k];
    onChange(next);
  };
  return (
    <div className="register-checks">
      {!compact && <p className="small muted mb-16">{f("dd.reg.sub")}</p>}
      <div className="caps mb-8">{f("dd.reg.progress", { n: s.done, t: s.total })}</div>
      {DILIGENCE.map((d) => {
        const a = value[d.key];
        return (
          <div className={`reg-item ${a ? `st-${a}` : ""}`} key={d.key}>
            <div className="reg-body">
              <div className="reg-title"><Search size={14} />{loc(d.title, lang)}</div>
              <div className="small muted">{loc(d.how, lang)}</div>
              <a className="small" href={d.url} target="_blank" rel="noreferrer noopener">{f("dd.reg.open")} · {d.url.replace("https://", "")} <ExternalLink size={12} /></a>
            </div>
            <div className="reg-actions">
              {a ? (
                <>
                  <span className={`badge ${a === "clear" ? "badge-green" : d.ifFound === "red" ? "badge-red" : "badge-yellow"}`}>{a === "clear" ? f("dd.reg.clear") : f("dd.reg.found")}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => set(d.key, null)} aria-label={f("dd.reg.reset")}><Undo2 size={14} /></button>
                </>
              ) : (
                <>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => set(d.key, "clear")}>{f("dd.reg.clear")}</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => set(d.key, "found")}>{f("dd.reg.found")}</button>
                </>
              )}
            </div>
          </div>
        );
      })}
      <p className="small muted mt-8">{f("dd.reg.service")} <Link to="/app/services?service=supplier_check">→</Link></p>
    </div>
  );
}

/** Beneficiary of the payment and the bank's country. */
export function PaymentEditor({ value, supplierCountry, onChange }: { value: DealPayment; supplierCountry: string; onChange: (v: DealPayment) => void }) {
  const f = useF();
  const { lang } = useT();
  const set = (p: Partial<DealPayment>) => onChange({ ...value, ...p });
  return (
    <div>
      <div className="mode-switch mb-16" role="radiogroup" aria-label={f("pay.title")}>
        <button type="button" role="radio" aria-checked={value.beneficiary === "supplier"} className={value.beneficiary === "supplier" ? "on" : ""} onClick={() => set({ beneficiary: "supplier" })}>{f("pay.supplier")}</button>
        <button type="button" role="radio" aria-checked={value.beneficiary === "third_party"} className={value.beneficiary === "third_party" ? "on" : ""} onClick={() => set({ beneficiary: "third_party" })}>{f("pay.third")}</button>
      </div>
      <div className="grid-2">
        {value.beneficiary === "third_party" && (
          <Field label={f("pay.thirdName")}>
            <input className="input" value={value.beneficiary_name} aria-label={f("pay.thirdName")} onChange={(e) => set({ beneficiary_name: e.target.value })} />
          </Field>
        )}
        <Field label={f("pay.bank")}>
          <select className="select" value={value.bank_country || supplierCountry} onChange={(e) => set({ bank_country: e.target.value })} aria-label={f("pay.bank")}>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c[lang]}</option>)}
          </select>
        </Field>
      </div>
    </div>
  );
}

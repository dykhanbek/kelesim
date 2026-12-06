// Thin fetch wrapper around the Worker JSON API.
import type { CheckItem, ComplianceResult, DealInput, DiligenceAnswer, DiligenceKey, RelatedParty, ScreeningResult } from "../shared/types";

export class HttpError extends Error {
  constructor(public status: number, public code: string, public details: any) {
    super(code);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${url}`, {
    method,
    credentials: "same-origin",
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status, data.error ?? "error", data.details);
  return data as T;
}

/** multipart upload (proof files) */
async function upload<T>(url: string, file: File): Promise<T> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`/api${url}`, { method: "POST", credentials: "same-origin", body: fd });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status, data.error ?? "error", data.details);
  return data as T;
}

export const api = {
  upload,
  get: <T = any>(url: string) => request<T>("GET", url),
  post: <T = any>(url: string, body: unknown = {}) => request<T>("POST", url, body),
  put: <T = any>(url: string, body: unknown) => request<T>("PUT", url, body),
  patch: <T = any>(url: string, body: unknown) => request<T>("PATCH", url, body),
  del: <T = any>(url: string, body?: unknown) => request<T>("DELETE", url, body),
};

// ── Shared response shapes ───────────────────────────────
export interface Me {
  id: string;
  login: string;
  name: string;
  lang: "ru" | "en" | "kk";
  plan: "free" | "basic" | "pro";
  onboarding_step: number;
  telegram_connected: boolean;
  email: string | null;
  email_reminders: boolean;
  marketing_consent?: boolean;
  /** login (phone / email) confirmed */
  verified?: boolean;
  /** one-click demo account (pre-filled deals) */
  is_demo?: boolean;
  /** processes service orders (/app/admin) */
  is_admin?: boolean;
  /** last day of the paid plan; null = no end date */
  plan_expires_at?: string | null;
}

export interface DealSummary {
  id: string;
  number: string;
  status: "draft" | "checked" | "active" | "closed";
  risk: "green" | "yellow" | "red" | null;
  ucn: string;
  amount: number;
  currency: string;
  counterparty_id: string | null;
  counterparty_name: string;
  contract_type: string;
  lang_pair: string;
  docs_generated_at: string | null;
  created_at: string;
  updated_at: string;
  check?: { overall: string; ucn_required: boolean } | null;
}

export interface DealFull extends Omit<DealSummary, "check"> {
  data: DealInput;
  check: ComplianceResult | null;
  /** import checklist items ticked off by the user */
  checklist?: Record<string, "done" | "na">;
}

export interface Deadline {
  id: string;
  deal_id: string;
  kind: "ucn" | "payment" | "delivery" | "repatriation";
  due_date: string;
  done_at: string | null;
  proof_note: string;
  snoozed_until: string | null;
  deal_number?: string;
  counterparty_name?: string;
  files_count?: number;
  amount?: number;
  currency?: string;
}

export interface ProofFile {
  id: string;
  deadline_id: string;
  filename: string;
  size: number;
  content_type: string;
  created_at: string;
}

export interface Counterparty {
  id: string;
  name: string;
  name_local: string;
  country: string;
  address: string;
  bank_details: string;
  check_status: "green" | "yellow" | "red" | null;
  checked_at: string | null;
  check: (ScreeningResult & { ownership?: CheckItem | null }) | null;
  deals_count?: number;
  related?: RelatedParty[];
  reg_code?: string;
  business_scope?: string;
  diligence?: Partial<Record<DiligenceKey, DiligenceAnswer>>;
}

// ── Contract reviews and service orders ──────────────────
import type { ReviewResult } from "../shared/contract-review";
import type { OrderStatus, ServiceId } from "../shared/services";

export interface Review {
  id: string;
  deal_id: string | null;
  deal_number: string | null;
  filename: string;
  score: number;
  risk: "green" | "yellow" | "red";
  created_at: string;
  result: ReviewResult;
  text?: string;
}

export interface Order {
  id: string;
  number: string;
  /** a service id, or plan_basic / plan_pro for a subscription */
  service: ServiceId | "plan_basic" | "plan_pro";
  status: OrderStatus;
  price: number | null;
  deal_id: string | null;
  review_id: string | null;
  details: Record<string, string>;
  contact: string;
  result_text: string;
  result_url: string;
  created_at: string;
  updated_at: string;
  done_at: string | null;
}

export interface PaymentInfo {
  kaspi: string | null;
  recipient: string | null;
}

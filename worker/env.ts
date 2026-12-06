export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_URL: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** "off" disables the fictitious demo entries that are screened in addition to the real lists. */
  DEMO_SANCTIONS?: string;
  /** "on" only for local testing: show reset links / verification codes on screen. Never set in production. */
  DEV_SHOW_LINKS?: string;
  /** Email via Resend (optional). */
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  /** Comma-separated logins (email / phone) of administrators who process service orders. Secret. */
  ADMIN_LOGINS?: string;
  /** How customers pay for services: Kaspi number or card for a transfer, and the recipient's name as shown in Kaspi. */
  PAY_KASPI?: string;
  PAY_RECIPIENT?: string;
  /** Optional R2 bucket for proof files; without it files ≤ 1 MB are stored in D1. */
  PROOFS?: R2Bucket;
}

export interface UserRow {
  id: string;
  login: string;
  name: string;
  /** interface language; bots and emails use Russian for "kk" */
  lang: "ru" | "en" | "kk";
  plan: "free" | "basic" | "pro";
  onboarding_step: number;
  telegram_chat_id: string | null;
  telegram_link_code: string | null;
  email: string | null;
  email_reminders: number;
  created_at: string;
  terms_accepted_at: string | null;
  pd_consent_at: string | null;
  marketing_consent: number;
  marketing_consent_at: string | null;
  consent_version: string | null;
  verified_at: string | null;
  /** last day of the paid plan (inclusive); null = no expiry */
  plan_expires_at: string | null;
  signup_source: string;
}

export type AppEnv = { Bindings: Env; Variables: { user: UserRow } };

/** Free plan: document packages per calendar month. */
export const FREE_PACKAGES_PER_MONTH = 2;

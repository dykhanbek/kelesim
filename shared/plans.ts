// Subscription plans and their billing rules (pure functions, shared by the Worker, the UI and tests).
//
// Payment flow (no card acquiring in the MVP): the customer picks a plan and a period, gets an order
// with Kaspi transfer details, reports the payment; an administrator checks the transfer and activates
// the plan. A paid plan runs until `plan_expires_at` (inclusive) and then falls back to Free.
// ⚠️ Prices are launch defaults: change them here, the whole product reads this file.
import { addDays, diffDays, isIsoDate, todayKz } from "./dates";
import type { L10n } from "./types";

export type Plan = "free" | "basic" | "pro";
export type PaidPlan = Exclude<Plan, "free">;
export const PAID_PLANS: PaidPlan[] = ["basic", "pro"];

/** Monthly price in tenge. */
export const PLAN_MONTHLY: Record<PaidPlan, number> = { basic: 12_000, pro: 29_000 };

/** Billing periods in months and their discounts. */
export const PERIODS = [1, 3, 12] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_DISCOUNT: Record<Period, number> = { 1: 0, 3: 0.1, 12: 0.2 };

/** Days before expiry when the customer gets a renewal reminder. */
export const RENEWAL_REMINDER_DAYS = 3;

export const PLAN_TITLE: Record<Plan, L10n> = {
  free: { ru: "Free", en: "Free", kk: "Free" },
  basic: { ru: "Базовый", en: "Basic", kk: "Базалық" },
  pro: { ru: "Pro", en: "Pro", kk: "Pro" },
};

/** Order service id for a plan purchase (stored in orders.service). */
export const planService = (p: PaidPlan) => `plan_${p}` as const;
export const planFromService = (service: string): PaidPlan | null =>
  service === "plan_basic" ? "basic" : service === "plan_pro" ? "pro" : null;

export const isPeriod = (n: unknown): n is Period => typeof n === "number" && (PERIODS as readonly number[]).includes(n);

/** Price of a plan for a period, rounded to 100 tenge. */
export function planPrice(plan: PaidPlan, months: Period): number {
  return Math.round((PLAN_MONTHLY[plan] * months * (1 - PERIOD_DISCOUNT[months])) / 100) * 100;
}

/** Calendar months added to a YYYY-MM-DD date; the day is clamped to the end of a shorter month. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${String(nm + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/**
 * Plan that is actually in force. A paid plan with a past expiry date is Free.
 * A paid plan without an expiry date (demo accounts, plans set before billing existed) stays active.
 */
export function effectivePlan(plan: string, expiresAt: string | null | undefined, now: Date = new Date()): Plan {
  if (plan !== "basic" && plan !== "pro") return "free";
  if (expiresAt && isIsoDate(expiresAt) && expiresAt < todayKz(now)) return "free";
  return plan;
}

export interface Activation {
  plan: PaidPlan;
  /** last day of the paid period, inclusive */
  expiresAt: string;
  /** days carried over from the previous paid period */
  carriedDays: number;
}

/**
 * New plan state after a confirmed payment.
 * - Same plan still running → the new period is added after the current expiry date.
 * - Different paid plan still running → the unused days are converted at the monthly price ratio
 *   (10 unused Basic days ≈ 4 Pro days) and added to the new period, so no money is lost on upgrade.
 * - Nothing running → the period starts today.
 */
export function activatePlan(
  current: { plan: string; expiresAt: string | null },
  next: PaidPlan,
  months: Period,
  now: Date = new Date(),
): Activation {
  const today = todayKz(now);
  const running = effectivePlan(current.plan, current.expiresAt, now);
  const remaining = running !== "free" && current.expiresAt ? Math.max(0, diffDays(today, current.expiresAt) + 1) : 0;
  if (running === next && remaining > 0) {
    return { plan: next, expiresAt: addMonths(current.expiresAt as string, months), carriedDays: remaining };
  }
  const base = addDays(addMonths(today, months), -1);
  if (running !== "free" && remaining > 0) {
    const carried = Math.floor((remaining * PLAN_MONTHLY[running]) / PLAN_MONTHLY[next]);
    return { plan: next, expiresAt: addDays(base, carried), carriedDays: carried };
  }
  return { plan: next, expiresAt: base, carriedDays: 0 };
}

/** Days left including today (0 = expires today, negative = expired). */
export function daysLeft(expiresAt: string, now: Date = new Date()): number {
  return diffDays(todayKz(now), expiresAt);
}

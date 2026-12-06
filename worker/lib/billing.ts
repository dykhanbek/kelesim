// Daily subscription upkeep (cron): renewal reminders before the paid period ends and the switch back
// to Free after it. Reminders go to Telegram (if linked) and email (if set); each at most once per period.
import { addDays, todayKz } from "../../shared/dates";
import { PLAN_TITLE, RENEWAL_REMINDER_DAYS, type PaidPlan } from "../../shared/plans";
import type { Env } from "../env";
import { notifyUser } from "./admin";
import { sendEmail } from "./email";

export async function planMaintenance(env: Env, now: Date = new Date()): Promise<{ reminded: number; expired: number }> {
  const db = env.DB;
  const today = todayKz(now);
  const soon = addDays(today, RENEWAL_REMINDER_DAYS);
  const due = await db
    .prepare(
      `SELECT id, plan, plan_expires_at, email FROM users
        WHERE plan IN ('basic', 'pro') AND plan_expires_at IS NOT NULL AND plan_expires_at >= ? AND plan_expires_at <= ?
          AND (plan_reminded_on IS NULL OR plan_reminded_on < ?)`,
    )
    .bind(today, soon, addDays(today, -RENEWAL_REMINDER_DAYS))
    .all<{ id: string; plan: PaidPlan; plan_expires_at: string; email: string | null }>();
  for (const u of due.results) {
    const until = u.plan_expires_at.split("-").reverse().join(".");
    const text = `Kelisim · тариф «${PLAN_TITLE[u.plan].ru}» действует до ${until}. Продлите его, чтобы не потерять напоминания о сроках и безлимитные пакеты документов.`;
    await notifyUser(env, u.id, `${text}\n${env.APP_URL}/app/settings?tab=plan`);
    if (u.email) await sendEmail(env, u.email, `Тариф Kelisim действует до ${until}`, text, { label: "Продлить тариф", url: `${env.APP_URL}/app/settings?tab=plan` });
    await db.prepare("UPDATE users SET plan_reminded_on = ? WHERE id = ?").bind(today, u.id).run();
  }
  const expired = await db
    .prepare("SELECT id, plan FROM users WHERE plan IN ('basic', 'pro') AND plan_expires_at IS NOT NULL AND plan_expires_at < ?")
    .bind(today)
    .all<{ id: string; plan: PaidPlan }>();
  for (const u of expired.results) {
    await db.prepare("UPDATE users SET plan = 'free', plan_reminded_on = NULL WHERE id = ?").bind(u.id).run();
    await notifyUser(env, u.id, `Kelisim · срок тарифа «${PLAN_TITLE[u.plan].ru}» закончился, аккаунт переведён на бесплатный тариф. Сделки и документы сохранены.\n${env.APP_URL}/app/settings?tab=plan`);
  }
  return { reminded: due.results.length, expired: expired.results.length };
}

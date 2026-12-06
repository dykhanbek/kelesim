// End-to-end check of the final-release features against a running instance:
// pilot attribution, supplier due diligence (USCC, scope, official registers), payment-route red flags,
// cross-script sanctions matching, the usability survey, the deal outcome, plan purchase with admin
// activation, and the success-metrics page.
// Usage: BASE_URL=http://localhost:8787 node e2e/final.mjs   (needs ADMIN_LOGINS=admin@test.kz and PAY_KASPI in .dev.vars)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:8787";
const ADMIN = process.env.ADMIN_LOGIN ?? "admin@test.kz";
const OUT = new URL("./screenshots/final/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const errors = [];
const newPage = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ru-RU", acceptDownloads: true });
  await ctx.addInitScript(() => localStorage.setItem("kls_cookie_consent", "2026-11-09|e2e"));
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return p;
};
let n = 0;
const shot = async (p, name) => { await p.waitForTimeout(250); await p.screenshot({ path: `${OUT}${String(++n).padStart(2, "0")}-${name}.png`, fullPage: true }); };
const step = (s) => console.log("✓", s);

async function register(p, login, source = "") {
  await p.goto(BASE + (source ? `/?ref=${source}` : "/"));
  await p.goto(BASE + "/register");
  await p.fill("#login", login);
  await p.fill("#name", "Пилот");
  await p.fill("#password", "secret123");
  const consents = p.locator(".consents input[type=checkbox]");
  await consents.nth(0).check();
  await consents.nth(1).check();
  await p.getByRole("button", { name: "Создать аккаунт" }).click();
  await p.getByText("Расскажите о компании").first().waitFor();
  await p.fill("input[inputmode=numeric]", "950312400129");
  await p.getByRole("button", { name: "Найти" }).click();
  await p.getByText("Мы нашли вашу компанию").first().waitFor();
  await p.getByRole("button", { name: "Далее: реквизиты" }).click();
  await p.getByPlaceholder("АО «Kaspi Bank»").fill("АО «Kaspi Bank»");
  await p.getByPlaceholder("CASPKZKA").fill("CASPKZKA");
  await p.getByPlaceholder("KZ00 0000 0000 0000 0000").fill("KZ86722S000012345678");
  await p.getByRole("button", { name: "Далее: Telegram" }).click();
  await p.getByRole("button", { name: "Пропустить" }).click();
  await p.getByText("Здесь появятся ваши сделки").first().waitFor();
}

// 1. Sign-up from a pilot link (?ref=) → the channel is stored
const page = await newPage();
const login = `pilot${Date.now()}@test.kz`;
await register(page, login, "pilot_telegram");
step("sign-up from a pilot channel link");

// 2. Wizard step 2: USCC validation, business scope, official register checks
await page.goto(BASE + "/app/deals/new");
await page.getByText("Выберите тип договора").first().waitFor();
await page.getByRole("button", { name: "Далее" }).click();
await page.getByRole("button", { name: "Заполнить примером" }).click();
await page.getByText("Код верный · Гуанчжоу, Гуандун").first().waitFor();
const code = page.getByLabel("Код USCC (统一社会信用代码)");
await code.fill("91440101MA5CKL3T20");
await page.getByText("Код не прошёл проверку контрольного символа").first().waitFor();
await code.fill("91440101MA5CKL3T29");
await page.getByText("Код верный").first().waitFor();
await page.getByRole("button", { name: /Проверка в госреестрах КНР/ }).click();
await page.getByText("Проверено 5 из 5").first().waitFor();
await shot(page, "wizard-2-due-diligence");
step("USCC check, business scope and official registers in the wizard");

// 3. Step 4: payment to a third party via a bank in a hub → red flags; end user / payee screened
await page.getByRole("button", { name: "Далее" }).click();
await page.getByText("Что и на какую сумму?").first().waitFor();
await page.getByRole("button", { name: "Далее" }).click();
await page.getByText("Кому и куда уходят деньги").first().waitFor();
await page.getByRole("radio", { name: "Другой компании (третьему лицу)" }).click();
await page.getByLabel("Название получателя платежа").fill("Clean Trading FZE");
await page.getByLabel("Страна банка получателя").selectOption("AE");
await shot(page, "wizard-4-payment");
await page.getByRole("button", { name: "Проверить" }).click();
await page.getByText("Результат проверки").first().waitFor({ timeout: 20000 });
await page.getByText("Есть признаки, о которых спросит банк").first().waitFor();
await page.getByText("Конечный получатель и получатель платежа проверены").first().waitFor();
await page.getByText("Регистрационный код поставщика").first().waitFor();
await page.getByText("Сфера деятельности соответствует товару").first().waitFor();
await page.getByText("Госреестры: нарушений не найдено").first().waitFor();
await shot(page, "result-yellow-evasion");
step("payment red flags + payee screening + due-diligence items in the result");

// 4. Fix the payment → green → package → deal active
await page.getByRole("button", { name: "Вернуться к анкете" }).click();
await page.getByText("Кому и куда уходят деньги").first().waitFor(); // the form reopens on step 4
await page.getByRole("radio", { name: "Продавцу по договору" }).click();
await page.getByLabel("Страна банка получателя").selectOption("CN");
await page.getByRole("button", { name: "Проверить" }).click();
await page.getByText("Результат проверки").first().waitFor({ timeout: 20000 });
if (await page.getByText("Есть признаки, о которых спросит банк").count()) throw new Error("red flags should be gone");
await page.getByText("Признаков обхода санкций не найдено").first().waitFor();
await page.getByRole("button", { name: "Продолжить" }).click();
await page.getByRole("button", { name: /Скачать DOCX/ }).click();
await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Весь пакет · DOCX" }).click()]);
await page.getByText("Сроки добавлены").first().waitFor();
const dealUrl = await page.getByRole("link", { name: "Открыть сделку" }).getAttribute("href").catch(() => null);
step("clean payment → green → package downloaded");

// 5. Usability survey on the dashboard (appears after the first package)
await page.goto(BASE + "/app");
await page.getByText("Оцените Kelisim — 1 минута").first().waitFor();
await page.getByRole("button", { name: "Пройти опрос" }).click();
await page.getByRole("button", { name: "Отправить" }).click();
await page.getByText("Ответьте на все вопросы").first().waitFor();
const groups = page.locator(".likert-opts");
for (let i = 0; i < 10; i++) await groups.nth(i).getByRole("radio", { name: i % 2 === 0 ? "5" : "2" }).click();
await page.locator(".nps-opts").getByRole("radio", { name: "9" }).click();
await page.getByLabel("Что улучшить в первую очередь?").fill("Добавить турецкий язык документов");
await shot(page, "survey");
await page.getByRole("button", { name: "Отправить" }).click();
await page.getByText("Спасибо! Ответы сохранены").first().waitFor();
await page.reload();
await page.getByText("Ваши сделки").first().waitFor().catch(() => {});
if (await page.getByText("Оцените Kelisim — 1 минута").count()) throw new Error("survey offered twice");
step("SUS + NPS survey after the first package");

// 6. Deal outcome
await page.goto(BASE + (dealUrl ?? "/app/deals"));
if (!dealUrl) await page.locator("tbody tr").first().click();
await page.getByText("Как прошла сделка?").first().waitFor();
await page.getByRole("button", { name: "Сохранить итог" }).click();
await page.getByLabel("Банк задавал вопросы или запрашивал документы").check();
await page.getByLabel("Сколько часов сэкономили на документах и проверках?").fill("4");
await page.locator("#outcome").getByRole("button", { name: "Сохранить итог" }).click();
await page.getByText(/Итог записан/).first().waitFor();
await shot(page, "deal-outcome");
step("deal outcome recorded");

// 7. Readiness tab: due-diligence card with look-through ownership
await page.goto(page.url().split("?")[0] + "?tab=readiness");
await page.getByText("Оценка готовности сделки").first().waitFor().catch(() => {});
await page.getByRole("button", { name: /Регистрация и деятельность поставщика/ }).click();
await page.getByText("Проверено 5 из 5").first().waitFor();
await shot(page, "readiness-due-diligence");
step("due diligence editable on the Readiness tab");

// 8. Cross-script sanctions match: supplier typed in Cyrillic → red
await page.goto(BASE + "/app/deals/new");
await page.getByRole("button", { name: "Далее" }).click();
await page.getByRole("button", { name: "Заполнить примером" }).click();
await page.getByPlaceholder("Guangzhou Textile Co., Ltd.").fill("Шэньчжэнь Редлайн Электроникс");
for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Далее" }).click();
await page.getByRole("button", { name: "Проверить" }).click();
await page.getByRole("heading", { name: "Найдены признаки риска" }).waitFor({ timeout: 20000 });
await shot(page, "result-red-cyrillic");
step("Cyrillic supplier name matched to a Latin sanctions entry");

// 9. Buy a plan: Pro for 3 months → Kaspi details → "I have paid"
await page.goto(BASE + "/app/settings?tab=plan");
await page.locator(".price-card").filter({ has: page.getByRole("heading", { name: "Pro", exact: true }) }).getByRole("button", { name: "Выбрать" }).click();
await page.getByRole("radio", { name: /3 месяца/ }).click();
await page.getByText("78 300 ₸").first().waitFor();
await shot(page, "plan-checkout");
await page.getByRole("button", { name: "Получить реквизиты" }).click();
await page.getByText(/Тариф «Pro» на 3 мес\./).first().waitFor();
await page.getByRole("button", { name: "Я оплатил" }).click();
await page.getByText(/Проверяем поступление оплаты/).first().waitFor();
await shot(page, "plan-order-paid");
step("plan order with Kaspi details, payment reported");

// 10. Administrator confirms the payment → plan active; success metrics page
const admin = await newPage();
await admin.goto(BASE + "/login");
let isNew = false;
await admin.fill("#login", ADMIN);
await admin.fill("#password", "secret123");
await admin.getByRole("button", { name: /^Войти$/ }).click();
await admin.waitForTimeout(1200);
if (admin.url().includes("/login")) { isNew = true; await register(admin, ADMIN); }
await admin.goto(BASE + "/app/admin");
await admin.getByRole("cell", { name: /Тариф «Pro» на 3 мес\./ }).first().click();
await admin.getByRole("button", { name: "Оплата получена — включить тариф" }).click();
await admin.getByText(/Тариф включён до/).first().waitFor();
await shot(admin, "admin-activate");
await admin.getByRole("button", { name: "Закрыть" }).click().catch(() => admin.keyboard.press("Escape"));
await admin.getByRole("tab", { name: "Метрики успеха" }).click();
await admin.getByText("Активация").first().waitFor();
await admin.getByRole("cell", { name: "pilot_telegram" }).first().waitFor();
await shot(admin, "admin-metrics");
const csv = await admin.evaluate(async () => (await fetch("/api/admin/metrics/csv")).text());
if (!csv.includes("Activation") || !csv.includes("Usability (SUS)")) throw new Error("metrics CSV incomplete");
step(`admin activates the plan + success metrics${isNew ? " (admin registered)" : ""}`);

// 11. The customer now has Pro with an end date; a paid plan cannot be self-assigned
await page.goto(BASE + "/app/settings?tab=plan");
await page.getByText(/Тариф Pro действует до \d\d\.\d\d\.\d{4}/).first().waitFor();
await shot(page, "plan-active");
const forged = await page.evaluate(async () => (await fetch("/api/account/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: "pro" }) })).status);
if (forged !== 402) throw new Error(`paid plan self-assign should be 402, got ${forged}`);
step("plan active until a date; self-upgrade without payment refused");

await browser.close();
const real = errors.filter((e) => !/favicon|ResizeObserver/.test(e));
if (real.length) { console.error("Console errors:\n" + real.join("\n")); process.exit(1); }
console.log("All final-release steps passed. Screenshots:", OUT);

// Texts of the final-release features (RU / KK / EN): supplier due diligence, payment route,
// subscriptions, the usability survey, deal outcomes and the success-metrics page.
// `useF()` returns a translator for the interface language.
import { useCallback } from "react";
import { useT } from "./i18n";

type Row = { ru: string; kk: string; en: string };

const F = {
  // ── supplier due diligence (wizard step 2, readiness tab) ──
  "dd.title": { ru: "Регистрация и деятельность поставщика", kk: "Жеткізушінің тіркелуі және қызметі", en: "Supplier registration and activity" },
  "dd.sub": { ru: "Из бизнес-лицензии и выписки из реестра. Проверим код, регион регистрации и соответствие товара профилю компании.", kk: "Бизнес-лицензиядан және тізілім үзіндісінен. Кодты, тіркелген өңірді және тауардың компания бейініне сәйкестігін тексереміз.", en: "From the business licence and registry extract. We check the code, the registration region and whether the goods fit the company's profile." },
  "dd.code": { ru: "Код USCC (统一社会信用代码)", kk: "USCC коды (统一社会信用代码)", en: "USCC (统一社会信用代码)" },
  "dd.codeOther": { ru: "Регистрационный номер компании", kk: "Компанияның тіркеу нөмірі", en: "Company registration number" },
  "dd.codeHint": { ru: "18 знаков с бизнес-лицензии или печати поставщика.", kk: "Бизнес-лицензиядағы немесе мөрдегі 18 таңба.", en: "18 characters from the business licence or the company chop." },
  "dd.codeOk": { ru: "Код верный · {place}", kk: "Код дұрыс · {place}", en: "Valid code · {place}" },
  "dd.codeBad": { ru: "Код не прошёл проверку контрольного символа", kk: "Код бақылау таңбасы тексеруінен өтпеді", en: "The code fails the check-character test" },
  "dd.codeLen": { ru: "Нужно 18 знаков, сейчас {n}", kk: "18 таңба керек, қазір {n}", en: "18 characters needed, now {n}" },
  "dd.scope": { ru: "Сфера деятельности (经营范围)", kk: "Қызмет саласы (经营范围)", en: "Business scope (经营范围)" },
  "dd.scopeHint": { ru: "Скопируйте из выписки — на китайском, английском или русском.", kk: "Үзіндіден көшіріңіз — қытай, ағылшын немесе орыс тілінде.", en: "Copy it from the extract — in Chinese, English or Russian." },
  "dd.reg.title": { ru: "Проверка в госреестрах КНР: суды, долги, банкротство", kk: "ҚХР мемлекеттік тізілімдерінде тексеру: соттар, борыштар, банкроттық", en: "Official Chinese registers: courts, debts, insolvency" },
  "dd.reg.sub": { ru: "Пять бесплатных официальных реестров. Откройте ссылку, найдите компанию и отметьте результат — он попадёт в проверку и оценку готовности.", kk: "Бес тегін ресми тізілім. Сілтемені ашып, компанияны тауып, нәтижені белгілеңіз — ол тексеруге және дайындық бағасына түседі.", en: "Five free official registers. Open the link, find the company and record the result — it feeds the check and the readiness score." },
  "dd.reg.open": { ru: "Открыть реестр", kk: "Тізілімді ашу", en: "Open register" },
  "dd.reg.clear": { ru: "Ничего не найдено", kk: "Ештеңе табылмады", en: "Nothing found" },
  "dd.reg.found": { ru: "Найдено", kk: "Табылды", en: "Found" },
  "dd.reg.reset": { ru: "Сбросить", kk: "Тастау", en: "Reset" },
  "dd.reg.progress": { ru: "Проверено {n} из {t}", kk: "{t}-тің {n} тексерілді", en: "{n} of {t} checked" },
  "dd.reg.service": { ru: "Нет времени? Закажите проверку поставщика — сделаем за 2 дня.", kk: "Уақыт жоқ па? Жеткізушіні тексеруге тапсырыс беріңіз — 2 күнде жасаймыз.", en: "No time? Order a supplier check — done in 2 days." },
  "dd.save": { ru: "Сохранить и перепроверить", kk: "Сақтау және қайта тексеру", en: "Save and re-check" },

  // ── ownership ──
  "own.of": { ru: "Владеет", kk: "Иеленеді", en: "Owns" },
  "own.supplier": { ru: "поставщиком", kk: "жеткізушіні", en: "the supplier" },
  "own.effective": { ru: "≈ {p}% поставщика", kk: "≈ жеткізушінің {p}%", en: "≈ {p}% of the supplier" },
  "own.hint": { ru: "Доли нужны для правила 50%: косвенная доля считается по цепочке, доли лиц из санкционных списков складываются.", kk: "Үлестер 50% ережесі үшін қажет: жанама үлес тізбек бойынша есептеледі, санкциялық тізімдегі тұлғалардың үлестері қосылады.", en: "Shares are used for the 50% rule: indirect stakes are multiplied along the chain, and stakes of listed parties are added up." },

  // ── payment route (wizard step 4) ──
  "pay.title": { ru: "Кому и куда уходят деньги", kk: "Ақша кімге және қайда кетеді", en: "Who receives the money and where" },
  "pay.sub": { ru: "Оплата третьему лицу или через банк в другой стране — частые признаки обхода санкций. Банк спросит о них.", kk: "Үшінші тұлғаға немесе басқа елдегі банк арқылы төлеу — санкцияларды айналып өтудің жиі белгілері.", en: "Paying a third party or through a bank in another country are common sanctions-evasion red flags. The bank will ask about them." },
  "pay.supplier": { ru: "Продавцу по договору", kk: "Шарт бойынша сатушыға", en: "The seller under the contract" },
  "pay.third": { ru: "Другой компании (третьему лицу)", kk: "Басқа компанияға (үшінші тұлғаға)", en: "Another company (third party)" },
  "pay.thirdName": { ru: "Название получателя платежа", kk: "Төлем алушының атауы", en: "Payment beneficiary name" },
  "pay.bank": { ru: "Страна банка получателя", kk: "Алушы банкінің елі", en: "Beneficiary bank country" },

  // ── check result: links to registers ──
  "chk.openDiligence": { ru: "Пройти проверку", kk: "Тексеруден өту", en: "Run the checks" },

  // ── subscriptions ──
  "bill.title": { ru: "Оплата тарифа {plan}", kk: "{plan} тарифін төлеу", en: "Pay for the {plan} plan" },
  "bill.period": { ru: "Период", kk: "Кезең", en: "Period" },
  "bill.m1": { ru: "1 месяц", kk: "1 ай", en: "1 month" },
  "bill.m3": { ru: "3 месяца · −10%", kk: "3 ай · −10%", en: "3 months · −10%" },
  "bill.m12": { ru: "12 месяцев · −20%", kk: "12 ай · −20%", en: "12 months · −20%" },
  "bill.total": { ru: "К оплате", kk: "Төлеуге", en: "Total" },
  "bill.how": { ru: "После заявки покажем реквизиты Kaspi. Тариф включится, как только мы увидим перевод (обычно в течение рабочего дня).", kk: "Өтінімнен кейін Kaspi деректемелерін көрсетеміз. Аударымды көргенде тариф қосылады (әдетте жұмыс күні ішінде).", en: "After the request we show the Kaspi details. The plan is switched on once we see the transfer (usually within a working day)." },
  "bill.carry": { ru: "Неиспользованные дни текущего тарифа пересчитаем и добавим к новому.", kk: "Ағымдағы тарифтің пайдаланылмаған күндерін қайта есептеп, жаңасына қосамыз.", en: "Unused days of your current plan are converted and added to the new one." },
  "bill.submit": { ru: "Получить реквизиты", kk: "Деректемелерді алу", en: "Get payment details" },
  "bill.until": { ru: "Тариф {plan} действует до {date}", kk: "{plan} тарифі {date} дейін әрекет етеді", en: "{plan} plan active until {date}" },
  "bill.noExpiry": { ru: "Тариф {plan} без срока окончания", kk: "{plan} тарифі мерзімсіз", en: "{plan} plan with no end date" },
  "bill.renew": { ru: "Продлить", kk: "Ұзарту", en: "Renew" },
  "bill.pending": { ru: "Заявка {n} ждёт оплаты — реквизиты в разделе «Услуги»", kk: "{n} өтінімі төлемді күтуде — деректемелер «Қызметтер» бөлімінде", en: "Request {n} awaits payment — details under Services" },
  "bill.openOrder": { ru: "Открыть заявку", kk: "Өтінімді ашу", en: "Open the request" },
  "bill.created": { ru: "Заявка {n} создана", kk: "{n} өтінімі жасалды", en: "Request {n} created" },
  "bill.orderTitle": { ru: "Тариф «{plan}» на {m} мес.", kk: "«{plan}» тарифі {m} айға", en: "{plan} plan for {m} mo." },
  "bill.activate": { ru: "Оплата получена — включить тариф", kk: "Төлем алынды — тарифті қосу", en: "Payment received — activate the plan" },
  "bill.activated": { ru: "Тариф включён до {date}", kk: "Тариф {date} дейін қосылды", en: "Plan active until {date}" },
  "bill.demoNote": { ru: "В демо-кабинете тариф переключается без оплаты.", kk: "Демо-кабинетте тариф төлемсіз ауысады.", en: "In the demo account the plan switches without payment." },

  // ── usability survey ──
  "sv.cta.h": { ru: "Оцените Kelisim — 1 минута", kk: "Kelisim-ді бағалаңыз — 1 минут", en: "Rate Kelisim — 1 minute" },
  "sv.cta.t": { ru: "10 коротких вопросов о том, насколько удобно пользоваться сервисом. Ответы помогают нам улучшать продукт.", kk: "Сервисті пайдалану қаншалықты ыңғайлы екені туралы 10 қысқа сұрақ.", en: "10 short questions on how easy the service is to use. Your answers help us improve it." },
  "sv.cta.go": { ru: "Пройти опрос", kk: "Сауалнамадан өту", en: "Take the survey" },
  "sv.cta.later": { ru: "Позже", kk: "Кейінірек", en: "Later" },
  "sv.title": { ru: "Насколько удобен Kelisim", kk: "Kelisim қаншалықты ыңғайлы", en: "How easy is Kelisim to use" },
  "sv.scale": { ru: "1 — совсем не согласен, 5 — полностью согласен", kk: "1 — мүлдем келіспеймін, 5 — толық келісемін", en: "1 — strongly disagree, 5 — strongly agree" },
  "sv.q1": { ru: "Я хотел(а) бы пользоваться Kelisim регулярно.", kk: "Мен Kelisim-ді жиі пайдаланғым келеді.", en: "I think that I would like to use Kelisim frequently." },
  "sv.q2": { ru: "Сервис показался мне неоправданно сложным.", kk: "Сервис маған негізсіз күрделі болып көрінді.", en: "I found Kelisim unnecessarily complex." },
  "sv.q3": { ru: "Мне было легко пользоваться сервисом.", kk: "Сервисті пайдалану маған оңай болды.", en: "I thought Kelisim was easy to use." },
  "sv.q4": { ru: "Без помощи специалиста я бы не справился(-ась).", kk: "Маманның көмегінсіз мен оны пайдалана алмас едім.", en: "I think I would need the support of a technical person to use Kelisim." },
  "sv.q5": { ru: "Функции сервиса хорошо связаны между собой.", kk: "Сервис функциялары бір-бірімен жақсы байланысқан.", en: "I found the various functions in Kelisim well integrated." },
  "sv.q6": { ru: "В сервисе слишком много несогласованности.", kk: "Сервисте сәйкессіздік тым көп.", en: "I thought there was too much inconsistency in Kelisim." },
  "sv.q7": { ru: "Большинство людей быстро научатся им пользоваться.", kk: "Көп адам оны тез үйренеді.", en: "I would imagine that most people would learn to use Kelisim very quickly." },
  "sv.q8": { ru: "Пользоваться сервисом очень неудобно.", kk: "Сервисті пайдалану өте ыңғайсыз.", en: "I found Kelisim very cumbersome to use." },
  "sv.q9": { ru: "Я чувствовал(а) себя уверенно, пользуясь сервисом.", kk: "Сервисті пайдаланғанда өзімді сенімді сезіндім.", en: "I felt very confident using Kelisim." },
  "sv.q10": { ru: "Мне пришлось многое узнать, прежде чем начать работать.", kk: "Жұмысты бастамас бұрын көп нәрсені үйренуге тура келді.", en: "I needed to learn a lot of things before I could get going with Kelisim." },
  "sv.nps": { ru: "Насколько вероятно, что вы порекомендуете Kelisim коллеге? (0–10)", kk: "Kelisim-ді әріптесіңізге ұсыну ықтималдығы қандай? (0–10)", en: "How likely are you to recommend Kelisim to a colleague? (0–10)" },
  "sv.comment": { ru: "Что улучшить в первую очередь?", kk: "Ең алдымен нені жақсарту керек?", en: "What should we improve first?" },
  "sv.send": { ru: "Отправить", kk: "Жіберу", en: "Send" },
  "sv.missing": { ru: "Ответьте на все вопросы", kk: "Барлық сұрақтарға жауап беріңіз", en: "Please answer every question" },
  "sv.thanks": { ru: "Спасибо! Ответы сохранены", kk: "Рақмет! Жауаптар сақталды", en: "Thank you! Your answers are saved" },

  // ── deal outcome ──
  "oc.h": { ru: "Как прошла сделка?", kk: "Мәміле қалай өтті?", en: "How did the deal go?" },
  "oc.t": { ru: "Короткий итог помогает нам проверить, насколько точно Kelisim оценивает риски.", kk: "Қысқа қорытынды Kelisim тәуекелдерді қаншалықты дәл бағалайтынын тексеруге көмектеседі.", en: "A short summary helps us measure how accurately Kelisim rates risks." },
  "oc.bank": { ru: "Банк задавал вопросы или запрашивал документы", kk: "Банк сұрақтар қойды немесе құжаттар сұратты", en: "The bank asked questions or requested documents" },
  "oc.blocked": { ru: "Платёж задержали или вернули", kk: "Төлем кешіктірілді немесе қайтарылды", en: "The payment was delayed or returned" },
  "oc.supplier": { ru: "Что было с поставщиком", kk: "Жеткізушімен не болды", en: "What happened with the supplier" },
  "oc.s.none": { ru: "Всё по договору", kk: "Бәрі шарт бойынша", en: "Everything as agreed" },
  "oc.s.delay": { ru: "Задержка отгрузки", kk: "Жөнелту кешіктірілді", en: "Shipment delay" },
  "oc.s.defect": { ru: "Брак или недостача", kk: "Ақау немесе жетіспеушілік", en: "Defects or shortage" },
  "oc.s.nondelivery": { ru: "Товар не поставлен", kk: "Тауар жеткізілмеді", en: "Goods not delivered" },
  "oc.customs": { ru: "Проблемы на таможне (сертификаты, маркировка, код ТН ВЭД)", kk: "Кедендегі мәселелер (сертификаттар, таңбалау, СЭҚ ТН коды)", en: "Customs problems (certificates, marking, HS code)" },
  "oc.loss": { ru: "Потеряли деньги", kk: "Ақша жоғалттық", en: "We lost money" },
  "oc.hours": { ru: "Сколько часов сэкономили на документах и проверках?", kk: "Құжаттар мен тексерулерге қанша сағат үнемдедіңіз?", en: "How many hours did you save on paperwork and checks?" },
  "oc.comment": { ru: "Комментарий", kk: "Түсініктеме", en: "Comment" },
  "oc.save": { ru: "Сохранить итог", kk: "Қорытындыны сақтау", en: "Save the outcome" },
  "oc.saved": { ru: "Итог сделки сохранён", kk: "Мәміле қорытындысы сақталды", en: "Deal outcome saved" },
  "oc.done": { ru: "Итог записан {date}", kk: "Қорытынды {date} жазылды", en: "Outcome recorded on {date}" },
  "oc.edit": { ru: "Изменить", kk: "Өзгерту", en: "Edit" },

  // ── admin: success metrics ──
  "m.tab.orders": { ru: "Заказы", kk: "Тапсырыстар", en: "Orders" },
  "m.tab.metrics": { ru: "Метрики успеха", kk: "Табыс метрикалары", en: "Success metrics" },
  "m.title": { ru: "Метрики успеха", kk: "Табыс метрикалары", en: "Success metrics" },
  "m.sub": { ru: "Реальные пользователи без демо-аккаунтов. Цели — из плана пилота.", kk: "Демо-аккаунттарсыз нақты пайдаланушылар. Мақсаттар — пилот жоспарынан.", en: "Real users, demo accounts excluded. Targets come from the pilot plan." },
  "m.target": { ru: "цель {t}", kk: "мақсат {t}", en: "target {t}" },
  "m.noData": { ru: "нет данных", kk: "дерек жоқ", en: "no data" },
  "m.funnel": { ru: "Воронка", kk: "Воронка", en: "Funnel" },
  "m.sources": { ru: "Каналы привлечения", kk: "Тарту арналары", en: "Acquisition channels" },
  "m.source": { ru: "Канал", kk: "Арна", en: "Channel" },
  "m.signups": { ru: "Регистрации", kk: "Тіркелулер", en: "Sign-ups" },
  "m.activated": { ru: "Сделали пакет", kk: "Пакет жасады", en: "Made a package" },
  "m.paid": { ru: "Оплатили", kk: "Төледі", en: "Paid" },
  "m.direct": { ru: "прямой заход", kk: "тікелей кіру", en: "direct" },
  "m.feedback": { ru: "Отзывы", kk: "Пікірлер", en: "Feedback" },
  "m.n": { ru: "n = {n}", kk: "n = {n}", en: "n = {n}" },
  "m.export": { ru: "Скачать CSV", kk: "CSV жүктеу", en: "Download CSV" },
} satisfies Record<string, Row>;

export type FKey = keyof typeof F;

export function useF() {
  const { lang } = useT();
  return useCallback(
    (key: FKey, vars?: Record<string, string | number>) => {
      let s: string = F[key][lang] ?? F[key].ru;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
      return s;
    },
    [lang],
  );
}

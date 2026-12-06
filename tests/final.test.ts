import { describe, expect, it } from "vitest";
import { activityItem, analyseScope } from "../shared/business-scope";
import { checkDeal } from "../shared/compliance";
import { diligenceItem, diligenceSummary } from "../shared/diligence";
import { endUserItem, evasionFlags, evasionItem } from "../shared/evasion";
import { blockedStake, findLinks, linksItem, ownershipGraph, ownershipItem, screenRelated } from "../shared/kyb";
import { demoMedia, mediaItem, mediaName, parseGdelt } from "../shared/media";
import { computeMetrics, kpiStatus, median, npsScore, problemFree, sanitizeOutcome, susScore } from "../shared/metrics";
import { activatePlan, addMonths, effectivePlan, planFromService, planPrice } from "../shared/plans";
import { computeReadiness } from "../shared/readiness";
import { sampleDeal } from "../shared/sample";
import { sanitizeDeal } from "../shared/sanitize";
import { PERSONS_DEMO, SANCTIONS_DEMO, type SanctionsEntry } from "../shared/sanctions-data";
import type { DealInput } from "../shared/types";
import { companyItem, parseUscc, regionMatchesAddress, usccCheckChar } from "../shared/uscc";

const NOW = new Date("2026-12-06T08:00:00Z");
const deal = (patch: Partial<DealInput> = {}, cp: Partial<DealInput["counterparty"]> = {}): DealInput => {
  const d = sampleDeal("2026-12-01");
  return { ...d, ...patch, counterparty: { ...d.counterparty, ...cp } };
};

describe("subscriptions", () => {
  it("prices periods with discounts", () => {
    expect(planPrice("basic", 1)).toBe(12_000);
    expect(planPrice("pro", 3)).toBe(78_300);
    expect(planPrice("pro", 12)).toBe(278_400);
  });

  it("adds calendar months and clamps the day", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
  });

  it("treats an expired paid plan as Free", () => {
    expect(effectivePlan("pro", "2026-12-05", NOW)).toBe("free");
    expect(effectivePlan("pro", "2026-12-06", NOW)).toBe("pro");
    expect(effectivePlan("basic", null, NOW)).toBe("basic");
  });

  it("starts, extends and upgrades with carried-over days", () => {
    expect(activatePlan({ plan: "free", expiresAt: null }, "pro", 1, NOW)).toEqual({ plan: "pro", expiresAt: "2027-01-05", carriedDays: 0 });
    expect(activatePlan({ plan: "pro", expiresAt: "2026-12-20" }, "pro", 1, NOW).expiresAt).toBe("2027-01-20");
    const up = activatePlan({ plan: "basic", expiresAt: "2026-12-25" }, "pro", 1, NOW);
    expect(up.carriedDays).toBe(Math.floor((20 * 12_000) / 29_000));
    expect(up.expiresAt > "2027-01-05").toBe(true);
  });

  it("recognises plan orders", () => {
    expect(planFromService("plan_pro")).toBe("pro");
    expect(planFromService("supplier_check")).toBeNull();
  });
});

describe("Chinese company verification (USCC)", () => {
  it("validates a real code and decodes its region", () => {
    const info = parseUscc("914403001922038216"); // Huawei Technologies Co., Ltd.
    expect(info.valid).toBe(true);
    expect(info.city?.en).toBe("Shenzhen");
    expect(info.type).toBe("91");
  });

  it("rejects typos and impossible characters", () => {
    expect(parseUscc("914403001922038217").error).toBe("check");
    expect(parseUscc("91440300192203821").error).toBe("length");
    expect(parseUscc("9144030019220382IO").error).toBe("chars");
    expect(usccCheckChar("91440101MA5CKL3T2")).toBe("9");
  });

  it("compares the registration region with the address", () => {
    const info = parseUscc("91440101MA5CKL3T29");
    expect(regionMatchesAddress(info, "Zhongshan Road, Guangzhou, Guangdong")).toBe(true);
    expect(regionMatchesAddress(info, "Yiwu, Zhejiang")).toBe(false);
    expect(regionMatchesAddress(info, "Room 5")).toBeNull();
  });

  it("produces a check item for Chinese suppliers only", () => {
    expect(companyItem(deal().counterparty)?.status).toBe("green");
    expect(companyItem({ ...deal().counterparty, address: "Yiwu, Zhejiang, China" })?.status).toBe("yellow");
    expect(companyItem({ ...deal().counterparty, reg_code: "91440101MA5CKL3T20" })?.title.en).toContain("failed");
    expect(companyItem({ ...deal().counterparty, country: "TR" })).toBeNull();
  });
});

describe("business activity", () => {
  it("finds the goods in the registered scope", () => {
    const a = analyseScope("服装、纺织品的生产与销售；货物进出口", deal());
    expect(a.missing).toHaveLength(0);
    expect(a.trading).toBe(true);
    expect(a.manufacturing).toBe(true);
    expect(activityItem(deal())?.status).toBe("green");
  });

  it("flags a supplier whose scope does not cover the goods", () => {
    const item = activityItem(deal({}, { business_scope: "电子产品的销售；货物进出口" }));
    expect(item?.status).toBe("yellow");
    expect(item?.text.en).toContain("textiles and apparel");
    expect(item?.text.en).toContain("intermediary");
  });

  it("accepts a general-merchandise scope", () => {
    expect(activityItem(deal({}, { business_scope: "日用百货销售" }))?.status).toBe("green");
  });
});

describe("official register checks", () => {
  it("summarises the answers", () => {
    expect(diligenceSummary({ registry: "clear", court: "found" }).status).toBe("yellow");
    expect(diligenceSummary({ enforcement: "found" }).status).toBe("red");
    expect(diligenceItem({ country: "CN", diligence: {} })).toBeNull();
    expect(diligenceItem({ country: "CN", diligence: { insolvency: "found" } })?.status).toBe("red");
    expect(diligenceItem({ country: "CN", diligence: { registry: "clear", abnormal: "clear", enforcement: "clear", court: "clear", insolvency: "clear" } })?.status).toBe("green");
  });

  it("keeps only valid answers on the server", () => {
    const d = sanitizeDeal({ ...deal(), counterparty: { ...deal().counterparty, diligence: { court: "found", hacked: "clear", registry: "maybe" } } });
    expect(d.counterparty.diligence).toEqual({ court: "found" });
  });
});

describe("ownership: look-through shares and the 50% rule", () => {
  const sanctioned: SanctionsEntry[] = [{ list: "OFAC SDN", name: "Black Sea Holding Ltd", aliases: [], country: "CY", program: "TEST" }];

  it("multiplies shares along the chain", () => {
    const g = ownershipGraph({ name: "Supplier", related: [
      { role: "parent", kind: "company", name: "Parent A", country: "HK", share: 80 },
      { role: "beneficiary", kind: "person", name: "Li Wei", country: "CN", share: 60 },
    ] });
    expect(g[0].effective).toBe(80);
    expect(g[1].owns).toBe("Parent A");
    expect(g[1].effective).toBe(48);
  });

  it("adds up stakes of listed owners", () => {
    const cp = { name: "Supplier", related: [
      { role: "owner" as const, kind: "company" as const, name: "Black Sea Holding Ltd", country: "CY", share: 30, of: "Supplier" },
      { role: "owner" as const, kind: "company" as const, name: "Green Field Ltd", country: "HK", share: 70, of: "Supplier" },
    ] };
    const hits = screenRelated(cp, sanctioned, []);
    expect(blockedStake(cp, hits)).toBe(30);
    const item = ownershipItem({ ...cp, name_local: "", country: "CN", address: "", bank_details: "" }, hits);
    expect(item?.status).toBe("yellow");
    expect(item?.title.en).toContain("Minority");
  });

  it("stays red when the listed stake reaches 50% or is unknown", () => {
    const cp = { name: "Supplier", name_local: "", country: "CN", address: "", bank_details: "", related: [
      { role: "owner" as const, kind: "company" as const, name: "Black Sea Holding Ltd", country: "CY", share: 55, of: "Supplier" },
    ] };
    expect(ownershipItem(cp, screenRelated(cp, sanctioned, []))?.status).toBe("red");
    const unknown = { ...cp, related: [{ ...cp.related[0], share: undefined }] };
    expect(ownershipItem(unknown, screenRelated(unknown, sanctioned, []))?.status).toBe("red");
  });

  it("finds shared owners across the user's counterparties", () => {
    const links = findLinks(
      { name: "Supplier One", related: [{ role: "beneficiary", kind: "person", name: "Huang Lixin", country: "CN" }] },
      [{ name: "Supplier Two", related: [{ role: "director", kind: "person", name: "Lixin Huang", country: "CN" }], status: "red" }, { name: "Other", related: [], status: "green" }],
    );
    expect(links).toHaveLength(1);
    expect(linksItem(links)?.status).toBe("yellow");
    expect(linksItem([])).toBeNull();
  });
});

describe("end user, payee and evasion red flags", () => {
  it("screens the end user and a third-party payee", () => {
    const d = deal({ route: { origin: "CN", transit: [], end_user_country: "KZ", end_user_name: "Shenzhen Redline Electronics", reexport: false } });
    expect(endUserItem(d, SANCTIONS_DEMO)?.status).toBe("red");
    const p = deal({ payment: { beneficiary: "third_party", beneficiary_name: "Clean Trading FZE", bank_country: "AE" } });
    expect(endUserItem(p, SANCTIONS_DEMO)?.status).toBe("green");
    expect(endUserItem(deal(), SANCTIONS_DEMO)).toBeNull();
  });

  it("raises flags for third-party payments and hub banks", () => {
    const p = deal({ payment: { beneficiary: "third_party", beneficiary_name: "Clean Trading FZE", bank_country: "AE" } });
    const ids = evasionFlags(p).flags.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(["third_party", "bank_country", "bank_hub"]));
    expect(evasionItem(p)?.status).toBe("yellow");
  });

  it("is red for high-priority goods paid through a hub", () => {
    const p = deal({
      goods: [{ name: "Микросхемы", name_alt: "ICs", hs_code: "8542 31", qty: 100, unit: "pcs", price: 10, net_kg: 1, gross_kg: 2, packages: 1 }],
      payment: { beneficiary: "third_party", beneficiary_name: "X", bank_country: "AE" },
    });
    expect(evasionItem(p)?.status).toBe("red");
  });

  it("is green with clean payment details and absent without them", () => {
    expect(evasionItem(deal())?.status).toBe("green");
    expect(evasionItem(deal({ payment: undefined }))).toBeNull();
    expect(evasionItem(deal({ payment: { beneficiary: "supplier", beneficiary_name: "", bank_country: "HK" } }))?.status).toBe("green"); // CN supplier, HK bank is normal
  });
});

describe("adverse media", () => {
  it("builds a specific query name", () => {
    expect(mediaName("Shenzhen Redline Electronics Co., Ltd.")).toBe("shenzhen redline electronics");
    expect(mediaName("华为")).toBeNull();
  });

  it("keeps only articles that mention the company", () => {
    const arts = parseGdelt({ articles: [
      { url: "https://a.com/1", title: "Redline Electronics fined for fraud", domain: "a.com", seendate: "20261101T000000Z" },
      { url: "https://b.com/2", title: "Unrelated market news", domain: "b.com", seendate: "20261102T000000Z" },
    ] }, "shenzhen redline electronics");
    expect(arts).toHaveLength(1);
    expect(arts[0].date).toBe("2026-11-01");
  });

  it("turns results into a check item", () => {
    expect(mediaItem({ source: "gdelt", query: "x y", articles: [], checked_at: "" })?.status).toBe("green");
    expect(mediaItem({ source: "demo", query: "x", articles: demoMedia("Shenzhen Redline Electronics")!, checked_at: "" })?.status).toBe("yellow");
    expect(mediaItem({ source: "unavailable", query: "x", articles: [], checked_at: "" })).toBeNull();
    expect(demoMedia("Real Supplier Ltd")).toBeNull();
  });
});

describe("full check and readiness with the new modules", () => {
  it("keeps the complete example deal green and ready", () => {
    const d = deal();
    const res = checkDeal(d, NOW, { sanctions: SANCTIONS_DEMO, persons: PERSONS_DEMO, media: { source: "demo", query: "guangzhou textile", articles: [], checked_at: "" } });
    expect(res.items.map((i) => i.id)).toEqual(expect.arrayContaining(["company", "activity", "diligence", "media", "evasion"]));
    expect(res.overall).toBe("green");
    const r = computeReadiness({ deal: d, check: res, checklist: [], ucn: "", docsGenerated: true });
    expect(r.areas.find((a) => a.id === "counterparty")?.score).toBe(25);
  });

  it("lowers the counterparty score when due diligence is missing", () => {
    const d = deal({}, { reg_code: "", business_scope: "", diligence: {} });
    const res = checkDeal(d, NOW);
    const r = computeReadiness({ deal: d, check: res, checklist: [], ucn: "", docsGenerated: true });
    expect(r.areas.find((a) => a.id === "counterparty")?.score).toBe(25 - 3 - 2 - 4);
  });
});

describe("success metrics", () => {
  it("scores SUS and NPS", () => {
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
    expect(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3])).toBe(50);
    expect(susScore([5, 1, 5])).toBeNull();
    expect(npsScore([10, 9, 8, 6, 0])).toBe(0);
    expect(npsScore([10, 10, 9, 7])).toBe(75);
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it("rates KPIs against targets", () => {
    expect(kpiStatus(45, { op: ">=", value: 40 })).toBe("green");
    expect(kpiStatus(32, { op: ">=", value: 40 })).toBe("yellow");
    expect(kpiStatus(10, { op: ">=", value: 40 })).toBe("red");
    expect(kpiStatus(14, { op: "<=", value: 15 })).toBe("green");
    expect(kpiStatus(null, { op: "<=", value: 15 })).toBe("none");
  });

  it("sanitises a deal outcome", () => {
    const o = sanitizeOutcome({ bank_questions: true, supplier: "hacked", hours_saved: "4.25", money_lost: "yes" });
    expect(o).toMatchObject({ bank_questions: true, supplier: "none", hours_saved: 4.3, money_lost: false });
    expect(problemFree(o)).toBe(true);
    expect(problemFree({ ...o, supplier: "nondelivery" })).toBe(false);
  });

  it("computes activation, speed, funnel and channels", () => {
    const m = computeMetrics({
      now: NOW,
      users: [
        { id: "a", created_at: "2026-10-01 10:00:00", source: "telegram", onboarded: true },
        { id: "b", created_at: "2026-11-30 10:00:00", source: "broker", onboarded: true },
        { id: "c", created_at: "2026-12-01 10:00:00", source: "", onboarded: false },
      ],
      deals: [
        { user_id: "a", created_at: "2026-10-01 11:00:00", first_docs_at: "2026-10-01 11:12:00", risk: "green", checked: true },
        { user_id: "b", created_at: "2026-11-30 12:00:00", first_docs_at: "2026-11-30 12:20:00", risk: "yellow", checked: true },
        { user_id: "b", created_at: "2026-12-01 12:00:00", first_docs_at: null, risk: "red", checked: true },
      ],
      deadlines: [{ due_date: "2026-11-01", done_at: "2026-10-30T10:00:00Z" }, { due_date: "2026-11-10", done_at: "2026-11-12T10:00:00Z" }, { due_date: "2026-12-01", done_at: null }],
      active7: ["b"], active30: ["a", "b"],
      surveys: [{ sus: 80, nps: 9 }, { sus: 70, nps: 6 }],
      outcomes: [sanitizeOutcome({ hours_saved: 5 }), sanitizeOutcome({ money_lost: true, hours_saved: 1 })],
      payments: [{ user_id: "a", price: 29_000, at: "2026-11-20 10:00:00" }],
      lawyerFee: 50_000,
    });
    const k = Object.fromEntries(m.kpis.map((x) => [x.id, x]));
    expect(k.activation.value).toBe(66.7);
    expect(k.time_to_package.value).toBe(16);
    expect(k.risks_flagged.value).toBe(66.7);
    expect(k.on_time.value).toBe(33.3);
    expect(k.retention30.value).toBe(100);
    expect(k.sus.value).toBe(75);
    expect(k.nps.value).toBe(0);
    expect(k.paid_conversion.value).toBe(33.3);
    expect(k.revenue30.value).toBe(29_000);
    expect(k.hours_saved.value).toBe(3);
    expect(k.problem_free.value).toBe(50);
    expect(k.legal_cost_avoided.value).toBe(100_000);
    expect(m.funnel.map((f) => f.n)).toEqual([3, 2, 2, 2, 2, 1]);
    expect(m.sources.find((s) => s.source === "telegram")).toEqual({ source: "telegram", signups: 1, activated: 1, paid: 1 });
  });
});

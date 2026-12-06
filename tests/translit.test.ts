import { describe, expect, it } from "vitest";
import { MATCH_THRESHOLD, nameSimilarity, POSSIBLE_MATCH_THRESHOLD, screenCounterparty } from "../shared/compliance";
import { ftsQuery } from "../shared/opensanctions";
import { cyrToLat, hanToLatin, nameVariants, phoneticKey } from "../shared/translit";
import type { SanctionsEntry } from "../shared/sanctions-data";

describe("transliteration", () => {
  it("transliterates Russian and Kazakh Cyrillic", () => {
    expect(cyrToLat("Шанхай")).toBe("shankhay");
    expect(cyrToLat("Қазақстан")).toBe("kazakstan");
  });

  it("turns Chinese company names into English terms and pinyin", () => {
    expect(hanToLatin("华为技术有限公司")).toBe("huawei technologies");
    expect(hanToLatin("杭州海康威视数字技术股份有限公司")).toBe("hangzhou haikangweishi digital technologies");
    expect(hanToLatin("深圳红线电子有限公司")).toBe("shenzhen hongxian electronics");
  });

  it("folds spelling conventions into one phonetic key", () => {
    expect(phoneticKey("khuavey")).toBe(phoneticKey("huawei"));
    expect(phoneticKey("shenchzhen")).toBe(phoneticKey("shenzhen"));
  });

  it("keeps Latin names as a single variant", () => {
    expect(nameVariants("Guangzhou Textile Co., Ltd.")).toEqual(["Guangzhou Textile Co., Ltd."]);
    expect(nameVariants("华为").length).toBe(2);
  });
});

describe("cross-script name matching", () => {
  it("matches Cyrillic and Chinese spellings of a listed company", () => {
    expect(nameSimilarity("Хуавей Текнолоджис", "Huawei Technologies Co., Ltd.")).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
    expect(nameSimilarity("华为技术有限公司", "Huawei Technologies Co., Ltd.")).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
    expect(nameSimilarity("李伟", "Li Wei")).toBe(1);
  });

  it("flags a brand written in pinyin for manual review rather than ignoring it", () => {
    const s = nameSimilarity("杭州海康威视数字技术股份有限公司", "Hangzhou Hikvision Digital Technology Co., Ltd.");
    expect(s).toBeGreaterThanOrEqual(POSSIBLE_MATCH_THRESHOLD);
    expect(s).toBeLessThan(MATCH_THRESHOLD);
  });

  it("does not create matches between unrelated suppliers", () => {
    expect(nameSimilarity("Guangzhou Textile Co., Ltd.", "Shenzhen Redline Electronics Co., Ltd.")).toBeLessThan(POSSIBLE_MATCH_THRESHOLD);
    expect(nameSimilarity("Ningbo Sunny", "Huawei Technologies")).toBeLessThan(POSSIBLE_MATCH_THRESHOLD);
    expect(nameSimilarity("Yiwu Commodity", "Hikvision Digital Technology")).toBeLessThan(POSSIBLE_MATCH_THRESHOLD);
  });

  it("screens a supplier typed in Cyrillic against a Latin list entry", () => {
    const list: SanctionsEntry[] = [{ list: "OFAC SDN", name: "Shenzhen Redline Electronics Co., Ltd.", aliases: [], country: "CN", program: "TEST" }];
    expect(screenCounterparty({ name: "Шэньчжэнь Редлайн Электроникс", name_local: "", country: "CN" }, list).status).toBe("red");
  });

  it("adds Latin tokens to the full-text query for non-Latin names", () => {
    const q = ftsQuery(["华为技术有限公司"]) ?? "";
    expect(q).toContain('"huawei"');
    expect(q).toContain('"华为技术有限公司"');
  });
});

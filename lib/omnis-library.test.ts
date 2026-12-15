import { describe, expect, it } from "vitest";
import {
  OMNIS_PACK_FORMAT,
  foldForSearch,
  highlightRanges,
  parseOmnisMarkdown,
  parseOmnisPack,
  searchOmnis,
  sectionHref,
  splitHighlights,
  type SearchableEntry,
} from "@/lib/omnis-library";

// Sample text only: the real binder is private and never stored in the repo.
const pack = {
  format: OMNIS_PACK_FORMAT,
  title: "Sample Binder",
  version: "1.0",
  adoptedOn: "2026-12-14",
  sections: [
    { code: "I", title: "Constitution", status: "Adopted", classification: "Confidential", startPage: 15, entries: [
      { heading: "Article 06 | Financial Stewardship", level: 1, anchor: "article-06", page: 19, text: "6.3 Corporate reserve. Keep three months of essential expenses." },
    ] },
    { code: "VIII", title: "Finance, Tax and Capital Allocation", status: "Adopted", classification: "Confidential", startPage: 55, entries: [
      { heading: "8.3 Capital Allocation Order", level: 1, anchor: "8-3-capital-allocation-order", page: 57, text: "Existing obligations come first, then the emergency reserve." },
      { heading: "8.4 Founder Compensation", level: 1, anchor: "", page: 57, text: "A monthly floor once cash flow covers it." },
      { heading: "8.4 Founder Compensation", level: 2, anchor: "", page: 58, text: "Duplicate heading keeps its own anchor." },
    ] },
  ],
};

function searchable() {
  const parsed = parseOmnisPack(structuredClone(pack));
  if ("error" in parsed) throw new Error(parsed.error);
  return parsed.pack.sections.flatMap((section, sectionOrder) => section.entries.map((entry, order): SearchableEntry => ({
    sectionCode: section.code, sectionTitle: section.title, sectionOrder, order, ...entry,
  })));
}

describe("Omnis binder packs", () => {
  it("reads a search pack and gives every heading a unique anchor", () => {
    const parsed = parseOmnisPack(structuredClone(pack));
    expect("pack" in parsed).toBe(true);
    if (!("pack" in parsed)) return;
    const anchors = parsed.pack.sections[1].entries.map((entry) => entry.anchor);
    expect(anchors).toEqual(["8-3-capital-allocation-order", "8-4-founder-compensation", "8-4-founder-compensation-2"]);
  });

  it("rejects files that aren't a binder pack", () => {
    expect(parseOmnisPack({ sections: [] })).toHaveProperty("error");
    expect(parseOmnisPack({ ...pack, sections: [] })).toHaveProperty("error");
    expect(parseOmnisPack({ ...pack, sections: [{ code: "<x>", title: "Bad", entries: [{ heading: "A", text: "B" }] }] })).toHaveProperty("error");
    expect(parseOmnisPack({ ...pack, sections: [pack.sections[0], pack.sections[0]] })).toHaveProperty("error");
  });

  it("turns Markdown headings into sections and passages", () => {
    const parsed = parseOmnisMarkdown("# VIII. Finance\nIntro\n## 8.1 Principles\nKeep cash visible.\n### Detail\nMore", "binder.md");
    expect("pack" in parsed).toBe(true);
    if (!("pack" in parsed)) return;
    const [section] = parsed.pack.sections;
    expect(section).toMatchObject({ code: "VIII", title: "Finance" });
    expect(section.entries.map((entry) => [entry.heading, entry.level])).toEqual([["Overview", 1], ["8.1 Principles", 1], ["Detail", 2]]);
  });
});

describe("Omnis binder search", () => {
  it("ranks heading matches first and requires every word", () => {
    // The section title matches too, so every Section VIII entry is found,
    // with the heading that names both words first.
    const { results, total } = searchOmnis(searchable(), "capital allocation");
    expect(total).toBe(3);
    expect(results[0]).toMatchObject({ sectionCode: "VIII", anchor: "8-3-capital-allocation-order", page: 57 });
    expect(searchOmnis(searchable(), "capital nonsense").total).toBe(0);
  });

  it("matches word starts, section numbers and quoted phrases", () => {
    const entries = searchable();
    expect(searchOmnis(entries, "reserv").results.map((result) => result.sectionCode)).toEqual(["I", "VIII"]);
    expect(searchOmnis(entries, "8.3").results[0].heading).toBe("8.3 Capital Allocation Order");
    expect(searchOmnis(entries, "\"emergency reserve\"").total).toBe(1);
    expect(searchOmnis(entries, "\"reserve emergency\"").total).toBe(0);
    expect(searchOmnis(entries, "VIII").results[0].sectionCode).toBe("VIII");
  });

  it("returns highlight ranges that point at the matched words", () => {
    const [result] = searchOmnis(searchable(), "essential").results;
    const marked = splitHighlights(result.snippet, result.highlights).filter((part) => part.mark).map((part) => part.text);
    expect(marked).toEqual(["essential"]);
  });

  it("keeps positions aligned with the original text", () => {
    expect(foldForSearch("Café “8.3”.")).toHaveLength("Café “8.3”.".length);
    const text = "Capital and capitalization in 8.3";
    expect(highlightRanges(text, "capital 8.3").map(([start, end]) => text.slice(start, end))).toEqual(["Capital", "capitalization", "8.3"]);
  });

  it("links to the section and heading", () => {
    expect(sectionHref("VIII", "8-3-capital-allocation-order", "capital")).toBe("/lifeos/omnis/library/VIII?q=capital#8-3-capital-allocation-order");
  });
});

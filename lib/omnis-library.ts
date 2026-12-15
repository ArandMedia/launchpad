// Operation OMNIS binder library: parsing uploaded binder packs and searching
// them. The binder's text is private and is never stored in this repository;
// the owner uploads it from the Operation OMNIS > Binder search tab and it is
// kept in the database (OmnisLibrary / OmnisLibraryEntry).

export const OMNIS_PACK_FORMAT = "launchpad.omnis-library/v1";
export const MAX_OMNIS_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_SECTIONS = 80;
const MAX_ENTRIES = 3000;
const MAX_ENTRY_TEXT = 60_000;

export type OmnisEntry = {
  heading: string;
  level: number;
  anchor: string;
  page: number | null;
  text: string;
};

export type OmnisSection = {
  code: string;
  title: string;
  status: string;
  classification: string;
  startPage: number | null;
  entries: OmnisEntry[];
};

export type OmnisPack = {
  title: string;
  version: string;
  adoptedOn: string;
  source: string;
  sections: OmnisSection[];
};

export type OmnisSectionSummary = Omit<OmnisSection, "entries">;

export type SearchableEntry = {
  sectionCode: string;
  sectionTitle: string;
  sectionOrder: number;
  order: number;
  heading: string;
  level: number;
  anchor: string;
  page: number | null;
  text: string;
};

export type OmnisSearchResult = {
  sectionCode: string;
  sectionTitle: string;
  heading: string;
  anchor: string;
  page: number | null;
  level: number;
  score: number;
  snippet: string;
  highlights: [number, number][];
};

type ParseResult = { pack: OmnisPack } | { error: string };

function str(value: unknown, max: number) {
  return typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
}

function pageNumber(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value < 100_000 ? value : null;
}

export function slugify(text: string) {
  const slug = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
  return slug || "section";
}

export function sectionCodeIsValid(code: string) {
  return /^[A-Za-z0-9.-]{1,12}$/.test(code);
}

// Gives every entry in a section a unique anchor, keeping the uploaded one
// when it is usable.
function uniqueAnchors(entries: OmnisEntry[]) {
  const used = new Set<string>();
  return entries.map((entry) => {
    const base = /^[a-z0-9-]{1,80}$/.test(entry.anchor) ? entry.anchor : slugify(entry.heading);
    let anchor = base;
    for (let n = 2; used.has(anchor); n += 1) anchor = `${base}-${n}`;
    used.add(anchor);
    return { ...entry, anchor };
  });
}

function finishPack(pack: OmnisPack): ParseResult {
  if (!pack.sections.length) return { error: "The file has no binder sections." };
  if (pack.sections.length > MAX_SECTIONS) return { error: `The file has more than ${MAX_SECTIONS} sections.` };
  const codes = new Set<string>();
  let total = 0;
  for (const section of pack.sections) {
    if (!sectionCodeIsValid(section.code)) return { error: `Section code "${section.code.slice(0, 20)}" can only use letters, numbers, dots and dashes.` };
    if (codes.has(section.code)) return { error: `Section ${section.code} appears twice.` };
    codes.add(section.code);
    if (!section.title) return { error: `Section ${section.code} has no title.` };
    section.entries = uniqueAnchors(section.entries.filter((entry) => entry.heading || entry.text));
    total += section.entries.length;
  }
  if (!total) return { error: "The file has no searchable text." };
  if (total > MAX_ENTRIES) return { error: `The file has more than ${MAX_ENTRIES} headings.` };
  return { pack };
}

// Reads the JSON search pack that the binder build produces.
export function parseOmnisPack(raw: unknown): ParseResult {
  if (!raw || typeof raw !== "object") return { error: "That file isn't a binder search pack." };
  const data = raw as Record<string, unknown>;
  if (data.format !== OMNIS_PACK_FORMAT) {
    return { error: "That file isn't a LaunchPAD binder search pack. Choose the Operation OMNIS search pack (.json) or a Markdown file." };
  }
  if (!Array.isArray(data.sections)) return { error: "The search pack has no sections." };
  const sections: OmnisSection[] = data.sections.slice(0, MAX_SECTIONS + 1).map((item) => {
    const section = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const entries = Array.isArray(section.entries) ? section.entries.slice(0, MAX_ENTRIES + 1) : [];
    return {
      code: str(section.code, 20),
      title: str(section.title, 200),
      status: str(section.status, 200),
      classification: str(section.classification, 120),
      startPage: pageNumber(section.startPage),
      entries: entries.map((item) => {
        const entry = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
        return {
          heading: str(entry.heading, 300),
          level: entry.level === 2 ? 2 : 1,
          anchor: str(entry.anchor, 80),
          page: pageNumber(entry.page),
          text: str(entry.text, MAX_ENTRY_TEXT),
        };
      }),
    };
  });
  return finishPack({
    title: str(data.title, 200) || "Operation OMNIS Binder",
    version: str(data.version, 80),
    adoptedOn: str(data.adoptedOn, 40),
    source: str(data.source, 200),
    sections,
  });
}

// Reads a Markdown file: each "# " heading starts a section, and "## " or
// "### " headings start searchable entries inside it. A section heading like
// "# VIII. Finance" or "# VIII | Finance" keeps VIII as its code.
export function parseOmnisMarkdown(markdown: string, fileName = ""): ParseResult {
  const sections: OmnisSection[] = [];
  let section: OmnisSection | null = null;
  let entry: OmnisEntry | null = null;
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");

  function closeEntry() {
    if (section && entry) {
      entry.text = entry.text.trim();
      section.entries.push(entry);
    }
    entry = null;
  }

  for (const line of lines) {
    const h1 = /^#\s+(.+?)\s*#*$/.exec(line);
    const sub = /^(#{2,3})\s+(.+?)\s*#*$/.exec(line);
    if (h1) {
      closeEntry();
      const heading = h1[1].trim();
      const coded = /^([A-Za-z0-9]{1,8})\s*[.|:]\s+(.+)$/.exec(heading);
      section = {
        code: coded ? coded[1].toUpperCase() : String(sections.length + 1),
        title: (coded ? coded[2] : heading).slice(0, 200),
        status: "",
        classification: "",
        startPage: null,
        entries: [],
      };
      sections.push(section);
      entry = { heading: "Overview", level: 1, anchor: "", page: null, text: "" };
      continue;
    }
    if (sub) {
      if (!section) {
        section = { code: "1", title: fileName.replace(/\.[a-z]+$/i, "") || "Binder", status: "", classification: "", startPage: null, entries: [] };
        sections.push(section);
      }
      closeEntry();
      entry = { heading: sub[2].trim().slice(0, 300), level: sub[1].length === 2 ? 1 : 2, anchor: "", page: null, text: "" };
      continue;
    }
    if (!section) {
      section = { code: "1", title: fileName.replace(/\.[a-z]+$/i, "") || "Binder", status: "", classification: "", startPage: null, entries: [] };
      sections.push(section);
      entry = { heading: "Overview", level: 1, anchor: "", page: null, text: "" };
    }
    if (entry) entry.text = `${entry.text}${line}\n`.slice(0, MAX_ENTRY_TEXT);
  }
  closeEntry();
  return finishPack({
    title: fileName.replace(/\.[a-z]+$/i, "") || "Operation OMNIS Binder",
    version: "",
    adoptedOn: "",
    source: fileName.slice(0, 200),
    sections,
  });
}

// ---------------------------------------------------------------- search

// Lower-cases, strips accents and turns punctuation into spaces one
// character at a time, so positions in the result match the original text.
// Dots between digits stay, so "8.3" can be searched as written.
export function foldForSearch(text: string) {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const folded = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const c = folded.length === 1 ? folded : " ";
    if (/[a-z0-9]/.test(c)) out += c;
    else if (c === "." && /\d/.test(text[i - 1] ?? "") && /\d/.test(text[i + 1] ?? "")) out += ".";
    else out += " ";
  }
  return out;
}

export type ParsedQuery = { terms: string[]; phrases: string[] };

export function parseQuery(query: string): ParsedQuery {
  const phrases: string[] = [];
  const rest = query.replace(/[“”"]([^“”"]+)[“”"]/g, (_, phrase: string) => {
    const folded = foldForSearch(phrase).replace(/\s+/g, " ").trim();
    if (folded) phrases.push(folded);
    return " ";
  });
  const terms = [...new Set(foldForSearch(rest).split(/\s+/).filter(Boolean))].slice(0, 12);
  return { terms, phrases: phrases.slice(0, 4) };
}

const isWordChar = (c: string | undefined) => !!c && /[a-z0-9.]/.test(c);

// Finds where a term starts a word (so "capital" finds "capitalization").
function termRanges(folded: string, term: string, limit = 200): [number, number][] {
  const ranges: [number, number][] = [];
  let from = 0;
  while (ranges.length < limit) {
    const at = folded.indexOf(term, from);
    if (at < 0) break;
    if (!isWordChar(folded[at - 1])) {
      let end = at + term.length;
      while (end < folded.length && /[a-z0-9]/.test(folded[end])) end += 1;
      ranges.push([at, end]);
    }
    from = at + 1;
  }
  return ranges;
}

// Phrases match across runs of spaces and punctuation.
function phraseRanges(folded: string, phrase: string, limit = 200): [number, number][] {
  const words = phrase.split(" ").map((word) => word.replace(/[.]/g, "\\."));
  const pattern = new RegExp(`(?<![a-z0-9.])${words.join("\\s+")}(?![a-z0-9])`, "g");
  const ranges: [number, number][] = [];
  for (const match of folded.matchAll(pattern)) {
    ranges.push([match.index ?? 0, (match.index ?? 0) + match[0].length]);
    if (ranges.length >= limit) break;
  }
  return ranges;
}

function mergeRanges(ranges: [number, number][]) {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}

// Ranges of text to highlight for a query, in positions of the original text.
export function highlightRanges(text: string, query: string | ParsedQuery) {
  const parsed = typeof query === "string" ? parseQuery(query) : query;
  if (!parsed.terms.length && !parsed.phrases.length) return [];
  const folded = foldForSearch(text);
  return mergeRanges([
    ...parsed.terms.flatMap((term) => termRanges(folded, term)),
    ...parsed.phrases.flatMap((phrase) => phraseRanges(folded, phrase)),
  ]);
}

function buildSnippet(text: string, query: ParsedQuery, ranges: [number, number][], size = 240) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return { snippet: "", highlights: [] as [number, number][] };
  const local = ranges.length ? highlightRanges(clean, query) : [];
  const first = local[0]?.[0] ?? 0;
  let start = Math.max(0, first - Math.floor(size / 3));
  if (start > 0) {
    const space = clean.lastIndexOf(" ", start);
    start = space > start - 30 ? space + 1 : start;
  }
  let end = Math.min(clean.length, start + size);
  if (end < clean.length) {
    const space = clean.indexOf(" ", end);
    end = space > -1 && space < end + 30 ? space : end;
  }
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  const snippet = `${prefix}${clean.slice(start, end)}${suffix}`;
  const highlights = local
    .filter(([a, b]) => b > start && a < end)
    .map(([a, b]) => [Math.max(a, start) - start + prefix.length, Math.min(b, end) - start + prefix.length] as [number, number]);
  return { snippet, highlights };
}

// Ranks binder entries for a query. Every word must appear somewhere in the
// entry (its section, heading or text); headings weigh most.
export function searchOmnis(entries: SearchableEntry[], query: string, limit = 50) {
  const parsed = parseQuery(query);
  if (!parsed.terms.length && !parsed.phrases.length) return { results: [] as OmnisSearchResult[], total: 0 };
  const scored: (OmnisSearchResult & { sectionOrder: number; order: number })[] = [];

  for (const entry of entries) {
    const heading = foldForSearch(entry.heading);
    const section = foldForSearch(`${entry.sectionCode} ${entry.sectionTitle}`);
    const body = foldForSearch(entry.text);
    let score = 0;
    let matchesAll = true;
    const bodyRanges: [number, number][] = [];

    const code = foldForSearch(entry.sectionCode);
    for (const term of parsed.terms) {
      const inHeading = termRanges(heading, term, 5);
      const inSection = termRanges(section, term, 5).length;
      const inBody = termRanges(body, term);
      if (!inHeading.length && !inSection && !inBody.length) { matchesAll = false; break; }
      const whole = (ranges: [number, number][]) => ranges.filter(([start, end]) => end - start === term.length).length;
      const headingScore = !inHeading.length ? 0 : whole(inHeading) ? 10 : 6;
      const bodyWhole = whole(inBody);
      score += headingScore + (inSection ? 3 : 0) + (term === code ? 12 : 0)
        + Math.min(bodyWhole + (inBody.length - bodyWhole) * 0.4, 6);
      bodyRanges.push(...inBody);
    }
    if (!matchesAll) continue;
    for (const phrase of parsed.phrases) {
      const inHeading = phraseRanges(heading, phrase, 5).length;
      const inBody = phraseRanges(body, phrase);
      if (!inHeading && !inBody.length && !phraseRanges(section, phrase, 1).length) { matchesAll = false; break; }
      score += (inHeading ? 14 : 0) + Math.min(inBody.length, 4) * 3 + 2;
      bodyRanges.push(...inBody);
    }
    if (!matchesAll) continue;
    if (parsed.terms.length > 1) {
      if (parsed.terms.every((term) => termRanges(heading, term, 1).length)) score += 8;
      // Words typed together that also sit together in the text.
      const together = parsed.terms.join(" ");
      if (phraseRanges(heading, together, 1).length) score += 6;
      else if (phraseRanges(body, together, 1).length) score += 5;
    }

    const { snippet, highlights } = buildSnippet(entry.text, parsed, bodyRanges);
    scored.push({
      sectionCode: entry.sectionCode,
      sectionTitle: entry.sectionTitle,
      heading: entry.heading,
      anchor: entry.anchor,
      page: entry.page,
      level: entry.level,
      score,
      snippet,
      highlights,
      sectionOrder: entry.sectionOrder,
      order: entry.order,
    });
  }

  scored.forEach((result) => { result.score = Math.round(result.score * 10) / 10; });
  scored.sort((a, b) => b.score - a.score || a.sectionOrder - b.sectionOrder || a.order - b.order);
  return {
    total: scored.length,
    results: scored.slice(0, limit).map(({ sectionOrder: _s, order: _o, ...result }) => result),
  };
}

// Splits text into plain and highlighted pieces for rendering.
export function splitHighlights(text: string, ranges: [number, number][]) {
  const parts: { text: string; mark: boolean }[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) parts.push({ text: text.slice(at, start), mark: false });
    if (end > start) parts.push({ text: text.slice(start, end), mark: true });
    at = Math.max(at, end);
  }
  if (at < text.length) parts.push({ text: text.slice(at), mark: false });
  return parts;
}

export function sectionHref(code: string, anchor?: string, query?: string) {
  const params = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
  return `/lifeos/omnis/library/${encodeURIComponent(code)}${params}${anchor ? `#${anchor}` : ""}`;
}

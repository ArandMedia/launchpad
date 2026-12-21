import type { Structure } from "./garden-core";

// Public benchmark data the Garden scores business structures against.
// Every number here comes from a public, citable source, read on Dec 21, 2026.
// Where no good public benchmark exists, the value is null and the scorer says
// so instead of guessing. To refresh the data, update the numbers and the
// source dates together.

export type Source = { id: string; title: string; publisher: string; url: string; asOf: string; note?: string };

export const SOURCES = {
  blsInformation: {
    id: "blsInformation",
    title: "Survival of private sector establishments by opening year: Information (Table 7)",
    publisher: "U.S. Bureau of Labor Statistics, Business Employment Dynamics",
    url: "https://www.bls.gov/bdm/us_age_naics_51_table7.txt",
    asOf: "Cohort opened March 2020, measured March 2025",
  },
  blsProfessional: {
    id: "blsProfessional",
    title: "Survival of private sector establishments by opening year: Professional, scientific and technical services (Table 7)",
    publisher: "U.S. Bureau of Labor Statistics, Business Employment Dynamics",
    url: "https://www.bls.gov/bdm/us_age_naics_54_table7.txt",
    asOf: "Cohort opened March 2020, measured March 2025",
  },
  blsRetail: {
    id: "blsRetail",
    title: "Survival of private sector establishments by opening year: Retail trade (Table 7)",
    publisher: "U.S. Bureau of Labor Statistics, Business Employment Dynamics",
    url: "https://www.bls.gov/bdm/us_age_naics_44_table7.txt",
    asOf: "Cohort opened March 2020, measured March 2025",
  },
  blsEducation: {
    id: "blsEducation",
    title: "Survival of private sector establishments by opening year: Educational services (Table 7)",
    publisher: "U.S. Bureau of Labor Statistics, Business Employment Dynamics",
    url: "https://www.bls.gov/bdm/us_age_naics_61_table7.txt",
    asOf: "Cohort opened March 2020, measured March 2025",
  },
  blsOtherServices: {
    id: "blsOtherServices",
    title: "Survival of private sector establishments by opening year: Other services (Table 7)",
    publisher: "U.S. Bureau of Labor Statistics, Business Employment Dynamics",
    url: "https://www.bls.gov/bdm/us_age_naics_81_table7.txt",
    asOf: "Cohort opened March 2020, measured March 2025",
    note: "This sector includes civic, social and grantmaking organizations; BLS publishes no separate nonprofit survival table.",
  },
  damodaranMargins: {
    id: "damodaranMargins",
    title: "Operating and net margins by industry (US)",
    publisher: "Aswath Damodaran, NYU Stern School of Business",
    url: "https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/margin.html",
    asOf: "January 2026",
  },
  recurlyChurn: {
    id: "recurlyChurn",
    title: "Churn rate benchmarks",
    publisher: "Recurly Research",
    url: "https://recurly.com/research/churn-rate-benchmarks",
    asOf: "July 2026",
    note: "Recurly labels these rates annual, but they match the monthly churn other studies report. The Garden applies them per month, the cautious reading.",
  },
  shopifyConversion: {
    id: "shopifyConversion",
    title: "Ecommerce conversion rate benchmarks (citing Dynamic Yield, 400+ brands)",
    publisher: "Shopify",
    url: "https://www.shopify.com/blog/ecommerce-conversion-rate",
    asOf: "August 2026",
  },
  chartmogulConversion: {
    id: "chartmogulConversion",
    title: "The SaaS Conversion Report",
    publisher: "ChartMogul",
    url: "https://chartmogul.com/reports/saas-conversion-report/",
    asOf: "January 2026 survey of 200 software products",
  },
  takeRates: {
    id: "takeRates",
    title: "4 strategies for setting marketplace take rates",
    publisher: "TechCrunch (Tanay Jaipuria)",
    url: "https://techcrunch.com/2021/11/17/4-strategies-for-setting-marketplace-take-rates/",
    asOf: "November 2021, analysis of 25+ marketplaces",
  },
  cacPayback: {
    id: "cacPayback",
    title: "LTV to CAC ratio: what benchmark do buyers expect (citing Bessemer's scaling guidance)",
    publisher: "FE International",
    url: "https://www.feinternational.com/blog/ltv-to-cac-ratio-what-benchmark-do-buyers-expect",
    asOf: "September 2026",
  },
} satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;
export type Figure = { value: number; label: string; source: SourceId };

export type StructureBenchmark = {
  // Share of new establishments in the matching sector still open after five years.
  survival5y: Figure;
  survival1y: Figure;
  grossMargin: Figure;
  // Share of visitors or sign-ups who pay. Null where no public benchmark fits.
  conversion: Figure | null;
  // Share of paying customers lost each month. Null for one-time sales.
  monthlyChurn: Figure | null;
  // Share of each transaction a marketplace keeps.
  takeRate: Figure | null;
};

const survival = (sector: "information" | "professional" | "retail" | "education" | "other") => {
  const table = {
    information: { five: 45.6, one: 79.6, source: "blsInformation", name: "Information" },
    professional: { five: 50.8, one: 83.3, source: "blsProfessional", name: "Professional and technical services" },
    retail: { five: 59.7, one: 88.0, source: "blsRetail", name: "Retail trade" },
    education: { five: 58.2, one: 83.5, source: "blsEducation", name: "Educational services" },
    other: { five: 59.9, one: 85.2, source: "blsOtherServices", name: "Other services, incl. civic and grantmaking groups" },
  }[sector];
  return {
    survival5y: { value: table.five / 100, label: `${table.five}% of new ${table.name} establishments still open after 5 years`, source: table.source as SourceId },
    survival1y: { value: table.one / 100, label: `${table.one}% still open after 1 year`, source: table.source as SourceId },
  };
};

const margin = (industry: string, pct: number): Figure => ({ value: pct / 100, label: `${pct}% gross margin, ${industry}`, source: "damodaranMargins" });

export const BENCHMARKS: Record<Structure, StructureBenchmark> = {
  subscription: {
    ...survival("information"),
    grossMargin: margin("Software (System & Application)", 71.72),
    conversion: { value: 0.08, label: "8% median free-to-paid conversion across software products", source: "chartmogulConversion" },
    monthlyChurn: { value: 0.0322, label: "3.22% churn for SaaS", source: "recurlyChurn" },
    takeRate: null,
  },
  product: {
    ...survival("retail"),
    grossMargin: margin("Retail (General)", 33.18),
    conversion: { value: 0.0266, label: "2.66% of store visits end in a purchase", source: "shopifyConversion" },
    monthlyChurn: null,
    takeRate: null,
  },
  service: {
    ...survival("professional"),
    grossMargin: margin("Business & Consumer Services", 33.38),
    conversion: null,
    monthlyChurn: { value: 0.0344, label: "3.44% churn for business and professional services", source: "recurlyChurn" },
    takeRate: null,
  },
  marketplace: {
    ...survival("information"),
    grossMargin: margin("Software (Internet)", 62.58),
    conversion: { value: 0.0266, label: "2.66% of visits end in a purchase", source: "shopifyConversion" },
    monthlyChurn: null,
    takeRate: { value: 0.15, label: "15% to 20% for physical goods, about 30% for digital", source: "takeRates" },
  },
  licensing: {
    ...survival("information"),
    grossMargin: margin("Software (System & Application)", 71.72),
    conversion: null,
    monthlyChurn: null,
    takeRate: null,
  },
  data_product: {
    ...survival("information"),
    grossMargin: margin("Information Services", 34.08),
    conversion: null,
    monthlyChurn: { value: 0.0344, label: "3.44% churn for business and professional services", source: "recurlyChurn" },
    takeRate: null,
  },
  nonprofit: {
    ...survival("other"),
    grossMargin: margin("Business & Consumer Services", 33.38),
    conversion: null,
    monthlyChurn: null,
    takeRate: null,
  },
  hybrid: {
    ...survival("information"),
    grossMargin: margin("Software (Internet)", 62.58),
    conversion: { value: 0.055, label: "5.5% freemium free-to-paid conversion", source: "chartmogulConversion" },
    monthlyChurn: { value: 0.0425, label: "4.25% churn for consumer (ecommerce) subscriptions", source: "recurlyChurn" },
    takeRate: null,
  },
};

// Targets from the same sources, used to judge customer economics.
export const TARGETS = {
  ltvToCac: { value: 3, label: "Lifetime value at least 3 times what it costs to win a customer", source: "cacPayback" as SourceId },
  paybackMonths: { value: 12, label: "Win back what a customer cost within 12 months (small-business target)", source: "cacPayback" as SourceId },
};

// A digital marketplace can usually keep more of each sale than a physical one.
export const DIGITAL_TAKE_RATE = 0.3;

export const sourceFor = (id: SourceId): Source => SOURCES[id];

"use client";

import { useState, type FormEvent } from "react";
import { DELIVERABLES, DELIVERABLE_LABELS, FUNCTIONS, FUNCTION_LABELS, STRUCTURE_LABELS, kpiStatus, type GardenPlan, type Plant, type Structure } from "@/lib/garden-core";
import { SOURCES } from "@/lib/garden-benchmarks";
import {
  ABILITY, ABILITY_LABELS, CUSTOMERS, CUSTOMER_LABELS, NEEDS, NEED_LABELS, combinedOf, defaultProfile, formatPercent,
  type Kpi, type Projection, type SeedProfile, type StructureScore,
} from "@/lib/garden-structure";

type Act = (key: string, payload: Record<string, unknown>, timeoutMs?: number) => Promise<boolean>;

const field = "min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500";
const button = "min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50";
const primary = "min-h-11 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50";
const usd = (value: number) => `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const scoreTone = (score: number) => (score >= 0.7 ? "text-emerald-300" : score >= 0.45 ? "text-amber-200" : "text-rose-300");

function SourceLink({ id }: { id?: string }) {
  if (!id || !(id in SOURCES)) return null;
  const source = SOURCES[id as keyof typeof SOURCES];
  return <a href={source.url} target="_blank" rel="noreferrer noopener" className="text-violet-300 underline" title={`${source.title}, ${source.asOf}`}>{source.publisher}</a>;
}

// ---- Seed: score every structure against the data ---------------------------

export function StructurePanel({ plant, busy, act, configured }: { plant: Plant; busy: string; act: Act; configured: boolean }) {
  const [profile, setProfile] = useState<SeedProfile>(plant.profile ?? defaultProfile(plant.match));
  const analysis = plant.analysis;
  const [choice, setChoice] = useState<Structure | "">("");
  const set = <K extends keyof SeedProfile>(key: K, value: SeedProfile[K]) => setProfile((current) => ({ ...current, [key]: value }));
  const tried = new Set(plant.triedEnvironments.map((entry) => entry.structure));
  const dataPick = analysis ? (analysis.scores.find((score) => !tried.has(score.structure) && !score.breaksAffordability) ?? analysis.scores[0]).structure : null;

  function score(event: FormEvent) {
    event.preventDefault();
    act(`analyze:${plant.id}`, { action: "analyze", id: plant.id, profile });
  }

  return <div className="mt-3 space-y-3">
    <form onSubmit={score} className="rounded-lg border border-slate-700 p-3">
      <p className="font-semibold text-slate-100">What we know about this seed</p>
      <p className="text-xs text-slate-400">Starting guesses from the Exaptation find. Change anything you know better, then score. Scoring is free.</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <label className="text-xs text-slate-400">Who pays
          <select value={profile.customer} onChange={(event) => set("customer", event.target.value as SeedProfile["customer"])} className={`${field} mt-1`}>
            {CUSTOMERS.map((value) => <option key={value} value={value}>{CUSTOMER_LABELS[value]}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-400">How often they need it
          <select value={profile.need} onChange={(event) => set("need", event.target.value as SeedProfile["need"])} className={`${field} mt-1`}>
            {NEEDS.map((value) => <option key={value} value={value}>{NEED_LABELS[value]}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-400">Money they have to spend
          <select value={profile.ability} onChange={(event) => set("ability", event.target.value as SeedProfile["ability"])} className={`${field} mt-1`}>
            {ABILITY.map((value) => <option key={value} value={value}>{ABILITY_LABELS[value]}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-400">Price ($ a month, or per sale)<input value={profile.priceUsd} onChange={(event) => set("priceUsd", Number(event.target.value))} inputMode="decimal" className={`${field} mt-1`} /></label>
        <label className="text-xs text-slate-400">Cost to win a customer ($, estimate)<input value={profile.acquisitionUsd} onChange={(event) => set("acquisitionUsd", Number(event.target.value))} inputMode="decimal" className={`${field} mt-1`} /></label>
        <label className="text-xs text-slate-400">Fixed costs ($ a month)<input value={profile.monthlyFixedUsd} onChange={(event) => set("monthlyFixedUsd", Number(event.target.value))} inputMode="decimal" className={`${field} mt-1`} /></label>
        <label className="text-xs text-slate-400">New customers a month (target)<input value={profile.newCustomersPerMonth} onChange={(event) => set("newCustomersPerMonth", Number(event.target.value))} inputMode="numeric" className={`${field} mt-1`} /></label>
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={profile.twoSided} onChange={(event) => set("twoSided", event.target.checked)} /> Connects two groups (buyers and sellers)</label>
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={profile.digital} onChange={(event) => set("digital", event.target.checked)} /> Delivered digitally</label>
      </div>
      <button type="submit" className={`${button} mt-2`} disabled={Boolean(busy)}>{analysis ? "Score again" : "Score every structure"}</button>
    </form>

    {analysis && <div className="rounded-lg border border-slate-700 p-3">
      <p className="font-semibold text-slate-100">Survival and profit by structure</p>
      <p className="text-xs text-slate-400">Survival starts from the share of new businesses in each sector still open after five years (BLS), then moves with how this seed's numbers hold up in each part of the business. Profit comes from the 12-month projection: how soon a month turns a profit, and where year one ends against its costs. They're ranked on both together, so a structure that survives but never makes money can't come out on top. Estimates from benchmarks, not promises.</p>
      <ul className="mt-2 space-y-2">
        {analysis.scores.map((score) => <StructureRow key={score.structure} score={score} recommended={score.structure === dataPick} />)}
      </ul>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-xs text-slate-400">Plant it as
          <select value={choice || dataPick || ""} onChange={(event) => setChoice(event.target.value as Structure)} className={`${field} mt-1`}>
            {analysis.scores.map((score) => <option key={score.structure} value={score.structure}>{STRUCTURE_LABELS[score.structure]} ({formatPercent(combinedOf(score), 0)}){score.structure === dataPick ? ", the data's pick" : ""}</option>)}
          </select>
        </label>
        <button type="button" className={primary} disabled={Boolean(busy) || !configured} onClick={() => act(`plan:${plant.id}`, { action: "plan", id: plant.id, structure: choice || dataPick }, 300_000)}>
          {busy === `plan:${plant.id}` ? "Writing the plans..." : "Write the full plans"}
        </button>
        {busy === `plan:${plant.id}` && <p role="status" className="w-full text-xs text-slate-400">This writes the marketing, sales, delivery and financial plans and can take two or three minutes.</p>}
        {!configured && <p className="w-full text-xs text-slate-400">Writing the plans needs the Claude key in Vercel. Scoring works now.</p>}
      </div>
      <details className="mt-2 text-xs text-slate-400">
        <summary className="cursor-pointer">Sources</summary>
        <ul className="mt-1 space-y-1">{analysis.sources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer noopener" className="text-violet-300 underline">{source.title}</a>, {source.publisher}, {source.asOf}.{source.note ? ` ${source.note}` : ""}</li>)}</ul>
      </details>
    </div>}
  </div>;
}

function StructureRow({ score, recommended }: { score: StructureScore; recommended: boolean }) {
  return <li className={`rounded-lg border p-2 ${recommended ? "border-emerald-500/60" : "border-slate-800"}`}>
    <details>
      <summary className="cursor-pointer">
        <span className="font-semibold text-slate-100">{STRUCTURE_LABELS[score.structure]}</span>
        <span className="ml-2 text-slate-200">{formatPercent(combinedOf(score), 0)}</span>
        <span className="ml-2 text-xs text-slate-400">survival {formatPercent(score.probability, 0)}{score.profit ? ` · profit ${formatPercent(score.profit.score, 0)}` : " · score again for profit"}</span>
        {recommended && <span className="ml-2 text-xs text-emerald-300">the data's pick</span>}
        {score.breaksAffordability && <span className="ml-2 text-xs text-rose-300">breaks the affordability rule</span>}
        <span className="mt-1 block text-xs text-slate-400">{FUNCTIONS.map((key) => <span key={key} className={`mr-3 ${scoreTone(score.functions[key].score)}`}>{FUNCTION_LABELS[key].split(" ")[0]} {formatPercent(score.functions[key].score, 0)}</span>)}</span>
      </summary>
      <div className="mt-2 space-y-1 text-xs text-slate-300">
        <p>Starting point: {formatPercent(score.baseRate)} of new businesses in its sector are still open after five years.</p>
        {score.profit && <div>
          <p className="font-medium text-slate-200">Profit: {formatPercent(score.profit.score, 0)}</p>
          <ul className="ml-3 list-disc">{score.profit.drivers.map((driver, index) => <li key={index}>{driver.text}{driver.source ? <> (<SourceLink id={driver.source} />)</> : null}{driver.assumption ? " (your estimate or a rule of thumb)" : ""}</li>)}</ul>
          <p className="mt-1 text-slate-400">Combined: the square root of survival times profit, so both have to be good.</p>
        </div>}
        {FUNCTIONS.map((key) => <div key={key}>
          <p className="font-medium text-slate-200">{FUNCTION_LABELS[key]}: {formatPercent(score.functions[key].score, 0)}</p>
          <ul className="ml-3 list-disc">{score.functions[key].drivers.map((driver, index) => <li key={index}>{driver.text}{driver.source ? <> (<SourceLink id={driver.source} />)</> : null}{driver.assumption ? " (your estimate or a rule of thumb)" : ""}</li>)}</ul>
        </div>)}
      </div>
    </details>
  </li>;
}

// ---- Planted: the four plans and the financial book -------------------------

export function DeliverablesView({ plan }: { plan: GardenPlan }) {
  if (!plan.deliverables) return null;
  return <div className="space-y-2">
    {DELIVERABLES.map((key) => {
      const deliverable = plan.deliverables![key];
      return <details key={key} className="rounded-lg border border-slate-800 p-2">
        <summary className="cursor-pointer font-semibold text-slate-100">{DELIVERABLE_LABELS[key]}</summary>
        <p className="mt-2 text-slate-300">{deliverable.summary}</p>
        {deliverable.sections.map((section) => <div key={section.heading} className="mt-2">
          <p className="font-medium text-slate-200">{section.heading}</p>
          <ul className="ml-4 list-disc text-slate-300">{section.points.map((point, index) => <li key={index}>{point}</li>)}</ul>
        </div>)}
        {key === "financialBook" && plan.projection && <ProjectionTable projection={plan.projection} />}
      </details>;
    })}
  </div>;
}

export function ProjectionTable({ projection }: { projection: Projection }) {
  return <div className="mt-3 overflow-x-auto">
    <p className="font-medium text-slate-200">First 12 months, worked out from the benchmarks and your numbers</p>
    <p className="text-xs text-slate-400">
      {projection.breakEvenMonth ? `Profitable from month ${projection.breakEvenMonth}.` : "Not profitable within 12 months at these numbers."}
      {" "}Lowest cash point {usd(projection.lowestCashUsd)}.{projection.customersToBreakEven !== null ? ` ${projection.customersToBreakEven} paying customers cover the fixed costs.` : ""}
    </p>
    <table className="mt-1 w-full text-left text-xs text-slate-300">
      <thead className="text-slate-500"><tr><th>Month</th><th>Customers</th><th>Revenue</th><th>Gross profit</th><th>Winning customers</th><th>Fixed</th><th>Profit</th><th>Running total</th></tr></thead>
      <tbody>{projection.months.map((row) => <tr key={row.month}>
        <td>{row.month}</td><td>{row.customers}</td><td>{usd(row.revenueUsd)}</td><td>{usd(row.grossProfitUsd)}</td><td>{usd(row.acquisitionUsd)}</td><td>{usd(row.fixedUsd)}</td>
        <td className={row.netUsd >= 0 ? "text-emerald-300" : "text-rose-300"}>{usd(row.netUsd)}</td><td>{usd(row.cumulativeUsd)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

// ---- Growing: the plan's targets against real numbers ------------------------

const formatKpi = (kpi: Kpi, value: number) => (kpi.unit === "percent" ? formatPercent(value) : kpi.unit === "usd" ? usd(value) : `${Math.round(value * 10) / 10}x`);

export function KpiTable({ plant }: { plant: Plant }) {
  if (!plant.kpis?.length) return null;
  const statuses = kpiStatus(plant.kpis, plant.metrics);
  return <div className="overflow-x-auto">
    <p className="font-semibold text-slate-100">The plan's targets, last four weeks</p>
    <table className="mt-1 w-full text-left text-xs text-slate-300">
      <thead className="text-slate-500"><tr><th>Part</th><th>Measure</th><th>Target</th><th>Actual</th><th>Status</th></tr></thead>
      <tbody>{statuses.map(({ kpi, actual, status }) => <tr key={kpi.key}>
        <td>{FUNCTION_LABELS[kpi.branch].split(" ")[0]}</td>
        <td>{kpi.label}{kpi.source ? <> (<SourceLink id={kpi.source} />)</> : null}</td>
        <td>{kpi.better === "higher" ? "at least " : "at most "}{formatKpi(kpi, kpi.target)}</td>
        <td>{actual === null ? "Not logged" : formatKpi(kpi, actual)}</td>
        <td className={status === "on_track" ? "text-emerald-300" : status === "off_track" ? "text-rose-300" : "text-slate-500"}>{status === "on_track" ? "On target" : status === "off_track" ? "Off target" : "No data yet"}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

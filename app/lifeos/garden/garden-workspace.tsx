"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "@/app/components/StableLink";
import { clientApi, clientErrorMessage } from "@/lib/client-api";
import { DeliverablesView, KpiTable, StructurePanel } from "./garden-data";
import type { HandoffItem } from "@/lib/exaptation-handoff";
import { formatPercent } from "@/lib/garden-structure";
import {
  BRAND_LABELS, CARE_LABELS, FUNCTIONS, FUNCTION_LABELS, PLANT_STAGES, STAGE_LABELS, STRUCTURE_LABELS, VERDICTS, VERDICT_LABELS,
  careSignal, economicsMath, exaptationLink, feedbackSubject, isoWeek, suggestDecision,
  type Hypothesis, type Plant, type PlantStage, type Verdict,
} from "@/lib/garden-core";

type Status = {
  plants: Plant[];
  tray: HandoffItem[];
  configured: boolean;
  budget: { spentUsd: number; monthlyCapUsd: number; remainingUsd: number; allowed: boolean } | null;
  sieve: { minPriority: number; minConfidence: number };
  dailyPlans: number;
};

const card = "min-w-0 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";
const inner = "rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-sm";
const button = "min-h-11 rounded-lg border border-slate-600 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-50";
const primary = "min-h-11 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50";
const field = "min-h-11 w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500";
const usd = (value: number) => `$${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

const stageIntro: Record<PlantStage, string> = {
  seed: "Passed the sieve. Score every business structure against real data, then write the full plans for the best one.",
  planted: "Record each test's number. The Garden suggests grow, replant or kill once the must-pass tests are in.",
  growing: "Water it weekly with real numbers. The Garden says when to prune or transplant.",
  transplanted: "Scaled up, moved to a bigger brand, or sold.",
  composted: "Stopped at the sieve, killed after testing, or cut by hand. The lesson is kept.",
};

export default function GardenWorkspace() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = () => clientApi<Status>("/api/lifeos/garden").then(setStatus).catch((caught) => setError(clientErrorMessage(caught)));
  useEffect(() => { load(); }, []);

  async function act(key: string, payload: Record<string, unknown>, timeoutMs?: number) {
    if (busy) return false;
    setBusy(key);
    setError("");
    try {
      await clientApi("/api/lifeos/garden", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }, timeoutMs);
      await load();
      return true;
    } catch (caught) {
      setError(clientErrorMessage(caught));
      return false;
    } finally {
      setBusy("");
    }
  }

  const plants = status?.plants ?? [];
  return <div className="space-y-4">
    <section className={card} aria-labelledby="garden-status">
      <h3 id="garden-status" className="text-lg font-semibold">How it flows</h3>
      <p className="mt-1 text-sm text-slate-300">
        Seed from the <Link href="/lifeos/exaptation" className="text-violet-300 underline">Exaptation Engine</Link>, then the sieve (free), the garden plan (structure, brand, the five business functions, the numbers), test and decide, and weekly nurturing. What customers say can go back to the engine as a new seed.
      </p>
      <p className="mt-2 text-xs text-slate-400">
        Build for the people struggling the most, keep it affordable, give people more resources. Cut what doesn't work, grow what does.
      </p>
      {status && <p className="mt-2 text-xs text-slate-400">
        {status.configured
          ? status.budget ? `Engine budget this month: ${usd(status.budget.spentUsd)} of ${usd(status.budget.monthlyCapUsd)} used. Up to ${status.dailyPlans} garden plans a day.` : ""
          : "Garden plans need the ANTHROPIC_API_KEY in the LaunchPAD Vercel project. Everything else works now."}
      </p>}
      {error && <p role="alert" className="mt-3 rounded-xl border border-red-500/60 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
    </section>

    <section className={card} aria-labelledby="tray-heading">
      <h3 id="tray-heading" className="text-lg font-semibold">Seed tray</h3>
      <p className="mt-1 text-sm text-slate-400">
        Finds from the hand-off queue. Bringing one in runs the free sieve: real and in use, people want it, our principle, we can build it, risk, priority {status?.sieve.minPriority ?? 60}+ and confidence {status?.sieve.minConfidence ?? 50}+, and not a repeat failure.
      </p>
      {status && !status.tray.length && <p className="mt-3 text-sm text-slate-500">No finds waiting. Run the Exaptation Engine, or send a result to the hand-off queue.</p>}
      <ul className="mt-3 space-y-2">
        {status?.tray.map((item) => <li key={item.id} className={`${inner} flex flex-wrap items-start justify-between gap-2`}>
          <div className="min-w-0">
            <p className="font-semibold text-slate-100">{item.match.thing} to {item.match.targetField}</p>
            <p className="text-slate-300">{item.match.proposedUse}</p>
            <p className="text-xs text-slate-400">Priority {item.match.priority} · confidence {item.match.confidence}</p>
          </div>
          <button type="button" className={button} disabled={Boolean(busy)} onClick={() => act(`add:${item.id}`, { action: "add", handoffId: item.id })}>{busy === `add:${item.id}` ? "Sieving..." : "Bring in"}</button>
        </li>)}
      </ul>
    </section>

    {PLANT_STAGES.map((stage) => {
      const group = plants.filter((plant) => plant.stage === stage);
      if (!group.length) return null;
      return <section key={stage} className={card} aria-labelledby={`stage-${stage}`}>
        <h3 id={`stage-${stage}`} className="text-lg font-semibold">{STAGE_LABELS[stage]} <span className="text-sm font-normal text-slate-400">({group.length})</span></h3>
        <p className="mt-1 text-sm text-slate-400">{stageIntro[stage]}</p>
        <ul className="mt-3 space-y-3">
          {group.map((plant) => <PlantCard key={plant.id} plant={plant} busy={busy} act={act} configured={Boolean(status?.configured)} />)}
        </ul>
      </section>;
    })}
  </div>;
}

type Act = (key: string, payload: Record<string, unknown>, timeoutMs?: number) => Promise<boolean>;

function PlantCard({ plant, busy, act, configured }: { plant: Plant; busy: string; act: Act; configured: boolean }) {
  const [note, setNote] = useState("");
  const m = plant.match;
  return <li className={inner}>
    <p className="font-semibold text-slate-100">{m.thing} to {m.targetField}</p>
    <p className="text-slate-300">{m.proposedUse}</p>
    <p className="text-xs text-slate-400">Used today in {m.sourceField}: {m.sourceUse} · priority {m.priority} · confidence {m.confidence}{plant.plantedAnyway ? " · planted past the sieve" : ""}</p>

    {plant.sieve && (plant.stage === "seed" || plant.stage === "composted") && <details className="mt-2" open={!plant.sieve.passed && plant.stage === "composted" && !plant.plan}>
      <summary className="cursor-pointer text-violet-300">Sieve: {plant.sieve.checks.filter((check) => check.passed).length} of {plant.sieve.checks.length} checks passed</summary>
      <ul className="mt-2 space-y-1">
        {plant.sieve.checks.map((check) => <li key={check.key} className={check.passed ? "text-slate-300" : "text-amber-200"}>{check.passed ? "Pass" : "Stop"}: {check.label}. {check.detail}</li>)}
      </ul>
    </details>}

    {plant.stage === "composted" && plant.compostReason && <p className="mt-2 text-amber-200">{plant.compostReason}</p>}

    {plant.triedEnvironments.length > 0 && <p className="mt-2 text-xs text-slate-400">Tried before: {plant.triedEnvironments.map((entry) => `${STRUCTURE_LABELS[entry.structure]} at ${BRAND_LABELS[entry.brand]}`).join("; ")}</p>}

    {plant.stage === "seed" && <StructurePanel plant={plant} busy={busy} act={act} configured={configured} />}

    {plant.plan && plant.stage !== "seed" && <PlanView plant={plant} />}
    {plant.stage === "planted" && <TestsView plant={plant} busy={busy} act={act} />}
    {(plant.stage === "growing" || plant.stage === "transplanted") && <NurtureView plant={plant} busy={busy} act={act} />}
    {(plant.stage === "planted" || plant.stage === "growing" || plant.stage === "transplanted") && <FeedbackView plant={plant} busy={busy} act={act} />}

    <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-800 pt-3">
      <label className="min-w-0 flex-1 text-xs text-slate-400">Note
        <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} className={`${field} mt-1`} placeholder={plant.stage === "composted" ? "Why plant it anyway" : "Why"} />
      </label>
      {plant.stage === "composted" && !plant.plan && plant.sieve && !plant.sieve.passed && <button type="button" className={button} disabled={Boolean(busy)} onClick={() => act(`any:${plant.id}`, { action: "plant_anyway", id: plant.id, note })}>Plant anyway</button>}
      {plant.stage !== "composted" && <button type="button" className={button} disabled={Boolean(busy)} onClick={() => act(`cut:${plant.id}`, { action: "compost", id: plant.id, note })}>Cut it</button>}
      {plant.stage === "composted" && <button type="button" className={button} disabled={Boolean(busy)} onClick={() => act(`rm:${plant.id}`, { action: "remove", id: plant.id })}>Remove</button>}
    </div>

    <details className="mt-2">
      <summary className="cursor-pointer text-xs text-slate-400">History</summary>
      <ul className="mt-1 space-y-0.5 text-xs text-slate-400">{plant.history.map((entry, index) => <li key={index}>{entry.at.slice(0, 10)}: {entry.what}</li>)}</ul>
    </details>
  </li>;
}

function PlanView({ plant }: { plant: Plant }) {
  const plan = plant.plan!;
  const math = economicsMath(plan.economics);
  return <details className="mt-3" open={plant.stage === "planted"}>
    <summary className="cursor-pointer font-semibold text-emerald-200">Garden plan: {STRUCTURE_LABELS[plan.structure]} at {BRAND_LABELS[plan.brand]}{plan.probability !== undefined ? `, ${formatPercent(plan.probability, 0)} estimated chance of surviving` : ""}</summary>
    <div className="mt-2 space-y-3 text-slate-300">
      {plan.chosenBy && <p className="text-xs text-slate-400">{plan.chosenBy === "data" ? "The data's pick from scoring every structure." : "Your pick over the data's top structure."}</p>}
      <p><span className="font-semibold text-slate-100">Why this structure:</span> {plan.structureWhy}</p>
      {plan.runnersUp.length > 0 && <ul className="text-xs text-slate-400">{plan.runnersUp.map((entry) => <li key={entry.structure}>Not {STRUCTURE_LABELS[entry.structure]}: {entry.whyNot}</li>)}</ul>}
      <p><span className="font-semibold text-slate-100">Why this brand:</span> {plan.brandWhy}{plan.brand === "new_brand" && plan.newBrandIdea ? ` Idea: ${plan.newBrandIdea}` : ""}</p>
      <div>
        <p className="font-semibold text-slate-100">The five parts of the business, in short</p>
        <ul className="mt-1 space-y-2">
          {FUNCTIONS.map((key) => <li key={key}>
            <p className="font-medium text-slate-200">{FUNCTION_LABELS[key]}</p>
            <p>{plan.functions[key].plan}</p>
            <p className="text-xs text-slate-400">Must be true: {plan.functions[key].riskiestAssumption} · First step: {plan.functions[key].firstStep}</p>
          </li>)}
        </ul>
      </div>
      <p>
        <span className="font-semibold text-slate-100">The numbers:</span> {usd(plan.economics.priceUsd)} {plan.economics.pricePer}, costs {usd(plan.economics.unitCostUsd)} to serve, {usd(plan.economics.monthlyFixedUsd)} a month to run.
        {" "}Margin {usd(math.marginUsd)}{math.marginPct !== null ? ` (${math.marginPct}%)` : ""}. {math.breakEvenUnits !== null ? `Breaks even at ${math.breakEvenUnits} a month.` : "It loses money on every sale at this price."}
      </p>
      {plan.economics.affordabilityNote && <p className="text-xs text-slate-400">Affordability: {plan.economics.affordabilityNote}</p>}
      <p><span className="font-semibold text-slate-100">Our principle:</span> for {plan.principle.whoStrugglesMost}. {plan.principle.howItLowersCost} {plan.principle.resourcesGiven}</p>
      <DeliverablesView plan={plan} />
      <p className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-2 text-amber-100"><span className="font-semibold">The case for killing it:</span> {plan.killCase}</p>
      <p className="text-xs text-slate-500">Plan cost {usd(plan.costUsd)} on {plan.createdAt.slice(0, 10)}.</p>
    </div>
  </details>;
}

function TestsView({ plant, busy, act }: { plant: Plant; busy: string; act: Act }) {
  const suggestion = suggestDecision(plant.tests);
  const [verdict, setVerdict] = useState<Verdict>(suggestion.verdict);
  const [note, setNote] = useState("");
  useEffect(() => { setVerdict(suggestion.verdict); }, [suggestion.verdict]);
  return <div className="mt-3 space-y-3">
    {plant.plan?.keyQuestion && <p className="font-semibold text-slate-100">Key question: {plant.plan.keyQuestion}</p>}
    <ul className="space-y-2">
      {plant.tests.map((test) => <TestRow key={test.id} plantId={plant.id} test={test} busy={busy} act={act} />)}
    </ul>
    <div className="rounded-lg border border-slate-700 p-3">
      <p className="font-semibold text-slate-100">Suggested: {VERDICT_LABELS[suggestion.verdict]}</p>
      <ul className="mt-1 text-xs text-slate-400">{suggestion.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="text-xs text-slate-400">Your call
          <select value={verdict} onChange={(event) => setVerdict(event.target.value as Verdict)} className={`${field} mt-1`}>
            {VERDICTS.map((option) => <option key={option} value={option}>{VERDICT_LABELS[option]}</option>)}
          </select>
        </label>
        {verdict !== suggestion.verdict && <label className="min-w-0 flex-1 text-xs text-slate-400">Why you're choosing differently
          <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} className={`${field} mt-1`} />
        </label>}
        <button type="button" className={primary} disabled={Boolean(busy) || (verdict !== suggestion.verdict && !note.trim())} onClick={() => act(`decide:${plant.id}`, { action: "decide", id: plant.id, verdict, note })}>Apply</button>
      </div>
    </div>
  </div>;
}

function TestRow({ plantId, test, busy, act }: { plantId: string; test: Hypothesis; busy: string; act: Act }) {
  const [result, setResult] = useState(test.result !== undefined ? String(test.result) : "");
  const [note, setNote] = useState(test.note ?? "");
  const tone = test.status === "passed" ? "text-emerald-300" : test.status === "failed" ? "text-rose-300" : "text-slate-400";
  const lines = test.comparator === "at_least" ? `passes at ${test.passAt} or more, fails at ${test.killAt} or less` : `passes at ${test.passAt} or less, fails at ${test.killAt} or more`;
  function save(event: FormEvent) {
    event.preventDefault();
    act(`test:${test.id}`, { action: "test", id: plantId, testId: test.id, result: Number(result), note });
  }
  return <li className="rounded-lg border border-slate-800 p-2">
    <p className="text-xs uppercase tracking-wide text-slate-500">{FUNCTION_LABELS[test.branch]}{test.mustPass ? " · must pass" : ""} · <span className={tone}>{test.status}</span></p>
    <p className="font-medium text-slate-100">{test.statement}</p>
    <p className="text-slate-300">{test.test}</p>
    <p className="text-xs text-slate-400">Measure: {test.metric}; {lines}. About {usd(test.costUsd)} and {test.days} days.</p>
    <form onSubmit={save} className="mt-2 flex flex-wrap items-end gap-2">
      <label className="w-28 text-xs text-slate-400">Result
        <input value={result} onChange={(event) => setResult(event.target.value)} inputMode="decimal" className={`${field} mt-1`} />
      </label>
      <label className="min-w-0 flex-1 text-xs text-slate-400">Note
        <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} className={`${field} mt-1`} />
      </label>
      <button type="submit" className={button} disabled={Boolean(busy) || result.trim() === "" || !Number.isFinite(Number(result))}>Save</button>
    </form>
  </li>;
}

const WEEK_FIELDS = [
  ["revenueUsd", "Revenue ($)"],
  ["costUsd", "Cost to serve ($)"],
  ["marketingUsd", "Marketing spend ($)"],
  ["otherCostUsd", "Other costs ($)"],
  ["customers", "Paying customers now"],
  ["newCustomers", "New customers"],
  ["lostCustomers", "Customers lost"],
  ["leads", "Visitors or sign-ups"],
] as const;
type WeekField = (typeof WEEK_FIELDS)[number][0];
const emptyWeek = () => Object.fromEntries(WEEK_FIELDS.map(([key]) => [key, ""])) as Record<WeekField, string>;

function NurtureView({ plant, busy, act }: { plant: Plant; busy: string; act: Act }) {
  const [week, setWeek] = useState(isoWeek(new Date()));
  const [values, setValues] = useState(emptyWeek());
  const [note, setNote] = useState("");
  const care = careSignal(plant.metrics);
  async function save(event: FormEvent) {
    event.preventDefault();
    const metrics: Record<string, unknown> = { week, note };
    for (const [key] of WEEK_FIELDS) if (values[key].trim() !== "") metrics[key] = Number(values[key]);
    const ok = await act(`water:${plant.id}`, { action: "water", id: plant.id, metrics });
    if (ok) { setValues(emptyWeek()); setNote(""); }
  }
  return <div className="mt-3 space-y-3">
    <p className="font-semibold text-slate-100">{CARE_LABELS[care.signal]}: <span className="font-normal text-slate-300">{care.reason}</span></p>
    <KpiTable plant={plant} />
    {plant.metrics.length > 0 && <table className="w-full text-left text-xs text-slate-300">
      <thead className="text-slate-500"><tr><th>Week</th><th>Revenue</th><th>All costs</th><th>Customers</th><th>New</th><th>Lost</th></tr></thead>
      <tbody>{plant.metrics.slice(-8).map((entry) => <tr key={entry.week}><td>{entry.week}</td><td>{usd(entry.revenueUsd)}</td><td>{usd(entry.costUsd + (entry.marketingUsd ?? 0) + (entry.otherCostUsd ?? 0))}</td><td>{entry.customers}</td><td>{entry.newCustomers ?? "-"}</td><td>{entry.lostCustomers ?? "-"}</td></tr>)}</tbody>
    </table>}
    {plant.stage === "growing" && <>
      <form onSubmit={save} className="grid gap-2 sm:grid-cols-3">
        <label className="text-xs text-slate-400">Week<input value={week} onChange={(event) => setWeek(event.target.value)} className={`${field} mt-1`} placeholder="2027-W02" /></label>
        {WEEK_FIELDS.map(([key, label]) => <label key={key} className="text-xs text-slate-400">{label}
          <input value={values[key]} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} inputMode="decimal" className={`${field} mt-1`} />
        </label>)}
        <label className="text-xs text-slate-400 sm:col-span-2">Note<input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} className={`${field} mt-1`} /></label>
        <div className="flex items-end"><button type="submit" className={button} disabled={Boolean(busy)}>Water it</button></div>
      </form>
      <CareButtons plant={plant} busy={busy} act={act} />
    </>}
  </div>;
}

function CareButtons({ plant, busy, act }: { plant: Plant; busy: string; act: Act }) {
  const [note, setNote] = useState("");
  return <div className="flex flex-wrap items-end gap-2">
    <label className="min-w-0 flex-1 text-xs text-slate-400">What you're cutting, or where it's going
      <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} className={`${field} mt-1`} />
    </label>
    <button type="button" className={button} disabled={Boolean(busy) || !note.trim()} onClick={() => act(`prune:${plant.id}`, { action: "prune", id: plant.id, note }).then((ok) => ok && setNote(""))}>Prune</button>
    <button type="button" className={button} disabled={Boolean(busy)} onClick={() => act(`move:${plant.id}`, { action: "transplant", id: plant.id, note })}>Transplant</button>
  </div>;
}

function FeedbackView({ plant, busy, act }: { plant: Plant; busy: string; act: Act }) {
  const [note, setNote] = useState("");
  return <details className="mt-3">
    <summary className="cursor-pointer text-violet-300">What people are saying ({plant.feedback.length})</summary>
    <ul className="mt-2 space-y-1">
      {plant.feedback.map((entry) => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 text-slate-300">{entry.text}</span>
        <Link
          href={exaptationLink(feedbackSubject(plant, entry))}
          onClick={async (click) => {
            if (entry.sentToExaptation) return;
            // Save the mark first, then open the Exaptation tab with the problem filled in.
            click.preventDefault();
            const href = exaptationLink(feedbackSubject(plant, entry));
            await act(`sent:${entry.id}`, { action: "feedback_sent", id: plant.id, feedbackId: entry.id });
            window.location.assign(href);
          }}
          className="text-xs text-violet-300 underline"
        >{entry.sentToExaptation ? "Sent as a seed; send again" : "Turn into a new seed"}</Link>
      </li>)}
    </ul>
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-xs text-slate-400">Add what a customer said
        <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={600} className={`${field} mt-1`} />
      </label>
      <button type="button" className={button} disabled={Boolean(busy) || !note.trim()} onClick={() => act(`fb:${plant.id}`, { action: "feedback", id: plant.id, note }).then((ok) => ok && setNote(""))}>Add</button>
    </div>
  </details>;
}

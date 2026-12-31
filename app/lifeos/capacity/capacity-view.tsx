import { STAGES, STALE_DAYS, capacityLevel, showHours, stepHours, summarize, type CapacityGroup, type CapacityLevel, type CapacityReading, type StepKind } from "@/lib/capacity";
import { daysBetween } from "@/lib/lifeos-scorecard";

const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const label = (day: string) => shortDate.format(new Date(`${day}T00:00:00Z`));
const card = "rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5";
const kindOrder: StepKind[] = ["REAL", "QUICK", "CLOSE"];
const levels: Record<CapacityLevel, { headline: string; badge: string; style: string }> = {
  ROOM: { headline: "You have room", badge: "Room", style: "border-emerald-600 text-emerald-200" },
  FULL: { headline: "Your plate is full", badge: "Full", style: "border-amber-600 text-amber-200" },
  OVER: { headline: "Your plate is over full", badge: "Reel it in", style: "border-rose-500 text-rose-200" },
};
const kinds: Record<StepKind, { name: string; help: string }> = {
  REAL: { name: "Need real time", help: "Half an hour or more" },
  QUICK: { name: "Quick", help: "15 minutes or less" },
  CLOSE: { name: "Finished", help: "Look and close" },
};

function Group({ group, place }: { group: CapacityGroup; place: number | null }) {
  const steps = [...group.steps].sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind));
  const top = <>
    <span className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 break-words font-semibold text-slate-100">{place !== null && <span className="mr-2 tabular-nums text-violet-200">{place}</span>}{group.name}</span>
      <span className="shrink-0 text-sm tabular-nums text-slate-300">{steps.length ? showHours(stepHours(steps)) : "Nothing waiting"}</span>
    </span>
    {group.status && <span className="mt-0.5 block text-sm leading-5 text-slate-400">{group.status}</span>}
    {group.stage !== null && <span className="mt-2 grid grid-cols-4 gap-1" role="img" aria-label={`Stage ${group.stage} of 4: ${STAGES[group.stage - 1]}`}>
      {STAGES.map((stage, index) => <span key={stage} className={`h-1.5 rounded-full ${index < group.stage! ? "bg-violet-300" : "bg-slate-700"}`} />)}
    </span>}
  </>;
  if (!steps.length) return <li className="py-3">{top}</li>;
  return <li><details>
    <summary className="cursor-pointer list-none rounded-lg py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300 [&::-webkit-details-marker]:hidden">{top}<span className="mt-1.5 block text-sm font-semibold text-violet-200">{steps.length} step{steps.length === 1 ? "" : "s"} of yours</span></summary>
    <ul className="mb-3 space-y-2 border-l-2 border-slate-700 pl-3 text-sm leading-5">
      {steps.map((step, index) => <li key={index} className="flex justify-between gap-3">
        <span className="min-w-0 break-words text-slate-200">{step.kind === "CLOSE" && "Close: "}{step.title}{step.when && <span className="ml-1.5 font-semibold text-amber-200">{step.when}</span>}</span>
        <span className="shrink-0 tabular-nums text-slate-400">{step.minutes} min</span>
      </li>)}
    </ul>
  </details></li>;
}

export default function CapacityView({ reading, hoursPerWeek, history, today }: { reading: CapacityReading; hoursPerWeek: number; history: Array<{ readOn: string; hours: number }>; today: string }) {
  const { hours, smallHours, smallCount, level, clearsWithSmall, kinds: byKind } = summarize(reading, hoursPerWeek);
  const { headline, badge, style } = levels[level];
  const half = hoursPerWeek / 2;
  const scale = Math.max(hours * 1.15, hoursPerWeek * 1.35);
  const at = (value: number) => `${Math.round((value / scale) * 1000) / 10}%`;
  const age = daysBetween(reading.readOn, today);
  const line = reading.groups.filter(({ inLine }) => inLine);
  const rest = reading.groups.filter(({ inLine }) => !inLine);
  const longest = Math.max(...history.map((item) => item.hours), hoursPerWeek);
  const next = level === "ROOM" ? "You can add something new."
    : level === "FULL" ? "Finish one thing before you add another."
    : `Start nothing new yet. Clearing the ${smallCount} finished and quick steps takes about ${showHours(smallHours)}${clearsWithSmall ? " and brings you back under the line." : ". After that, set something aside."}`;

  return <>
    <header>
      <h2 className="text-3xl font-bold tracking-tight">Capacity</h2>
      <p className={`mt-1 text-sm ${age > STALE_DAYS ? "font-semibold text-amber-200" : "text-slate-400"}`}>Read {label(reading.readOn)}{age > STALE_DAYS && `, ${age} days ago. Load a new reading before you go by this.`}</p>
    </header>

    <section className={card} aria-labelledby="capacity-now">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="capacity-now" className="text-xl font-bold">{level === "OVER" && hours <= hoursPerWeek * 1.15 ? "Your plate is just over full" : headline}</h3>
        <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${style}`}>{badge}</span>
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums">{showHours(hours)} <span className="text-base font-medium text-slate-400">waiting, {showHours(hoursPerWeek)} a week</span></p>
      <div className="relative mt-4 h-5 overflow-hidden rounded-full bg-slate-700" role="img" aria-label={`${showHours(hours)} waiting against ${showHours(hoursPerWeek)} a week`}>
        <span className={`absolute inset-y-0 left-0 ${level === "ROOM" ? "bg-emerald-300" : "bg-amber-300"}`} style={{ width: at(Math.min(hours, hoursPerWeek)) }} />
        {level === "OVER" && <span className="absolute inset-y-0 bg-rose-400" style={{ left: at(hoursPerWeek), width: at(hours - hoursPerWeek) }} />}
        <span className="absolute inset-y-0 w-0.5 bg-slate-950" style={{ left: at(half) }} />
        <span className="absolute inset-y-0 w-1 bg-slate-950" style={{ left: at(hoursPerWeek) }} />
      </div>
      <div className="mt-2 flex text-xs leading-4 text-slate-400" aria-hidden="true">
        <span className={level === "ROOM" ? "font-semibold text-slate-100" : ""} style={{ width: at(half) }}>Room<br />to {half} h</span>
        <span className={level === "FULL" ? "font-semibold text-slate-100" : ""} style={{ width: at(half) }}>Full<br />to {hoursPerWeek} h</span>
        <span className={level === "OVER" ? "font-semibold text-slate-100" : ""}>Reel it in<br />over {hoursPerWeek} h</span>
      </div>
      <p className="mt-4 leading-6 text-slate-100">{next}</p>
      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-700 pt-4">
        {[...byKind].reverse().map(({ kind, count, hours: spent }) => <div key={kind} className="flex min-w-0 flex-col">
          <dt className="order-2 text-sm leading-5 text-slate-300">{kinds[kind].name}<span className="block text-xs leading-4 text-slate-400">{kinds[kind].help}, {showHours(spent)} in all</span></dt>
          <dd className="order-1 text-2xl font-bold tabular-nums">{count}</dd>
        </div>)}
      </dl>
    </section>

    {line.length > 0 && <section className={card} aria-labelledby="capacity-line">
      <h3 id="capacity-line" className="text-lg font-semibold">Launch line</h3>
      <p className="mt-1 text-sm leading-6 text-slate-400">One launches at a time. The rest keep building and wait their turn.</p>
      <p className="mt-3 grid grid-cols-4 gap-1 text-xs leading-4 text-slate-400" aria-hidden="true">{STAGES.map((stage) => <span key={stage}>{stage}</span>)}</p>
      <ul className="mt-1 divide-y divide-slate-800">{line.map((group, index) => <Group key={group.name} group={group} place={index + 1} />)}</ul>
    </section>}

    {rest.length > 0 && <section className={card} aria-labelledby="capacity-rest">
      <h3 id="capacity-rest" className="text-lg font-semibold">Everything else</h3>
      <ul className="mt-1 divide-y divide-slate-800">{rest.map((group) => <Group key={group.name} group={group} place={null} />)}</ul>
    </section>}

    {history.length > 1 && <section className={card} aria-labelledby="capacity-history">
      <h3 id="capacity-history" className="text-lg font-semibold">Is the pile growing?</h3>
      <ol className="mt-3 space-y-2">{history.slice(-8).map((item) => <li key={item.readOn} className="grid grid-cols-[3.5rem_minmax(0,1fr)_5rem] items-center gap-2 text-sm tabular-nums">
        <span className="text-slate-400">{label(item.readOn)}</span>
        <span className="relative h-2.5 rounded-full bg-slate-700"><span className={`absolute inset-y-0 left-0 rounded-full ${capacityLevel(item.hours, hoursPerWeek) === "OVER" ? "bg-rose-400" : "bg-amber-300"}`} style={{ width: `${Math.round((item.hours / longest) * 100)}%` }} /></span>
        <span className="text-right text-slate-300">{showHours(item.hours)}</span>
      </li>)}</ol>
    </section>}

    <section className={card} aria-labelledby="capacity-rule">
      <h3 id="capacity-rule" className="text-lg font-semibold">The rule</h3>
      <p className="mt-1 text-sm leading-6 text-slate-300">A proposal you can change, not a measured fact. It adds up the time your own steps would take and compares that with one protected week. Under half a week, there&apos;s room. Up to a full week, finish before you add. Over a week, start nothing new. The minutes are estimates.</p>
      {reading.notes.length > 0 && <ul className="mt-3 space-y-2 border-t border-slate-700 pt-3 text-sm leading-6 text-slate-300">{reading.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
    </section>
  </>;
}

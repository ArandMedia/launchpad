import { notFound } from "next/navigation";
import Link from "@/app/components/StableLink";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { loadSprint, type SprintData } from "@/lib/lifeos-scorecard-data";
import { formatAmount, shiftDay, type TargetStatus } from "@/lib/lifeos-scorecard";
import { nowInChicago } from "@/lib/lifeos-time";
import { SprintReview, SprintSetup } from "./sprint-forms";

export const dynamic = "force-dynamic";

const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const label = (day: string) => shortDate.format(new Date(`${day}T00:00:00Z`));
const areas = { HEALTH: "Health", WEALTH: "Wealth", ARANDMEDIA: "Business" } as const;
const badges: Record<TargetStatus, { text: string; style: string }> = {
  NO_DATA: { text: "No numbers yet", style: "border-slate-600 text-slate-300" },
  BASELINE: { text: "Starting point set", style: "border-slate-600 text-slate-300" },
  BEHIND: { text: "Behind pace", style: "border-amber-600 text-amber-200" },
  ON_PACE: { text: "On pace", style: "border-emerald-600 text-emerald-200" },
  REACHED: { text: "Target reached", style: "border-emerald-400 bg-emerald-300/15 text-emerald-100" },
};

function changeLine({ measure, progress }: SprintData["targets"][number]) {
  const { recent, previous } = progress;
  if (measure.kind === "SUM") return `${formatAmount(recent ?? 0, measure.unit)} in the last 7 days, ${formatAmount(previous ?? 0, measure.unit)} in the 7 before`;
  if (recent === null) return "Add it in your weekly review.";
  if (previous === null) return "First reading. Next week shows the change.";
  const change = recent - previous;
  return change ? `${change > 0 ? "Up" : "Down"} ${formatAmount(Math.abs(change), measure.unit)} since the last reading` : "Same as the last reading";
}

export default async function SprintPage() {
  const ownerId = await lifeOSOwner();
  if (!ownerId) notFound();
  const today = nowInChicago().slice(0, 10);
  const sprint = await loadSprint(ownerId, today);

  if (!sprint) return <div className="max-w-3xl space-y-5">
    <header>
      <h2 className="text-3xl font-bold tracking-tight">Sprint</h2>
      <p className="mt-1 max-w-xl text-sm leading-6 text-slate-400">Thirteen weeks, one target for each area. Your check-ins and weekly review fill in the rest.</p>
    </header>
    <SprintSetup startDay={today} />
  </div>;

  const { window, targets } = sprint;
  const ended = window.state === "ENDED";
  const saved = Object.fromEntries(targets.map(({ domainKey, measure, target, purpose }) => [domainKey, { measureKey: measure.key, target: String(target), purpose }]));
  return <div className="max-w-3xl space-y-5">
    <header>
      <h2 className="text-3xl font-bold tracking-tight">Sprint</h2>
      <p className="mt-1 text-sm text-slate-400">{label(window.startDay)} to {label(window.endDay)} · {window.state === "UPCOMING" ? `starts ${label(window.startDay)}` : ended ? "finished" : `week ${window.week} of 13, ${window.daysLeft} day${window.daysLeft === 1 ? "" : "s"} left`}</p>
    </header>

    <div className="space-y-3">
      {targets.map((item) => {
        const { measure, target, progress, purpose, domainKey } = item;
        const badge = badges[progress.status];
        return <section key={domainKey} className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5" aria-labelledby={`sprint-${domainKey}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={`sprint-${domainKey}`} className="text-sm font-semibold text-violet-200">{areas[domainKey]}</h3>
            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${badge.style}`}>{window.state === "UPCOMING" ? "Not started" : badge.text}</span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">{progress.current === null ? "—" : formatAmount(progress.current, measure.unit)} <span className="text-base font-medium text-slate-400">of {formatAmount(target, measure.unit)}{measure.unit === "USD" ? "" : ` ${measure.unit}`}</span></p>
          <p className="text-sm text-slate-300">{measure.name}</p>
          <div className="relative mt-3 h-2.5 rounded-full bg-slate-700" role="img" aria-label={`${Math.round(progress.share * 100)} percent of the way, ${Math.round(window.share * 100)} percent of the time used`}>
            <div className={`h-full rounded-full ${progress.status === "BEHIND" ? "bg-amber-300" : "bg-emerald-300"}`} style={{ width: `${Math.round(progress.share * 100)}%` }} />
            <span className="absolute -top-1 h-[1.125rem] w-0.5 bg-slate-100" style={{ left: `${Math.min(Math.round(window.share * 100), 99)}%` }} />
          </div>
          <p className="mt-2 text-sm text-slate-400">{changeLine(item)}</p>
          {purpose && <p className="mt-2 break-words border-t border-slate-800 pt-2 text-sm leading-6 text-slate-300">{purpose}</p>}
        </section>;
      })}
      <p className="text-sm text-slate-400">The white line is where today falls in the 13 weeks. <Link href="/lifeos/weekly-review" className="font-semibold text-violet-200">Update your numbers</Link></p>
    </div>

    <details open={ended || window.daysLeft < 7} className="rounded-2xl border border-slate-700 bg-slate-900 px-4 sm:px-5">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-slate-100">Sprint after action review</summary>
      <div className="space-y-4 pb-5">
        {sprint.lessons.length > 0 && <div className="rounded-xl border border-slate-800 p-3">
          <p className="text-sm font-semibold text-slate-200">From {sprint.reviewCount} daily review{sprint.reviewCount === 1 ? "" : "s"}</p>
          <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto text-sm leading-6 text-slate-300">{sprint.lessons.map(({ day, text }) => <li key={day} className="break-words"><span className="text-slate-500">{label(day)}</span> {text}</li>)}</ul>
        </div>}
        <SprintReview startDay={window.startDay} saved={sprint.aar} />
      </div>
    </details>

    <details className="rounded-2xl border border-slate-700 bg-slate-900 px-4 sm:px-5">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-slate-100">{ended ? "Set the next sprint" : "Change this sprint"}</summary>
      <div className="pb-5">{ended
        ? <SprintSetup startDay={shiftDay(window.endDay, 1) > today ? shiftDay(window.endDay, 1) : today} saved={saved} />
        : <SprintSetup startDay={window.startDay} editing={window.startDay} saved={saved} />}</div>
    </details>
  </div>;
}

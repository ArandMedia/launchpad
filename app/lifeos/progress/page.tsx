import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import Link from "@/app/components/StableLink";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { loadLifeOSProgress } from "@/lib/lifeos-progress-data";
import { activityDateLabel, progressRange, progressRanges } from "@/lib/lifeos-progress";
import { loadSprint, loadTopThree } from "@/lib/lifeos-scorecard-data";

const panel = "min-w-0 rounded-2xl border border-slate-700/80 bg-slate-900/65";
const action = "inline-flex min-h-11 items-center rounded-lg text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300";
const accents = { health: "text-emerald-200", wealth: "text-amber-200", relationships: "text-violet-200" };
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

function compareCounts(current: number, previous: number, days: number) {
  if (!current && !previous) return "No entries in either period";
  const change = current - previous;
  if (!change) return `Same as the previous ${days} days`;
  return `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than the previous ${days} days`;
}

function Signal({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="border-t border-slate-700/70 pt-3">
    <dt className="text-sm font-medium text-slate-400">{label}</dt>
    <dd className="mt-1 break-words font-semibold text-slate-100">{value}</dd>
    <dd className="mt-0.5 break-words text-sm leading-5 text-slate-400">{detail}</dd>
  </div>;
}

function Pillar({ name, id, direction, children, href }: { name: string; id: keyof typeof accents; direction: string; children: ReactNode; href: string }) {
  return <section className={`${panel} flex flex-col p-4 sm:p-5`} aria-labelledby={`progress-${id}`}>
    <h3 id={`progress-${id}`} className={`text-xl font-bold ${accents[id]}`}>{name}</h3>
    <p className="mt-2 line-clamp-3 min-h-[3rem] break-words text-sm leading-6 text-slate-300">{direction || "Choose an outcome to work toward."}</p>
    <div className="mt-4 flex-1">{children}</div>
    <Link href={href} className={`${action} mt-2 self-start ${accents[id]}`}>Open {name.toLowerCase()}</Link>
  </section>;
}

function WealthReading({ label, entry }: { label: string; entry: Awaited<ReturnType<typeof loadLifeOSProgress>>["wealth"]["money"] }) {
  const amount = entry && (["USD", "$"].includes(entry.metric.unit.toUpperCase()) ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(entry.value) : [number.format(entry.value), entry.metric.unit].filter(Boolean).join(" "));
  return <Signal label={label} value={amount || "No reading recorded"} detail={entry ? `${entry.metric.name} · ${activityDateLabel.format(entry.observedAt)}` : "Add a measure in Wealth."} />;
}

function sprintLine(sprint: Awaited<ReturnType<typeof loadSprint>>) {
  if (!sprint) return "Set three targets for 13 weeks";
  if (sprint.window.state === "ENDED") return "Finished. Time for the review";
  if (sprint.window.state === "UPCOMING") return `Starts ${activityDateLabel.format(new Date(`${sprint.window.startDay}T18:00:00Z`))}`;
  const good = sprint.targets.filter(({ progress }) => progress.status === "ON_PACE" || progress.status === "REACHED").length;
  return `Week ${sprint.window.week} of 13 · ${good} of ${sprint.targets.length} on pace`;
}

export default async function ProgressPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const ownerId = await lifeOSOwner();
  if (!ownerId) notFound();
  const days = progressRange((await searchParams).days);
  const data = await loadLifeOSProgress(ownerId, days);
  const [topThree, sprint] = await Promise.all([loadTopThree(ownerId, data.window.todayDate), loadSprint(ownerId, data.window.todayDate)]);
  const { health, wealth, relationships, strength, growth, focus, window, reminders, feeds } = data;
  const tallestBar = Math.max(1, ...health.workoutBuckets);
  const attention = feeds.filter((feed) => Boolean(feed.lastError)).length;
  const mostRecentFeed = feeds.map(({ lastSyncedAt }) => lastSyncedAt).filter((date): date is Date => Boolean(date)).sort((a, b) => b.valueOf() - a.valueOf())[0];

  return <div className="space-y-5 sm:space-y-7">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Progress</h2>
        <p className="mt-1 text-sm text-slate-400">{window.label}</p>
      </div>
      <nav className="flex rounded-xl border border-slate-700 bg-slate-900 p-1" aria-label="Progress time range">
        {progressRanges.map((range) => <Link key={range} href={range === 7 ? "/lifeos/progress" : `/lifeos/progress?days=${range}`} className={`${action} px-2.5 sm:px-3 ${range === days ? "bg-violet-300/15 text-violet-100" : "text-slate-400 hover:text-white"}`} aria-current={range === days ? "true" : undefined}>{range} days</Link>)}
      </nav>
    </header>

    <section className="relative overflow-hidden rounded-2xl border border-violet-400/30 bg-[radial-gradient(ellipse_at_top_right,_#382454,_#171325_64%)] px-5 py-5 sm:px-7 sm:py-6" aria-labelledby="progress-focus">
      <p className="text-sm font-semibold text-violet-200">Next move</p>
      <h3 id="progress-focus" className="mt-2 line-clamp-3 max-w-3xl break-words text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">{focus.title}</h3>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-violet-200/80">{focus.detail}</p>
        <Link href={focus.href} className={`${action} bg-violet-200 px-4 text-violet-950 hover:bg-violet-100`}>{focus.label}</Link>
      </div>
    </section>

    <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
      <Link href="/lifeos/check-in" className={`${panel} flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:border-violet-400`}>
        <span className="min-w-0"><span className="block font-semibold">Check-in</span><span className="block text-sm text-slate-400">{topThree.today.length ? `${topThree.today.filter(({ done }) => done).length} of today’s ${topThree.today.length} done` : "Pick today’s top three"}</span></span>
        <span aria-hidden="true" className="text-violet-200">→</span>
      </Link>
      <Link href="/lifeos/sprint" className={`${panel} flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:border-violet-400`}>
        <span className="min-w-0"><span className="block font-semibold">Sprint</span><span className="block text-sm text-slate-400">{sprintLine(sprint)}</span></span>
        <span aria-hidden="true" className="text-violet-200">→</span>
      </Link>
    </div>

    <div className="grid min-w-0 gap-3 md:grid-cols-3 sm:gap-4">
      <Pillar name="Health" id="health" direction={health.direction} href="/lifeos/pillars/health">
        <div className="border-t border-slate-700/70 pt-3">
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-2">
            <div><p className="text-sm text-slate-400">Workouts logged</p><p className="mt-1 text-3xl font-semibold tabular-nums">{health.workouts.current}</p></div>
            <div className="flex h-9 w-20 items-end gap-1" aria-hidden="true">{health.workoutBuckets.map((count, i) => <span key={i} className={`flex-1 rounded-t-sm ${count ? "bg-emerald-300/75" : "bg-slate-600"}`} style={{ height: `${count ? Math.max(15, count / tallestBar * 100) : 8}%` }} />)}</div>
          </div>
          <p className="mb-3 mt-1 text-sm text-slate-400">{compareCounts(health.workouts.current, health.workouts.previous, days)}</p>
        </div>
        <dl className="space-y-3">
          <Signal label="Workout plans" value={health.plans ? `${health.completedPlans} of ${health.plans} logged` : "No scheduled plans"} detail="Based on linked workout logs." />
          <Signal label="Sleep" value={health.sleep === null ? "No nights logged" : `${number.format(health.sleep)} h average`} detail={health.nights ? `Based on ${health.nights} logged night${health.nights === 1 ? "" : "s"}` : "From your health check-ins."} />
        </dl>
      </Pillar>

      <Pillar name="Wealth" id="wealth" direction={wealth.direction} href="/lifeos/pillars/wealth">
        <dl className="space-y-3">
          <WealthReading label="Money" entry={wealth.money} />
          <Signal label="Business" value={`${wealth.milestones.current} milestone${wealth.milestones.current === 1 ? "" : "s"} completed`} detail={`${wealth.activeProjects} active project${wealth.activeProjects === 1 ? "" : "s"} · ${compareCounts(wealth.milestones.current, wealth.milestones.previous, days)}`} />
          <WealthReading label="Assets" entry={wealth.assets} />
        </dl>
      </Pillar>

      <Pillar name="Relationships" id="relationships" direction={relationships.direction} href="/lifeos/pillars/relationships">
        <dl className="space-y-3">
          <Signal label="With myself" value={relationships.self.current ? `${relationships.self.current} routine${relationships.self.current === 1 ? "" : "s"} completed` : "No routines marked done"} detail={relationships.selfDirection || "From your Self & Purpose routines."} />
          <Signal label="With others" value={relationships.people.current ? `${relationships.people.current} routine${relationships.people.current === 1 ? "" : "s"} completed` : "No routines marked done"} detail={`${relationships.commitments} active commitment${relationships.commitments === 1 ? "" : "s"}`} />
        </dl>
      </Pillar>
    </div>

    <div className="grid gap-3 lg:grid-cols-2 sm:gap-4">
      <section className={`${panel} p-4 sm:p-5`} aria-labelledby="progress-legacy">
        <h3 id="progress-legacy" className="text-lg font-semibold">Legacy</h3>
        <p className="mt-2 max-w-xl break-words text-sm leading-6 text-slate-300">{data.mission}</p>
        {data.legacyMilestone && data.legacyMilestone !== data.mission && <p className="mt-3 break-words text-sm text-violet-200">Active outcome · {data.legacyMilestone}</p>}
        <Link href="/lifeos/omnis" className={`${action} mt-1 text-violet-200`}>Open Operation OMNIS</Link>
      </section>
      <section className={`${panel} p-4 sm:p-5`} aria-labelledby="progress-self">
        <h3 id="progress-self" className="text-lg font-semibold">Strengths &amp; growth</h3>
        <dl className="mt-2 space-y-3">
          <Signal label="Strength to lean on" value={strength?.title || "Name a strength"} detail={strength?.why || "Choose a strength to apply to your next move."} />
          <Signal label="Growth area to support" value={growth?.title || "Name a growth area"} detail={growth?.why || "Give one recurring obstacle a routine or boundary."} />
        </dl>
        <Link href="/lifeos/self" className={`${action} mt-1 text-violet-200`}>Open Self &amp; Purpose</Link>
      </section>
    </div>

    <section className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 border-t border-slate-800 pt-2" aria-label="Connected activity sources">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-400">
        <span>{attention ? `${attention} calendar feed${attention === 1 ? " needs" : "s need"} attention` : mostRecentFeed ? `Calendar last synced ${activityDateLabel.format(mostRecentFeed)}` : feeds.length ? "Calendar awaiting first sync" : "No calendar feeds connected"}</span>
        <span>{reminders?.lastSyncedAt ? `Reminders last synced ${activityDateLabel.format(reminders.lastSyncedAt)}` : reminders ? "Reminders awaiting first sync" : "Reminders disconnected"}</span>
      </div>
      <Link href="/settings?tab=integrations" className={`${action} text-violet-200`}>Manage sources</Link>
    </section>
  </div>;
}

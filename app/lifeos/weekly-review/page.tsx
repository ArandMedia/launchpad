import { notFound } from "next/navigation";
import Link from "@/app/components/StableLink";
import { lifeOSOwner } from "@/lib/lifeos-auth";
import { loadLifeOSProgress } from "@/lib/lifeos-progress-data";
import { loadWeeklyNumbers } from "@/lib/lifeos-scorecard-data";
import WeeklyReviewForm from "./weekly-review-form";

export default async function WeeklyReviewPage() {
  const ownerId = await lifeOSOwner();
  if (!ownerId) notFound();
  const [{ window, health, wealth, relationships, strength, growth, weeklyDecision }, lastNumbers] = await Promise.all([
    loadLifeOSProgress(ownerId, 7), loadWeeklyNumbers(ownerId),
  ]);
  const evidence = [
    { label: "Health", detail: health.workouts.current ? `${health.workouts.current} workout${health.workouts.current === 1 ? "" : "s"} logged` : "No workouts logged" },
    { label: "Wealth", detail: wealth.milestones.current ? `${wealth.milestones.current} business milestone${wealth.milestones.current === 1 ? "" : "s"} completed` : "No business milestones marked complete" },
    { label: "Relationships", detail: relationships.self.current || relationships.people.current ? `${relationships.self.current} self routines and ${relationships.people.current} relationship routines completed` : "No self or relationship routines marked complete" },
  ];
  return <div className="max-w-4xl space-y-5">
    <header>
      <h2 className="text-3xl font-bold tracking-tight">Weekly review</h2>
      <p className="mt-1 text-sm text-slate-400">{window.label}</p>
    </header>
    {weeklyDecision && <section className="rounded-2xl border border-violet-700/70 bg-violet-950/30 p-4 sm:p-5">
      <h3 className="text-sm font-semibold text-violet-200">Your current next move</h3>
      <p className="mt-1 whitespace-pre-wrap break-words text-slate-100">{weeklyDecision}</p>
    </section>}
    <section className="rounded-2xl border border-slate-700 bg-slate-900 px-4 py-4 sm:px-5" aria-labelledby="weekly-evidence">
      <h3 id="weekly-evidence" className="text-lg font-semibold">What you recorded</h3>
      <dl className="mt-3 grid gap-3 sm:grid-cols-3">
        {evidence.map(({ label, detail }) => <div key={label} className="border-l-2 border-violet-500/60 pl-3">
          <dt className="text-sm font-semibold text-violet-200">{label}</dt><dd className="mt-1 text-sm leading-5 text-slate-300">{detail}</dd>
        </div>)}
      </dl>
      {(strength || growth) && <p className="mt-4 break-words border-t border-slate-700 pt-3 text-sm leading-6 text-slate-300">
        {strength && <span className="block">Strength: {strength.title}</span>}
        {growth && <span className="block">Growth area: {growth.title}</span>}
      </p>}
    </section>
    <WeeklyReviewForm periodStart={window.startDay.slice(0, 10)} lastNumbers={lastNumbers} />
    <Link href="/lifeos/progress" className="inline-flex min-h-11 items-center text-sm font-semibold text-violet-200 hover:text-white">Back to Progress</Link>
  </div>;
}

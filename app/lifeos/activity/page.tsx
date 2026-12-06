import Link from "@/app/components/StableLink";
import { floorLocal, nowInChicago, periodEnd, localRangeToUtc } from "@/lib/lifeos-time";
import AppleActivity from "./apple-activity";

export default function ActivityPage() {
  const start = floorLocal(nowInChicago(), "DAY");
  const range = localRangeToUtc(start, periodEnd("DAY", start))!;
  return <div className="space-y-5">
    <header><h2 className="text-3xl font-bold tracking-tight">Activity</h2></header>
    <AppleActivity start={range.start.toISOString()} end={range.end.toISOString()} />
    <section className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4 sm:p-5">
      <h3 className="text-lg font-semibold">Apple Notes</h3>
      <p className="mt-1 max-w-xl text-sm leading-6 text-slate-400">Export a note as Markdown in Apple Notes, then import it into your private Journal &amp; Notes.</p>
      <Link href="/lifeos/journal?import=notes" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-violet-200 hover:text-white">Import a note</Link>
    </section>
  </div>;
}

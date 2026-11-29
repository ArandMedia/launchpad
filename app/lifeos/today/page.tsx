import { TodayContext } from "../core-summary";
import SectionHeader from "../section-header";
import Workspace from "../workspace";

export default function TodayPage() {
  return <>
    <SectionHeader eyebrow="Calendar" title="Today" description="See what’s scheduled, what’s next, and what you’ve completed." />
    <Workspace mode="today" />
    <details className="mt-4 rounded-xl border border-slate-700 bg-slate-900 px-4">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-violet-200">Pillar priorities and next actions</summary>
      <div className="pb-4"><TodayContext /></div>
    </details>
  </>;
}

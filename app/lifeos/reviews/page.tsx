import { ReviewCycles } from "../core-summary";
import SectionHeader from "../section-header";
import Workspace from "../workspace";

export default function ReviewsPage() {
  return <>
    <SectionHeader eyebrow="Track" title="Daily Review" description="Review what got done and decide what to carry forward." />
    <Workspace mode="reviews" />
    <details className="mt-4 rounded-xl border border-slate-700 bg-slate-900 px-4 pb-1">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-violet-200">Weekly, monthly &amp; quarterly reviews</summary>
      <div className="pb-4"><ReviewCycles /></div>
    </details>
  </>;
}

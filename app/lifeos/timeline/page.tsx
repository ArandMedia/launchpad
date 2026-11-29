import SectionHeader from "../section-header";
import Workspace from "../workspace";

export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  return <>
    <SectionHeader eyebrow="Plan" title="Timeline" description="Schedule time, set objectives, and plan work on open projects." />
    <Workspace mode="timeline" initialPlanningView={view === "projects" ? "projects" : "calendar"} />
  </>;
}

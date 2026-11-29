import ReportCenter from "../report-center";
import SectionHeader from "../section-header";

export default function InsightsPage() {
  return <>
    <SectionHeader eyebrow="Track" title="Insights" description="Generate reports across your Calendar, projects, clients, and pillars." />
    <ReportCenter />
  </>;
}

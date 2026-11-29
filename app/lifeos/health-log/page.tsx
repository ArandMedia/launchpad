import HealthCheckIn from "../health-check-in";
import SectionHeader from "../section-header";

export default function HealthLogPage() {
  return <>
    <SectionHeader eyebrow="Track" title="Health Log" description="Record daily health metrics and review your history." />
    <HealthCheckIn />
  </>;
}

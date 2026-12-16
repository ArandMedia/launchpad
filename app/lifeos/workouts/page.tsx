import FitnessResources from "../pillar-resources/fitness-resources";
import SectionHeader from "../section-header";

export default function WorkoutsPage() {
  return <>
    <SectionHeader eyebrow="Track" title="Workouts" description="Follow your program, plan your week, check exercise form, and log completed sessions." />
    <FitnessResources />
  </>;
}

import SectionHeader from "../section-header";
import ExaptationWorkspace from "./exaptation-workspace";

export default function ExaptationPage() {
  return <>
    <SectionHeader
      eyebrow="Exaptation"
      title="Exaptation Engine"
      description="Find things that already work in one field and prove they would work in another. Start from something that exists to find its new uses, or from a problem to find existing things that already solve it. Every result shows where it's used now, where it would work, the math and evidence behind the move, and a cheap test."
    />
    <ExaptationWorkspace />
  </>;
}
